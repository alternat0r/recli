// Package shell knows which program each shell name means and how to start it
// so that it reports back to Recli.
package shell

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"

	"golang.org/x/sys/windows"
)

// Path turns a shell name from the web side into a program to run.
// Only these names are accepted, so the web side cannot run arbitrary programs.
func Path(name string, admin bool) (string, error) {
	if admin {
		return adminPath(name)
	}
	switch name {
	case "powershell":
		// Prefer PowerShell 7 and fall back to Windows PowerShell.
		if path, err := exec.LookPath("pwsh.exe"); err == nil {
			return path, nil
		}
		return "powershell.exe", nil
	case "cmd":
		if path := os.Getenv("ComSpec"); path != "" {
			return path, nil
		}
		return "cmd.exe", nil
	}
	return "", fmt.Errorf("unknown shell %q", name)
}

// adminPath names the shells by where Windows installs them. The search
// path and ComSpec can be changed without any rights, so an administrator
// window must not go by them.
func adminPath(name string) (string, error) {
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
