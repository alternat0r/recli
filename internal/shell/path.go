// Package shell knows which program each shell name means and how to start it
// so that it reports back to Recli.
package shell

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// Names are the shells Recli knows, whether or not this computer has them.
var Names = []string{"powershell", "cmd", "gitbash", "wsl"}

// Known says whether name is one of them.
func Known(name string) bool { return slices.Contains(Names, name) }

// Available lists those that can be started here.
func Available(admin bool) []string {
	var found []string
	for _, name := range Names {
		if _, err := Path(name, admin); err == nil {
			found = append(found, name)
		}
	}
	return found
}

// Path turns a shell name from the web side into a program to run.
// Only these names are accepted, so the web side cannot run arbitrary programs.
func Path(name string, admin bool) (string, error) {
	switch name {
	case "gitbash":
		return gitBash(admin)
	case "wsl":
		return wsl()
	}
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

// gitBash finds the Bash that comes with Git. For an administrator only one in
// Program Files will do: the others are where any program could change them.
func gitBash(admin bool) (string, error) {
	var folders []string
	if programs, err := windows.KnownFolderPath(windows.FOLDERID_ProgramFiles, 0); err == nil {
		folders = append(folders, filepath.Join(programs, "Git"))
	}
	if !admin {
		for _, root := range []registry.Key{registry.CURRENT_USER, registry.LOCAL_MACHINE} {
			if key, err := registry.OpenKey(root, `SOFTWARE\GitForWindows`, registry.QUERY_VALUE); err == nil {
				if folder, _, err := key.GetStringValue("InstallPath"); err == nil {
					folders = append(folders, folder)
				}
				key.Close()
			}
		}
	}
	for _, folder := range folders {
		path := filepath.Join(folder, "bin", "bash.exe")
		if _, err := os.Stat(path); err == nil && filepath.IsAbs(path) {
			return path, nil
		}
	}
	return "", fmt.Errorf("Git Bash is not installed")
}

// wsl is Windows' launcher for Linux, offered once there is a Linux to start.
func wsl() (string, error) {
	missing := fmt.Errorf("WSL has no Linux installed")
	key, err := registry.OpenKey(registry.CURRENT_USER, `SOFTWARE\Microsoft\Windows\CurrentVersion\Lxss`, registry.QUERY_VALUE)
	if err != nil {
		return "", missing
	}
	defer key.Close()
	if _, _, err := key.GetStringValue("DefaultDistribution"); err != nil {
		return "", missing
	}
	system, err := windows.GetSystemDirectory()
	if err != nil {
		return "", err
	}
	path := filepath.Join(system, "wsl.exe")
	if _, err := os.Stat(path); err != nil {
		return "", missing
	}
	return path, nil
}
