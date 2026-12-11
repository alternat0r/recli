package app

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"

	"golang.org/x/sys/windows"

	"recli/internal/links"
)

// FindPaths says which of these pieces of a line begin with a file or folder
// that is there, from the folder the shell is in. For each it gives that
// beginning, or "".
func (a *App) FindPaths(folder string, pieces []string) []string {
	if len(pieces) > 20 {
		pieces = pieces[:20]
	}
	found := make([]string, len(pieces))
	for i, piece := range pieces {
		found[i], _, _ = links.Find(piece, folder)
	}
	return found
}

// OpenPath shows what FindPaths found: a folder in Explorer, a text file in an
// editor, and anything else selected where it is. Nothing is run.
func (a *App) OpenPath(folder, written string) error {
	_, target, ok := links.Find(written, folder)
	if !ok {
		return errors.New("it is not there any more")
	}
	root, err := windows.GetSystemWindowsDirectory()
	if err != nil {
		return err
	}
	system, err := windows.GetSystemDirectory()
	if err != nil {
		return err
	}
	program, line := links.Command(target, editor(isAdmin()), root, system)
	command := exec.Command(program)
	command.SysProcAttr = &syscall.SysProcAttr{CmdLine: syscall.EscapeArg(program) + " " + line}
	command.Dir = system
	if err := command.Start(); err != nil {
		return err
	}
	go command.Wait()
	return nil
}

// editor finds Visual Studio Code. An administrator window does without: where
// it is installed for one user, any program could have replaced it.
func editor(admin bool) string {
	if admin {
		return ""
	}
	var folders []string
	if local, err := os.UserCacheDir(); err == nil {
		folders = append(folders, filepath.Join(local, "Programs"))
	}
	if programs, err := windows.KnownFolderPath(windows.FOLDERID_ProgramFiles, 0); err == nil {
		folders = append(folders, programs)
	}
	for _, folder := range folders {
		path := filepath.Join(folder, "Microsoft VS Code", "Code.exe")
		if _, err := os.Stat(path); err == nil {
			return path
		}
	}
	return ""
}
