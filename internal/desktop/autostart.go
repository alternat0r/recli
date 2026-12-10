// Package desktop is how Recli takes part in Windows: starting at sign-in,
// "Open in Recli" in Explorer, and the folder it is asked to open.
package desktop

import (
	"errors"
	"os"
	"strings"

	"golang.org/x/sys/windows/registry"
)

// Starting with Windows is an entry in the user's own "Run" list, so it needs no
// administrator rights. The registry is the only record of it: the list can also
// be changed from Task Manager.
const (
	runKey      = `Software\Microsoft\Windows\CurrentVersion\Run`
	approvedKey = `Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run`
)

var startName = "Recli" // the tests use another

// AutoStart reports whether this Recli starts when the user signs in.
func AutoStart() bool {
	command, err := startCommand()
	if err != nil {
		return false
	}
	key, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer key.Close()
	value, _, err := key.GetStringValue(startName)
	return err == nil && strings.EqualFold(value, command) && !switchedOff()
}

// Task Manager leaves the entry and marks it here, with an odd first byte.
func switchedOff() bool {
	key, err := registry.OpenKey(registry.CURRENT_USER, approvedKey, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer key.Close()
	mark, _, err := key.GetBinaryValue(startName)
	return err == nil && len(mark) > 0 && mark[0]&1 == 1
}

// SetAutoStart adds Recli to the list or takes it off.
func SetAutoStart(on bool) error {
	// Either way a mark left by Task Manager no longer applies.
	if key, err := registry.OpenKey(registry.CURRENT_USER, approvedKey, registry.SET_VALUE); err == nil {
		defer key.Close()
		if err := key.DeleteValue(startName); err != nil && !errors.Is(err, registry.ErrNotExist) {
			return err
		}
	}
	key, _, err := registry.CreateKey(registry.CURRENT_USER, runKey, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer key.Close()
	if !on {
		if err := key.DeleteValue(startName); err != nil && !errors.Is(err, registry.ErrNotExist) {
			return err
		}
		return nil
	}
	command, err := startCommand()
	if err != nil {
		return err
	}
	return key.SetStringValue(startName, command)
}

func startCommand() (string, error) {
	exe, err := os.Executable()
	return `"` + exe + `"`, err
}
