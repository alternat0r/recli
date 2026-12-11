// Package conpty carries Microsoft's newer pseudo console, from the NuGet
// package Microsoft.Windows.Console.ConPTY 1.25.261109001 (MIT licence). The one
// built into Windows redraws its own screen when a window changes size, which
// leaves lines broken up; this one leaves that to the terminal.
//
// Its two files have to be on disk to be used. Nothing is loaded unless it is
// exactly what was built in.
package conpty

import (
	"bytes"
	_ "embed"
	"fmt"
	"os"
	"path/filepath"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

//go:embed files/conpty.dll
var library []byte

//go:embed files/OpenConsole.exe
var host []byte

// Licence is the component's.
//
//go:embed files/LICENSE
var Licence []byte

const (
	// Version names the folder it is unpacked to.
	Version = "1.25.261109001"

	libraryName = "conpty.dll"
	hostName    = "OpenConsole.exe" // which conpty.dll looks for beside itself
	licenceName = "ConPTY-LICENSE.txt"
)

func files() map[string][]byte {
	return map[string][]byte{libraryName: library, hostName: host, licenceName: Licence}
}

// Names lists what Write puts in a folder.
func Names() []string { return []string{libraryName, hostName, licenceName} }

func matches(path string, want []byte) bool {
	got, err := os.ReadFile(path)
	return err == nil && bytes.Equal(got, want)
}

// Present says whether dir holds the two files, unchanged.
func Present(dir string) bool {
	return matches(filepath.Join(dir, libraryName), library) && matches(filepath.Join(dir, hostName), host)
}

// Write puts the files in dir. One in use cannot be written over but can be
// renamed, so an out of date one is moved aside to name.old.
func Write(dir string) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	for name, data := range files() {
		path := filepath.Join(dir, name)
		if matches(path, data) {
			continue
		}
		old := path + ".old"
		os.Remove(old)
		if _, err := os.Stat(old); err == nil {
			old = fmt.Sprintf("%s.%d.old", path, os.Getpid())
		}
		os.Rename(path, old) // fails if there is none yet
		if err := os.WriteFile(path, data, 0o755); err != nil {
			return err
		}
		os.Remove(old)
	}
	return nil
}

// API is the component, loaded.
type API struct{ create, resize, close uintptr }

// Open loads the component from dir.
func Open(dir string) (*API, error) {
	// Held, so that neither can be rewritten between being checked and used.
	for name, want := range map[string][]byte{libraryName: library, hostName: host} {
		path := filepath.Join(dir, name)
		wide, err := windows.UTF16PtrFromString(path)
		if err != nil {
			return nil, err
		}
		// Kept open for as long as Recli runs. Renaming stays possible, for updates.
		if _, err := windows.CreateFile(wide, windows.GENERIC_READ, windows.FILE_SHARE_READ|windows.FILE_SHARE_DELETE,
			nil, windows.OPEN_EXISTING, 0, 0); err != nil {
			return nil, err
		}
		if !matches(path, want) {
			return nil, fmt.Errorf("%s is not the file Recli was built with", path)
		}
	}
	module, err := windows.LoadLibraryEx(filepath.Join(dir, libraryName), 0,
		windows.LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR|windows.LOAD_LIBRARY_SEARCH_SYSTEM32)
	if err != nil {
		return nil, err
	}
	var api API
	for name, proc := range map[string]*uintptr{
		"ConptyCreatePseudoConsole": &api.create,
		"ConptyResizePseudoConsole": &api.resize,
		"ConptyClosePseudoConsole":  &api.close,
	} {
		if *proc, err = windows.GetProcAddress(module, name); err != nil {
			return nil, err
		}
	}
	return &api, nil
}

func pack(size windows.Coord) uintptr {
	return uintptr(uint32(uint16(size.X)) | uint32(uint16(size.Y))<<16)
}

// Create is CreatePseudoConsole.
func (a *API) Create(size windows.Coord, in, out windows.Handle, console *windows.Handle) error {
	result, _, _ := syscall.SyscallN(a.create, pack(size), uintptr(in), uintptr(out), 0, uintptr(unsafe.Pointer(console)))
	return failure(result)
}

// Resize is ResizePseudoConsole.
func (a *API) Resize(console windows.Handle, size windows.Coord) error {
	result, _, _ := syscall.SyscallN(a.resize, uintptr(console), pack(size))
	return failure(result)
}

// Close is ClosePseudoConsole.
func (a *API) Close(console windows.Handle) { syscall.SyscallN(a.close, uintptr(console)) }

func failure(result uintptr) error {
	if int32(result) < 0 {
		return windows.Errno(uint32(result))
	}
	return nil
}
