package app

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
	"golang.org/x/sys/windows"

	"recli/internal/shell"
)

// Recli runs as a normal user. An administrator shell gets a second Recli of its
// own, so that Windows keeps ordinary programs from typing into it. Feeding one
// into a pane of a normal window would give that up.

func isAdmin() bool { return windows.GetCurrentProcessToken().IsElevated() }

// startShell reads the "--shell=cmd" that StartAsAdministrator passes on.
func startShell(args []string) string {
	for _, arg := range args {
		if name, ok := strings.CutPrefix(arg, "--shell="); ok && shell.Known(name) {
			return name
		}
	}
	return ""
}

// StartAsAdministrator opens another Recli as administrator, once the user has
// agreed to the Windows prompt. Saying no to the prompt is not an error.
func (a *App) StartAsAdministrator(name string) error {
	_, err := elevate(name)
	return err
}

// RestartAsAdministrator is the same, and then closes this window, which needs
// the close password if one is set. false means that Windows was told no, and
// the window stays.
func (a *App) RestartAsAdministrator(name, password string) (bool, error) {
	if stored := storedPassword(); stored != "" && !passwordMatches(stored, password) {
		return false, errors.New("wrong password")
	}
	started, err := elevate(name)
	if err != nil || !started {
		return false, err
	}
	a.quitting.Store(true)
	// After the answer has reached the web side.
	go func() {
		time.Sleep(200 * time.Millisecond)
		quit(a.ctx)
	}()
	return true, nil
}

var (
	quit    = runtime.Quit
	elevate = runElevated
)

// runElevated starts this program as administrator. false and no error means
// the user did not agree to it.
func runElevated(name string) (bool, error) {
	if !shell.Known(name) {
		return false, fmt.Errorf("unknown shell %q", name)
	}
	exe, err := os.Executable()
	if err != nil {
		return false, err
	}
	verb, err := windows.UTF16PtrFromString("runas")
	if err != nil {
		return false, err
	}
	file, err := windows.UTF16PtrFromString(exe)
	if err != nil {
		return false, err
	}
	args, err := windows.UTF16PtrFromString("--shell=" + name)
	if err != nil {
		return false, err
	}
	err = windows.ShellExecute(0, verb, file, args, nil, windows.SW_SHOWNORMAL)
	if errors.Is(err, windows.ERROR_CANCELLED) {
		return false, nil
	}
	return err == nil, err
}

// protectWebView stops settings that any program can make from steering the web
// view of an administrator window, and returns where that window keeps its data.
// WebView2 cannot share a folder between normal and administrator windows.
func protectWebView() string {
	for _, entry := range os.Environ() {
		if name, _, _ := strings.Cut(entry, "="); strings.HasPrefix(strings.ToUpper(name), "WEBVIEW2_") {
			os.Unsetenv(name)
		}
	}
	dir, err := os.UserCacheDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "Recli", "WebView2-admin")
}
