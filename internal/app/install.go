package app

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"

	"golang.org/x/sys/windows"

	"recli/internal/shell"
)

// Git Bash and WSL are not part of Windows. Recli offers to have them installed
// by the tools made for it, in a window of their own where the user sees what
// is done and answers what is asked. Nothing here comes from the web side but
// which of the two is wanted.

// Shells looks again at what can be started, as one may just have been installed.
func (a *App) Shells() []string { return shell.Available(isAdmin()) }

const (
	gitPage = "https://git-scm.com/download/win"
	wslPage = "https://learn.microsoft.com/windows/wsl/install"
)

var (
	findWinget = func() (string, error) { return exec.LookPath("winget.exe") }
	findWSL    = func() (string, error) {
		system, err := windows.GetSystemDirectory()
		if err != nil {
			return "", err
		}
		path := filepath.Join(system, "wsl.exe")
		_, err = os.Stat(path)
		return path, err
	}
	// open starts a program, or shows a page, as a click in Explorer would.
	open = func(file, arguments, folder string) error {
		verb, _ := windows.UTF16PtrFromString("open")
		f, err := windows.UTF16PtrFromString(file)
		if err != nil {
			return err
		}
		var parameters, directory *uint16
		if arguments != "" {
			if parameters, err = windows.UTF16PtrFromString(arguments); err != nil {
				return err
			}
		}
		if folder != "" {
			if directory, err = windows.UTF16PtrFromString(folder); err != nil {
				return err
			}
		}
		return windows.ShellExecute(0, verb, f, parameters, directory, windows.SW_SHOWNORMAL)
	}
)

// InstallShell starts installing Git Bash or WSL. It gives "window" if an
// installer was started, and "page" if this computer has no tool for it and the
// download page was shown.
func (a *App) InstallShell(name string) (string, error) {
	if elevated() {
		return "", errors.New("install it from a window that is not an administrator's")
	}
	var tool, arguments, page string
	var err error
	switch name {
	case "gitbash":
		tool, err = findWinget()
		arguments, page = "install --id Git.Git -e --source winget", gitPage
	case "wsl":
		tool, err = findWSL()
		arguments, page = "--install -d Ubuntu", wslPage
	default:
		return "", fmt.Errorf("%q is not something Recli installs", name)
	}
	if err != nil {
		return "page", open(page, "", "")
	}
	system, err := windows.GetSystemDirectory()
	if err != nil {
		return "", err
	}
	// "/k" keeps the window, so that what happened can be read. It starts in
	// Windows' own folder, where no program of anyone else's can be found.
	return "window", open(filepath.Join(system, "cmd.exe"), `/k ""`+tool+`" `+arguments+`"`, system)
}
