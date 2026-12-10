package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows"
)

// Recli runs as a normal user. An administrator shell gets a second Recli of its
// own, so that Windows keeps ordinary programs from typing into it. Feeding one
// into a pane of a normal window would give that up.

func isAdmin() bool { return windows.GetCurrentProcessToken().IsElevated() }

// startShell reads the "--shell=cmd" that StartAsAdministrator passes on.
func startShell(args []string) string {
	for _, arg := range args {
		if name, ok := strings.CutPrefix(arg, "--shell="); ok && (name == "powershell" || name == "cmd") {
			return name
		}
	}
	return ""
}

// StartAsAdministrator opens another Recli as administrator, once the user has
// agreed to the Windows prompt. Saying no to the prompt is not an error.
func (a *App) StartAsAdministrator(shell string) error {
	if startShell([]string{"--shell=" + shell}) == "" {
		return fmt.Errorf("unknown shell %q", shell)
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	verb, err := windows.UTF16PtrFromString("runas")
	if err != nil {
		return err
	}
	file, err := windows.UTF16PtrFromString(exe)
	if err != nil {
		return err
	}
	args, err := windows.UTF16PtrFromString("--shell=" + shell)
	if err != nil {
		return err
	}
	err = windows.ShellExecute(0, verb, file, args, nil, windows.SW_SHOWNORMAL)
	if errors.Is(err, windows.ERROR_CANCELLED) {
		return nil
	}
	return err
}

// adminShellPath names the shells by where Windows installs them. The search
// path and ComSpec can be changed without any rights, so an administrator
// window must not go by them.
func adminShellPath(name string) (string, error) {
	system, err := windows.GetSystemDirectory()
	if err != nil {
		return "", err
	}
	switch name {
	case "powershell":
		if programs, err := windows.KnownFolderPath(windows.FOLDERID_ProgramFiles, 0); err == nil {
			pwsh := filepath.Join(programs, "PowerShell", "7", "pwsh.exe")
			if _, err := os.Stat(pwsh); err == nil {
				return pwsh, nil
			}
		}
		return filepath.Join(system, "WindowsPowerShell", "v1.0", "powershell.exe"), nil
	case "cmd":
		return filepath.Join(system, "cmd.exe"), nil
	}
	return "", fmt.Errorf("unknown shell %q", name)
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
