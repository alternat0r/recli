package main

import (
	"os"
	"path/filepath"
	"testing"
)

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

func TestAdminShellPathIgnoresTheEnvironment(t *testing.T) {
	t.Setenv("ComSpec", `C:\somewhere\else.exe`)
	t.Setenv("PATH", t.TempDir())
	for _, name := range []string{"powershell", "cmd"} {
		path, err := adminShellPath(name)
		if err != nil || !filepath.IsAbs(path) {
			t.Fatalf("%s: path %q, error %v", name, path, err)
		}
		if _, err := os.Stat(path); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}
