// Package datadir says where Recli keeps its files: in the user's own settings
// folder, or, for a portable copy, beside the program.
package datadir

import (
	"os"
	"path/filepath"
)

// PortableName is the folder that, found beside the program, makes it portable.
const PortableName = "recli-data"

// executable is a variable so that tests can put the program elsewhere.
var executable = os.Executable

// Portable gives the folder beside the program, if there is one.
func Portable() (string, bool) {
	exe, err := executable()
	if err != nil {
		return "", false
	}
	dir := filepath.Join(filepath.Dir(exe), PortableName)
	info, err := os.Stat(dir)
	return dir, err == nil && info.IsDir()
}

// Dir is where settings, history and the rest are kept.
func Dir() (string, error) {
	if dir, ok := Portable(); ok {
		return dir, nil
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "Recli"), nil
}
