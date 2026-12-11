package app

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"recli/internal/links"
	"recli/internal/settings"
)

// A backup is the settings, the banner among them, and the saved layouts, in one
// file to take to another computer. The close password and the AI server, with
// its key, are left out.
type backup struct {
	Recli    int             `json:"recli"` // the version of this format
	Settings json.RawMessage `json:"settings"`
	Layouts  json.RawMessage `json:"layouts,omitempty"`
}

// Imported is what was read from a backup, for the web side to put to use.
type Imported struct {
	Settings settings.Settings `json:"settings"`
	Layouts  string            `json:"layouts"` // "" if there were none
	Problem  string            `json:"problem"` // what had to be left at its default
}

var backupFiles = []runtime.FileFilter{{DisplayName: "Recli settings (*.json)", Pattern: "*.json"}}

// ExportSettings writes a backup where the user says. It gives that path, or ""
// if they changed their mind.
func (a *App) ExportSettings() (string, error) {
	path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title: "Export settings", DefaultFilename: "recli-settings.json", Filters: backupFiles,
	})
	if err != nil || path == "" {
		return "", err
	}
	current := a.readSettings()
	if current.Problem != "" {
		return "", errors.New(current.Problem)
	}
	data, err := makeBackup(current.Settings, a.LoadLayouts())
	if err != nil {
		return "", err
	}
	return path, os.WriteFile(path, data, 0o600)
}

// ImportSettings reads a backup the user chooses, and changes nothing itself.
// nil if they changed their mind.
func (a *App) ImportSettings() (*Imported, error) {
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{Title: "Import settings", Filters: backupFiles})
	if err != nil || path == "" {
		return nil, err
	}
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if info.Size() > 4<<20 {
		return nil, errors.New("that file is too large to be a Recli backup")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	read, err := readBackup(data)
	if err != nil {
		return nil, err
	}
	// This computer keeps the AI settings it has.
	here := a.readSettings().Settings
	read.Settings.AIEnabled, read.Settings.AIScreen = here.AIEnabled, here.AIScreen
	read.Settings.AIURL, read.Settings.AIModel = here.AIURL, here.AIModel
	return read, nil
}

func makeBackup(current settings.Settings, layouts string) ([]byte, error) {
	current.AIEnabled, current.AIScreen, current.AIURL, current.AIModel = false, false, "", ""
	data, err := json.Marshal(current)
	if err != nil {
		return nil, err
	}
	file := backup{Recli: 1, Settings: data}
	if json.Valid([]byte(layouts)) {
		file.Layouts = json.RawMessage(layouts)
	}
	return json.MarshalIndent(file, "", "  ")
}

// readBackup checks a backup as the settings file is checked. Places on other
// computers are dropped: looking at one would sign in to it, and the file may
// be someone else's.
func readBackup(data []byte) (*Imported, error) {
	var file backup
	if err := json.Unmarshal([]byte(strings.TrimPrefix(string(data), "\ufeff")), &file); err != nil || file.Recli != 1 || len(file.Settings) == 0 {
		return nil, errors.New("that is not a Recli backup")
	}
	next, problem := settings.Parse(file.Settings)
	read := &Imported{Settings: next}
	if problem != nil {
		read.Problem = problem.Error()
	}
	// Where questions are sent is chosen on this computer, never by a file.
	read.Settings.AIEnabled, read.Settings.AIScreen, read.Settings.AIURL, read.Settings.AIModel = false, false, "", ""
	if links.Remote(read.Settings.StartFolder) {
		read.Settings.StartFolder = ""
	}
	if links.Remote(read.Settings.WallpaperFile) {
		read.Settings.WallpaperFile = ""
	}
	if len(file.Layouts) > 0 {
		var layouts any
		if err := json.Unmarshal(file.Layouts, &layouts); err != nil {
			return nil, fmt.Errorf("its layouts cannot be read: %w", err)
		}
		dropRemote(layouts)
		cleaned, err := json.Marshal(layouts)
		if err != nil {
			return nil, err
		}
		read.Layouts = string(cleaned)
	}
	return read, nil
}

// dropRemote empties every "folder" that is on another computer.
func dropRemote(value any) {
	switch v := value.(type) {
	case map[string]any:
		for name, inside := range v {
			if text, ok := inside.(string); ok && strings.EqualFold(name, "folder") && links.Remote(text) {
				v[name] = ""
			}
			dropRemote(inside)
		}
	case []any:
		for _, inside := range v {
			dropRemote(inside)
		}
	}
}
