package main

// "Open in Recli" when a folder is right-clicked, and "recli" in the Run box.
// Both are entries of the user's own in the registry, so they need no
// administrator rights, and the registry is the only record of them.

import (
	"errors"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows/registry"
)

var (
	verbName    = "Recli" // the tests use others
	appPathName = "recli.exe"
)

const (
	classesKey = `Software\Classes\`
	appPathKey = `Software\Microsoft\Windows\CurrentVersion\App Paths\`
)

// What can be right-clicked: a folder, the space inside one, and a drive.
var menuPlaces = []string{`Directory`, `Directory\Background`, `Drive`}

func menuKey(place string) string { return classesKey + place + `\shell\` + verbName }

// menuCommand is what Explorer runs, with the folder in place of %V. The dot
// keeps a drive's final backslash from swallowing the closing quote.
func menuCommand(exe string) string { return `"` + exe + `" -d "%V\."` }

// InExplorer reports whether this Recli is in the menu.
func (a *App) InExplorer() bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	key, err := registry.OpenKey(registry.CURRENT_USER, menuKey(menuPlaces[0])+`\command`, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer key.Close()
	value, _, err := key.GetStringValue("")
	return err == nil && strings.EqualFold(value, menuCommand(exe))
}

// SetInExplorer puts Recli in the menu and the Run box, or takes it out.
func (a *App) SetInExplorer(on bool) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if !on {
		var failed []error
		for _, place := range menuPlaces {
			failed = append(failed, remove(menuKey(place)+`\command`), remove(menuKey(place)))
		}
		return errors.Join(append(failed, remove(appPathKey+appPathName))...)
	}
	set := func(path string, values map[string]string) error {
		key, _, err := registry.CreateKey(registry.CURRENT_USER, path, registry.SET_VALUE)
		if err != nil {
			return err
		}
		defer key.Close()
		for name, value := range values {
			if err := key.SetStringValue(name, value); err != nil {
				return err
			}
		}
		return nil
	}
	for _, place := range menuPlaces {
		if err := set(menuKey(place), map[string]string{"": "Open in Recli", "Icon": `"` + exe + `",0`}); err != nil {
			return err
		}
		if err := set(menuKey(place)+`\command`, map[string]string{"": menuCommand(exe)}); err != nil {
			return err
		}
	}
	return set(appPathKey+appPathName, map[string]string{"": exe})
}

// remove deletes a key without keys of its own; one that is not there is fine.
func remove(path string) error {
	err := registry.DeleteKey(registry.CURRENT_USER, path)
	if errors.Is(err, registry.ErrNotExist) {
		return nil
	}
	return err
}

// openFolder reads the folder Recli was asked to open: "-d folder", or a folder
// by itself. It is "" if there is none or it is not a folder.
func openFolder(args []string) string {
	for i := 0; i < len(args); i++ {
		path := args[i]
		if path == "-d" && i+1 < len(args) {
			i++
			path = args[i]
		} else if strings.HasPrefix(path, "-") {
			continue
		}
		full, err := filepath.Abs(path)
		if err != nil {
			continue
		}
		if info, err := os.Stat(full); err == nil && info.IsDir() {
			return full
		}
	}
	return ""
}
