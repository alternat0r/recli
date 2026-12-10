package app

// Updates come from the GitHub releases of one repository, which is compiled in:
// a setting could be changed by anything that can write the settings file, and
// would then choose what gets run, perhaps as administrator.

import (
	"encoding/json"
	"errors"
	"fmt"

	wails "github.com/wailsapp/wails/v2/pkg/runtime"

	"recli/internal/update"
)

// updateRepository is "owner/name" on GitHub, and must be public for Recli to
// read it. If empty, Recli does not look for updates. A build can change it:
//
//	wails build -ldflags "-X recli/internal/app.updateRepository=owner/name"
var updateRepository = "alternat0r/recli"

// projectFile is wails.json, which Run is given.
var projectFile []byte

// version is the one the installer is built with.
func version() string {
	var project struct {
		Info struct {
			ProductVersion string `json:"productVersion"`
		} `json:"info"`
	}
	json.Unmarshal(projectFile, &project)
	return project.Info.ProductVersion
}

// Version is this copy's.
func (a *App) Version() string { return version() }

// UpdatesAvailable is false in a copy built without a place to get them from.
func (a *App) UpdatesAvailable() bool { return updateRepository != "" }

// CheckForUpdate looks for a release newer than this one.
func (a *App) CheckForUpdate() (update.Update, error) {
	source, err := update.GitHub(updateRepository, version())
	if err != nil {
		return update.Update{}, err
	}
	found, _, err := source.Check(a.ctx)
	return found, err
}

// InstallUpdate downloads the newest release, starts its installer and closes
// Recli. As with closing, it returns false if a close password is set and this
// is not it.
func (a *App) InstallUpdate(password string) (bool, error) {
	if stored := storedPassword(); stored != "" && !passwordMatches(stored, password) {
		return false, nil
	}
	source, err := update.GitHub(updateRepository, version())
	if err != nil {
		return true, err
	}
	found, file, err := source.Check(a.ctx)
	if err != nil {
		return true, err
	}
	if found.Version == "" {
		return true, errors.New("there is no newer version any more")
	}
	path, held, err := source.Download(a.ctx, file)
	if err != nil {
		return true, err
	}
	defer held.Close()
	if err := update.Launch(path); err != nil {
		return true, fmt.Errorf("the installer was not started: %w", err)
	}
	a.quitting.Store(true)
	wails.Quit(a.ctx)
	return true, nil
}
