package app

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"

	"recli/internal/desktop"
	"recli/internal/settings"
)

// Layouts saved under a name. The web side makes sense of them; here they are
// only kept, as the session is: an administrator window's are its own, where
// ordinary programs cannot change which folders its shells would open in.

var adminLayouts = &desktop.AdminLayouts

func layoutsPath() (string, error) {
	path, err := settings.Path()
	if err != nil {
		return "", err
	}
	return filepath.Join(filepath.Dir(path), "layouts.json"), nil
}

// LoadLayouts returns the saved layouts, or "" if there are none.
func (a *App) LoadLayouts() string {
	if elevated() {
		return adminLayouts.Load()
	}
	path, err := layoutsPath()
	if err != nil {
		return ""
	}
	data, err := os.ReadFile(path)
	if err != nil || len(data) > 1<<20 {
		return ""
	}
	return string(data)
}

// SaveLayouts keeps the layouts.
func (a *App) SaveLayouts(layouts string) error {
	if len(layouts) > 1<<20 {
		return errors.New("the layouts are too large to keep")
	}
	if elevated() {
		return adminLayouts.Save(layouts)
	}
	path, err := layoutsPath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil && !errors.Is(err, fs.ErrExist) {
		return err
	}
	// Written aside and renamed, so that being cut off leaves the old one.
	if err := os.WriteFile(path+".tmp", []byte(layouts), 0o600); err != nil {
		return err
	}
	return os.Rename(path+".tmp", path)
}
