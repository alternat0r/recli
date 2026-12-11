// Package pty runs a program inside a Windows pseudo console (ConPTY): the one
// Recli brings, or else the one in Windows.
package pty

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"

	"recli/internal/conpty"
)

// bundled is the pseudo console to use in place of Windows', if there is one.
var bundled *conpty.API

// Use chooses the pseudo console for programs started from now on. Call it
// before the first.
func Use(api *conpty.API) { bundled = api }

// Bundled says whether Recli's own is in use.
func Bundled() bool { return bundled != nil }

// PTY is one running program and its pseudo console.
type PTY struct {
	in  *os.File // we write, the program reads
	out *os.File // the program writes, we read

	mu      sync.Mutex
	console windows.Handle
	own     *conpty.API // nil for Windows' pseudo console
	closed  bool
}

// Start runs the program at path in dir with a console of cols by rows.
// env holds "NAME=value" variables to add to the ones the program inherits.
func Start(path, dir string, cols, rows int, env []string, args ...string) (*PTY, error) {
	size, err := coord(cols, rows)
	if err != nil {
		return nil, err
	}

	var inRead, inWrite, outRead, outWrite windows.Handle
	if err := windows.CreatePipe(&inRead, &inWrite, nil, 0); err != nil {
		return nil, fmt.Errorf("create input pipe: %w", err)
	}
	if err := windows.CreatePipe(&outRead, &outWrite, nil, 0); err != nil {
		windows.CloseHandle(inRead)
		windows.CloseHandle(inWrite)
		return nil, fmt.Errorf("create output pipe: %w", err)
	}
	// The pseudo console keeps its own copies of these two ends.
	defer windows.CloseHandle(inRead)
	defer windows.CloseHandle(outWrite)

	p := &PTY{
		in:  os.NewFile(uintptr(inWrite), "pty-in"),
		out: os.NewFile(uintptr(outRead), "pty-out"),
		own: bundled,
	}
	if p.own != nil {
		err = p.own.Create(size, inRead, outWrite, &p.console)
	} else {
		err = windows.CreatePseudoConsole(size, inRead, outWrite, 0, &p.console)
	}
	if err != nil {
		p.in.Close()
		p.out.Close()
		return nil, fmt.Errorf("create pseudo console: %w", err)
	}

	process, err := spawn(append([]string{path}, args...), dir, env, p.console)
	if err != nil {
		p.Close()
		return nil, fmt.Errorf("start %s: %w", path, err)
	}

	// When the program exits, close the console so that Read reaches the end.
	go func() {
		windows.WaitForSingleObject(process, windows.INFINITE)
		windows.CloseHandle(process)
		p.closeConsole()
	}()

	return p, nil
}

func spawn(command []string, dir string, env []string, console windows.Handle) (windows.Handle, error) {
	attributes, err := windows.NewProcThreadAttributeList(1)
	if err != nil {
		return 0, err
	}
	defer attributes.Delete()
	// This attribute takes the handle value itself, not a pointer to it.
	if err := attributes.Update(
		windows.PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE,
		*(*unsafe.Pointer)(unsafe.Pointer(&console)),
		unsafe.Sizeof(console),
	); err != nil {
		return 0, err
	}

	startup := windows.StartupInfoEx{ProcThreadAttributeList: attributes.List()}
	startup.Cb = uint32(unsafe.Sizeof(startup))
	// Stops the program inheriting redirected handles from our own process.
	startup.Flags = windows.STARTF_USESTDHANDLES

	commandLine, err := windows.UTF16PtrFromString(windows.ComposeCommandLine(command))
	if err != nil {
		return 0, err
	}
	workingDir, err := windows.UTF16PtrFromString(dir)
	if err != nil {
		return 0, err
	}

	flags := uint32(windows.EXTENDED_STARTUPINFO_PRESENT)
	var block *uint16 // nil hands down our own variables
	if len(env) > 0 {
		var joined []uint16
		for _, variable := range replaced(os.Environ(), env) {
			encoded, err := windows.UTF16FromString(variable)
			if err != nil {
				return 0, err
			}
			joined = append(joined, encoded...)
		}
		joined = append(joined, 0)
		block, flags = &joined[0], flags|windows.CREATE_UNICODE_ENVIRONMENT
	}

	var info windows.ProcessInformation
	err = windows.CreateProcess(
		nil, commandLine, nil, nil, false,
		flags,
		block, workingDir, &startup.StartupInfo, &info,
	)
	if err != nil {
		return 0, err
	}
	windows.CloseHandle(info.Thread)
	return info.Process, nil
}

// replaced is the variables in base with those in added, which take the place
// of any of the same name: Windows would go by the first of two.
func replaced(base, added []string) []string {
	name := func(variable string) string {
		// A few of Windows' own begin with "=".
		end := strings.Index(variable[min(1, len(variable)):], "=")
		return strings.ToUpper(variable[:end+1])
	}
	taken := map[string]bool{}
	for _, variable := range added {
		taken[name(variable)] = true
	}
	var all []string
	for _, variable := range base {
		if !taken[name(variable)] {
			all = append(all, variable)
		}
	}
	return append(all, added...)
}

// Read returns program output. It fails once the program has ended, and then
// releases the output pipe.
func (p *PTY) Read(b []byte) (int, error) {
	n, err := p.out.Read(b)
	if err != nil {
		p.out.Close()
	}
	return n, err
}

// Write sends input to the program.
func (p *PTY) Write(b []byte) (int, error) { return p.in.Write(b) }

// Resize changes the console size.
func (p *PTY) Resize(cols, rows int) error {
	size, err := coord(cols, rows)
	if err != nil {
		return err
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed {
		return nil
	}
	if p.own != nil {
		return p.own.Resize(p.console, size)
	}
	return windows.ResizePseudoConsole(p.console, size)
}

// Close ends the program and releases the console. Safe to call twice.
// Keep reading until Read fails, so the console can flush as it closes.
func (p *PTY) Close() {
	p.closeConsole()
	p.in.Close()
}

func (p *PTY) closeConsole() {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed {
		return
	}
	p.closed = true
	if p.own != nil {
		p.own.Close(p.console)
		return
	}
	windows.ClosePseudoConsole(p.console)
}

func coord(cols, rows int) (windows.Coord, error) {
	if cols < 1 || rows < 1 || cols > 32767 || rows > 32767 {
		return windows.Coord{}, errors.New("terminal size out of range")
	}
	return windows.Coord{X: int16(cols), Y: int16(rows)}, nil
}
