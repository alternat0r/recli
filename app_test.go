package main

import "testing"

func TestShellPath(t *testing.T) {
	for _, name := range []string{"powershell", "cmd"} {
		if path, err := shellPath(name); err != nil || path == "" {
			t.Errorf("%s: path %q, error %v", name, path, err)
		}
	}
	if _, err := shellPath("notepad.exe"); err == nil {
		t.Error("expected unknown names to be rejected")
	}
}
