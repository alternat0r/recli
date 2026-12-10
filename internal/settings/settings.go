// Package settings reads and writes Recli's JSON settings file.
package settings

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// Settings is the content of the file. Key bindings are checked by the web side.
type Settings struct {
	Shell    string            `json:"shell"` // "powershell" or "cmd"
	Font     string            `json:"font"`  // any installed font; VT323 is built in
	FontSize int               `json:"fontSize"`
	Colour   string            `json:"colour"` // "green", "amber", "white" or "#rrggbb"
	Effect   bool              `json:"effect"`
	CRT      bool              `json:"crt"`  // look like an old tube screen
	Keys     map[string]string `json:"keys"` // action name to keys; "" turns it off

	ConfirmClose  bool   `json:"confirmClose"`  // ask before ending a shell or closing the window
	LabelPosition string `json:"labelPosition"` // "left", "center" or "right"
	CopyOnSelect  bool   `json:"copyOnSelect"`  // highlighting text copies it

	History        bool `json:"history"`        // record commands and terminals
	RestoreSession bool `json:"restoreSession"` // offer the last layout at start
	Banner         bool `json:"banner"`         // new terminals print who, when and where
}

// Default returns the settings used when the file says nothing else.
func Default() Settings {
	return Settings{
		ConfirmClose:  true,
		LabelPosition: "center",
		CopyOnSelect:  true,

		History:        true,
		RestoreSession: true,
		Banner:         true,

		Shell:    "powershell",
		Font:     "VT323",
		FontSize: 20,
		Colour:   "green",
		Effect:   true,
		Keys: map[string]string{
			"splitRight": "Alt+Shift+Plus",
			"splitDown":  "Alt+Shift+Minus",
			"focusLeft":  "Alt+Left",
			"focusRight": "Alt+Right",
			"focusUp":    "Alt+Up",
			"focusDown":  "Alt+Down",
			"rename":     "F2",
			"zoom":       "Alt+Shift+Z",
			"close":      "Ctrl+Shift+W",
			"fullscreen": "F11",
			"history":    "Ctrl+Shift+H",
			"popout":     "Ctrl+Shift+O",
		},
	}
}

// Path is where the file lives for the current user.
func Path() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "Recli", "settings.json"), nil
}

var hexColour = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// Load reads the file, creating it with the defaults if it does not exist.
// The result is always usable: anything wrong in the file is replaced by its
// default and described in the error.
func Load(path string) (Settings, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return Default(), write(path, Default())
	}
	if err != nil {
		return Default(), err
	}

	// Decoding over the defaults keeps them for anything the file leaves out,
	// including single key bindings.
	s := Default()
	if err := json.Unmarshal(trimBOM(data), &s); err != nil {
		return Default(), fmt.Errorf("%s is not valid, so the defaults are in use: %w", path, err)
	}

	var problems []string
	d := Default()
	if s.Shell != "powershell" && s.Shell != "cmd" {
		problems = append(problems, fmt.Sprintf("unknown shell %q", s.Shell))
		s.Shell = d.Shell
	}
	if s.Colour != "green" && s.Colour != "amber" && s.Colour != "white" && !hexColour.MatchString(s.Colour) {
		problems = append(problems, fmt.Sprintf("unknown colour %q", s.Colour))
		s.Colour = d.Colour
	}
	if s.FontSize < 8 || s.FontSize > 72 {
		problems = append(problems, "fontSize must be from 8 to 72")
		s.FontSize = d.FontSize
	}
	if s.LabelPosition != "left" && s.LabelPosition != "center" && s.LabelPosition != "right" {
		problems = append(problems, fmt.Sprintf("unknown labelPosition %q", s.LabelPosition))
		s.LabelPosition = d.LabelPosition
	}
	if strings.TrimSpace(s.Font) == "" {
		s.Font = d.Font
	}
	if s.Keys == nil {
		s.Keys = d.Keys
	}
	if len(problems) > 0 {
		return s, fmt.Errorf("%s: %s", path, strings.Join(problems, "; "))
	}
	return s, nil
}

// Save writes all the settings, keeping fields in the file that Recli does not
// know. A file that cannot be parsed is replaced.
func Save(path string, s Settings) error {
	fields := map[string]any{}
	if data, err := os.ReadFile(path); err == nil {
		if json.Unmarshal(trimBOM(data), &fields) != nil || fields == nil {
			fields = map[string]any{}
		}
	}
	data, err := json.Marshal(s)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(data, &fields); err != nil {
		return err
	}
	return write(path, fields)
}

// Text returns a text value from the file, or "" if there is none to read.
func Text(path, name string) string {
	data, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	fields := map[string]any{}
	if json.Unmarshal(trimBOM(data), &fields) != nil {
		return ""
	}
	value, _ := fields[name].(string)
	return value
}

// Set changes one value in the file and leaves the rest as the user wrote it.
// A file that cannot be parsed is left alone, so nothing the user typed is lost.
func Set(path, name string, value any) error {
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		if err := write(path, Default()); err != nil {
			return err
		}
		data, err = os.ReadFile(path)
	}
	if err != nil {
		return err
	}
	fields := map[string]any{}
	if err := json.Unmarshal(trimBOM(data), &fields); err != nil {
		return fmt.Errorf("%s is not valid, so it was not changed: %w", path, err)
	}
	if fields == nil { // the file holds just "null"
		fields = map[string]any{}
	}
	fields[name] = value
	return write(path, fields)
}

// Notepad can save with a byte order mark, which the JSON reader rejects.
func trimBOM(data []byte) []byte {
	return []byte(strings.TrimPrefix(string(data), "\ufeff"))
}

// write replaces the file in one step, so a crash cannot leave half a file.
func write(path string, value any) error {
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	temp := path + ".tmp"
	if err := os.WriteFile(temp, append(data, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(temp, path)
}
