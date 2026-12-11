// Package setup puts Recli on the computer and takes it off again, which the
// program does for itself: there is no separate installer.
package setup

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"recli/internal/conpty"
)

const (
	exeName     = "recli.exe"
	licenceName = "VT323-OFL.txt" // the font's licence travels with the font
	// What the installer used before left beside the program.
	oldUninstaller = "uninstall.exe"
)

// Same says whether two paths name one file.
func Same(a, b string) bool {
	if strings.EqualFold(filepath.Clean(a), filepath.Clean(b)) {
		return true
	}
	x, errX := os.Stat(a)
	y, errY := os.Stat(b)
	return errX == nil && errY == nil && os.SameFile(x, y)
}

// Replace puts a copy of source where target is. A program that is running
// cannot be written over, but it can be renamed, so the old one is moved aside
// to target.old; it is put back if the copy fails.
func Replace(target, source string) error {
	from, err := os.Open(source)
	if err != nil {
		return err
	}
	defer from.Close()
	old := target + ".old"
	os.Remove(old) // from last time; left if it is still running
	if _, err := os.Stat(old); err == nil {
		old = fmt.Sprintf("%s.%d.old", target, os.Getpid())
	}
	moved := true
	if err := os.Rename(target, old); errors.Is(err, fs.ErrNotExist) {
		moved = false
	} else if err != nil {
		return err
	}
	to, err := os.OpenFile(target, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o755)
	if err == nil {
		_, err = io.Copy(to, from)
		if closed := to.Close(); err == nil {
			err = closed
		}
		if err != nil {
			os.Remove(target)
		}
	}
	if err != nil && moved {
		os.Rename(old, target)
	}
	return err
}

// RemoveOld clears away copies moved aside by Replace, those that have stopped.
func RemoveOld(exe string) {
	left, _ := filepath.Glob(exe + "*.old")
	for _, path := range left {
		os.Remove(path)
	}
}

// writeFiles puts the program and the font's licence in dir.
func writeFiles(dir, source string, licence []byte) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	target := filepath.Join(dir, exeName)
	if !Same(source, target) {
		if err := Replace(target, source); err != nil {
			return fmt.Errorf("the program could not be copied: %w", err)
		}
	}
	RemoveOld(target)
	os.Remove(filepath.Join(dir, oldUninstaller))
	if err := conpty.Write(dir); err != nil {
		return fmt.Errorf("the console component could not be copied: %w", err)
	}
	return os.WriteFile(filepath.Join(dir, licenceName), licence, 0o644)
}

// removeFiles takes out what writeFiles and earlier installers put in dir, and
// the folder if that leaves it empty. Anything else there is not Recli's to
// delete. The program itself is left for later if it is the one running.
func removeFiles(dir, running string) (later bool) {
	target := filepath.Join(dir, exeName)
	RemoveOld(target)
	os.Remove(filepath.Join(dir, oldUninstaller))
	os.Remove(filepath.Join(dir, licenceName))
	for _, name := range conpty.Names() {
		path := filepath.Join(dir, name)
		RemoveOld(path)
		os.Remove(path)
	}
	later = Same(target, running)
	if !later {
		os.Remove(target)
		os.Remove(dir) // fails, as it should, if something else is in it
	}
	return later
}
