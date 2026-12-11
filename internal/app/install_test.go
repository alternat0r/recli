package app

import (
	"errors"
	"strings"
	"testing"
)

func TestInstallingAShellRunsOnlyItsOwnInstaller(t *testing.T) {
	wasElevated, wasWinget, wasWSL, wasOpen := elevated, findWinget, findWSL, open
	t.Cleanup(func() { elevated, findWinget, findWSL, open = wasElevated, wasWinget, wasWSL, wasOpen })
	var opened []string
	open = func(file, arguments, _ string) error {
		opened = append(opened, file+" "+arguments)
		return nil
	}
	findWinget = func() (string, error) { return `C:\w\winget.exe`, nil }
	findWSL = func() (string, error) { return "", errors.New("none") }
	elevated = func() bool { return false }
	a := &App{}

	got, err := a.InstallShell("gitbash")
	if err != nil || got != "window" || !strings.HasSuffix(opened[0], `cmd.exe /k ""C:\w\winget.exe" install --id Git.Git -e --source winget"`) {
		t.Fatal(got, err, opened)
	}
	// With no tool for it, the page that explains is shown instead.
	if got, err := a.InstallShell("wsl"); err != nil || got != "page" || !strings.HasPrefix(opened[1], wslPage) {
		t.Fatal(got, err, opened)
	}
	if _, err := a.InstallShell("cmd & calc"); err == nil || len(opened) != 2 {
		t.Fatal("ran something else", opened)
	}
	elevated = func() bool { return true }
	if _, err := a.InstallShell("gitbash"); err == nil || len(opened) != 2 {
		t.Fatal("installed from an administrator window")
	}
}
