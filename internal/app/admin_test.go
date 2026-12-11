package app

import (
	"context"
	"testing"
	"time"
)

func TestRestartingAsAdministratorClosesOnlyOnceStarted(t *testing.T) {
	t.Setenv("AppData", t.TempDir())
	wasElevate, wasQuit := elevate, quit
	t.Cleanup(func() { elevate, quit = wasElevate, wasQuit })
	agreed, asked := false, 0
	elevate = func(string) (bool, error) { asked++; return agreed, nil }
	closed := make(chan struct{}, 1)
	quit = func(context.Context) { closed <- struct{}{} }
	a := &App{ctx: context.Background()}

	if err := a.SetClosePassword("", "letmein"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.RestartAsAdministrator("cmd", "guess"); err == nil || asked != 0 {
		t.Fatal("a wrong password was taken")
	}
	// Told no by Windows: the window stays.
	if started, err := a.RestartAsAdministrator("cmd", "letmein"); err != nil || started || a.quitting.Load() {
		t.Fatal(started, err)
	}
	agreed = true
	if started, err := a.RestartAsAdministrator("cmd", "letmein"); err != nil || !started {
		t.Fatal(started, err)
	}
	select {
	case <-closed:
	case <-time.After(5 * time.Second):
		t.Fatal("not closed")
	}
}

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
