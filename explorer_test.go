package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/windows"
)

// Uses the real registry, under names of its own that it removes again.
func TestInExplorer(t *testing.T) {
	oldVerb, oldPath := verbName, appPathName
	verbName, appPathName = "Recli-test", "recli-test.exe"
	defer func() { verbName, appPathName = oldVerb, oldPath }()
	a := NewApp()
	defer a.SetInExplorer(false)

	for _, on := range []bool{true, false, false, true, false} {
		if err := a.SetInExplorer(on); err != nil {
			t.Fatal(err)
		}
		if got := a.InExplorer(); got != on {
			t.Fatalf("set %v, got %v", on, got)
		}
	}
}

func TestTheMenuCommandHandsOverTheFolder(t *testing.T) {
	spaced := filepath.Join(t.TempDir(), "My Folder")
	if err := os.Mkdir(spaced, 0o700); err != nil {
		t.Fatal(err)
	}
	drive := os.Getenv("SystemDrive") + `\`
	for _, folder := range []string{spaced, drive} {
		// As Explorer fills it in and Windows then splits it.
		line := strings.Replace(menuCommand(`C:\Program Files\Recli\recli.exe`), "%V", folder, 1)
		args, err := windows.DecomposeCommandLine(line)
		if err != nil {
			t.Fatal(err)
		}
		if got := openFolder(args[1:]); got != filepath.Clean(folder) {
			t.Errorf("%s: got %q from %q", folder, got, args)
		}
	}
}

func TestOnlyAFolderIsOpened(t *testing.T) {
	folder := t.TempDir()
	for _, c := range []struct {
		args []string
		want string
	}{
		{[]string{folder}, folder},
		{[]string{"--shell=cmd", "-d", folder}, folder},
		{[]string{"-d"}, ""},
		{[]string{"-d", folder + `\missing`}, ""},
		{[]string{"explorer.go"}, ""},
		{nil, ""},
	} {
		if got := openFolder(c.args); got != c.want {
			t.Errorf("%q: got %q", c.args, got)
		}
	}
}
