package app

import (
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf16"

	"golang.org/x/sys/windows"
)

// Command Prompt has no key that can be made to print an answer, so there the
// AI's name is a macro that runs Recli like this:
//
//	recli --print-answer <file> <token>
//
// It prints the file, as it is written, into the console it was started from.
const printAnswer = "--print-answer"

// printMacro is that command line. "start /b /wait" has Command Prompt wait for
// a program with a window, and run it in its own console.
func printMacro(exe, file, token string) string {
	return `start "" /b /wait "` + exe + `" ` + printAnswer + ` "` + file + `" ` + token
}

// printFile writes the answer to show as it arrives, up to its end mark.
func printFile(file, token string, show func(string), patience time.Duration) {
	// Only a file of answers, so that this is no way to put another on a screen.
	if !strings.HasPrefix(filepath.Base(file), "recli-ai-") {
		return
	}
	show("\x1b]7777;" + token + ";ai\x1b\\")
	read := 0
	for until := time.Now().Add(patience); time.Now().Before(until); time.Sleep(60 * time.Millisecond) {
		data, err := os.ReadFile(file)
		if err != nil {
			return
		}
		if len(data) <= read {
			continue
		}
		part := string(data[read:])
		read = len(data)
		if text, ended := strings.CutSuffix(part, "\x04"); ended {
			// Command Prompt leaves a line of its own before its next prompt.
			show(strings.TrimSuffix(text, "\r\n"))
			return
		}
		show(part)
	}
}

// printToParent shows an answer in the console of the program that started this
// one, which a program with a window does not have until it asks.
func printToParent(file, token string) bool {
	const parent = ^uint32(0)
	attach := windows.NewLazySystemDLL("kernel32.dll").NewProc("AttachConsole")
	if ok, _, _ := attach.Call(uintptr(parent)); ok == 0 {
		return false
	}
	name, _ := windows.UTF16PtrFromString("CONOUT$")
	console, err := windows.CreateFile(name, windows.GENERIC_READ|windows.GENERIC_WRITE,
		windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE, nil, windows.OPEN_EXISTING, 0, 0)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(console)
	var mode uint32
	if windows.GetConsoleMode(console, &mode) == nil {
		windows.SetConsoleMode(console, mode|windows.ENABLE_PROCESSED_OUTPUT|windows.ENABLE_VIRTUAL_TERMINAL_PROCESSING)
		defer windows.SetConsoleMode(console, mode)
	}
	printFile(file, token, func(text string) {
		if units := utf16.Encode([]rune(text)); len(units) > 0 {
			var written uint32
			windows.WriteConsole(console, &units[0], uint32(len(units)), &written, nil)
		}
	}, 6*time.Minute)
	return true
}
