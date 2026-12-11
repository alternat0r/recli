package app

import (
	"os"
	"path/filepath"

	"recli/internal/conpty"
	"recli/internal/datadir"
	"recli/internal/setup"
)

// consoleFolder is where the pseudo console Recli brings is to be loaded from,
// or "" to use the one in Windows. An administrator window takes it only from
// the installed copy, which ordinary programs cannot change: anywhere else, one
// of them could put its own code there for the administrator to run.
func consoleFolder(exe string, admin, installed bool) string {
	switch {
	case installed:
		return filepath.Dir(exe)
	case admin:
		return ""
	}
	// Unpacked where this user keeps such things, one folder for each version.
	if dir, ok := datadir.Portable(); ok {
		return filepath.Join(dir, "conpty-"+conpty.Version)
	}
	local, err := os.UserCacheDir()
	if err != nil {
		return ""
	}
	return filepath.Join(local, "Recli", "conpty-"+conpty.Version)
}

// pseudoConsole loads it. nil, for Windows' own, if anything goes wrong: a
// terminal that works matters more than one that resizes well.
func pseudoConsole() *conpty.API {
	exe, err := os.Executable()
	if err != nil {
		return nil
	}
	installed := setup.Installed(exe)
	dir := consoleFolder(exe, isAdmin(), installed)
	if dir == "" {
		return nil
	}
	if !conpty.Present(dir) {
		// The installed copy's are put there by --install, which can write there.
		if err := conpty.Write(dir); err != nil {
			return nil
		}
	}
	api, err := conpty.Open(dir)
	if err != nil {
		return nil
	}
	return api
}
