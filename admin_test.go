package main

import "testing"

func TestStartShell(t *testing.T) {
	for arg, want := range map[string]string{
		"--shell=cmd": "cmd", "--shell=powershell": "powershell",
		"--shell=notepad.exe": "", "cmd": "",
	} {
		if got := startShell([]string{arg}); got != want {
			t.Errorf("%s: got %q, want %q", arg, got, want)
		}
	}
}
