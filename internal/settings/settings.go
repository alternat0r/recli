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
	"slices"
	"strings"

	"recli/internal/datadir"
	"recli/internal/shell"
)

// Settings is the content of the file. Key bindings are checked by the web side.
type Settings struct {
	Shell    string            `json:"shell"` // one of shell.Names
	Font     string            `json:"font"`  // any installed font; VT323, the retro one, is built in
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
	RandomBanner   bool `json:"randomBanner"`   // in a different lettering each time
	// BannerText is the user's own banner, printed instead when it is not empty.
	BannerText string `json:"bannerText"`
	// CheckUpdates looks for a newer release at startup and once a day.
	CheckUpdates bool `json:"checkUpdates"`
	// ColorOutput colours folders, kinds of file and errors, and shows the
	// colours programs send even on a one-colour screen.
	ColorOutput bool `json:"colorOutput"`
	// Suggestions offers the rest of a command from the history; Tab takes it.
	Suggestions bool `json:"suggestions"`
	// StatusBar is "off", one for the "window", or one on every "pane"; the
	// rest say what it shows.
	StatusBar     string `json:"statusBar"`
	StatusAlign   string `json:"statusAlign"` // "left", "center" or "right"
	StatusClock   bool   `json:"statusClock"`
	StatusHours   string `json:"statusHours"` // "24" or "12"
	StatusSeconds bool   `json:"statusSeconds"`
	StatusDate    bool   `json:"statusDate"`
	StatusCPU     bool   `json:"statusCPU"`
	StatusGPU     bool   `json:"statusGPU"`
	StatusMemory  bool   `json:"statusMemory"`
	StatusTyped   bool   `json:"statusTyped"`
	StatusUptime  bool   `json:"statusUptime"`
	StatusFolder  bool   `json:"statusFolder"`
	StatusVersion bool   `json:"statusVersion"` // of Recli
	// AIEnabled answers questions asked at a prompt as "@name …", where name is
	// AIName. AIScreen lets the end of the terminal's text go with them. The
	// server's key is not here: see keyFor in package app.
	AIEnabled bool   `json:"aiEnabled"`
	AIName    string `json:"aiName"` // 1 to 10 letters
	AIURL     string `json:"aiURL"`  // of an OpenAI-style API, ending in /v1
	AIModel   string `json:"aiModel"`
	AIScreen  bool   `json:"aiScreen"`
	// TutorialSeen is set once the tour for new users has been closed.
	TutorialSeen bool `json:"tutorialSeen"`
	// Wallpaper puts a picture behind the panes: "none", the "desktop" one, or
	// WallpaperFile ("file"). WallpaperOpacity is how strongly it shows, percent.
	Wallpaper        string `json:"wallpaper"`
	WallpaperFile    string `json:"wallpaperFile"`
	WallpaperOpacity int    `json:"wallpaperOpacity"`
	// TypingEffect is "off" or "shooting": a shot at the cursor for each key.
	TypingEffect string `json:"typingEffect"`
	TypingSound  bool   `json:"typingSound"`
	TypingVolume int    `json:"typingVolume"` // 0 to 100
	// OutputEffect animates what commands print: "off", "typing" or "decode".
	OutputEffect string `json:"outputEffect"`

	// The rest follow Windows Terminal's settings of the same kind.
	LaunchMode  string `json:"launchMode"`  // "windowed", "maximized" or "fullscreen"
	WindowSize  string `json:"windowSize"`  // "small", "normal", "large" or "huge"
	AlwaysOnTop bool   `json:"alwaysOnTop"` // keep the window above others
	// MinimiseToTray hides a minimised window, leaving an icon by the clock.
	MinimiseToTray bool   `json:"minimiseToTray"`
	StartFolder    string `json:"startFolder"` // where shells start; "" is the home folder

	RightClickPaste    bool   `json:"rightClickPaste"`    // right-click with nothing selected pastes
	WarnMultiLinePaste bool   `json:"warnMultiLinePaste"` // ask before pasting several lines
	WarnLargePaste     bool   `json:"warnLargePaste"`     // ask before pasting over 5 KB
	WordSeparators     string `json:"wordSeparators"`     // what ends a double-clicked word
	FocusFollowsMouse  bool   `json:"focusFollowsMouse"`
	OpenLinks          bool   `json:"openLinks"` // Ctrl+click opens a web address

	Scheme        string  `json:"scheme"` // "phosphor" or a named colour scheme
	FontWeight    int     `json:"fontWeight"`
	LineHeight    float64 `json:"lineHeight"`
	LetterSpacing int     `json:"letterSpacing"`
	Padding       int     `json:"padding"`
	BrightBold    bool    `json:"brightBold"`   // bold text also uses the bright colours
	HighContrast  bool    `json:"highContrast"` // lift text that is hard to read

	CursorStyle   string `json:"cursorStyle"` // "block", "bar" or "underline"
	CursorBlink   bool   `json:"cursorBlink"`
	Scrollback    int    `json:"scrollback"` // lines kept above the screen
	ScrollOnInput bool   `json:"scrollOnInput"`
	Scrollbar     bool   `json:"scrollbar"`
	Bell          string `json:"bell"`        // "none", "visual", "sound" or "both"
	CloseOnExit   string `json:"closeOnExit"` // "ask", "close" or "keep"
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
		OutputEffect:   "off",

		AIName: "ai",

		StatusBar:     "window",
		StatusAlign:   "center",
		StatusClock:   true,
		StatusHours:   "24",
		StatusSeconds: true,
		StatusDate:    true,
		StatusCPU:     true,
		StatusGPU:     true,
		StatusMemory:  true,
		StatusTyped:   true,
		StatusUptime:  true,
		StatusVersion: true,

		Wallpaper:        "none",
		WallpaperOpacity: 25,
		TypingEffect:     "off",
		TypingSound:      true,
		TypingVolume:     50,

		CheckUpdates: true,
		Suggestions:  true,
		ColorOutput:  true,

		LaunchMode: "windowed",
		WindowSize: "normal",

		RightClickPaste:    true,
		WarnMultiLinePaste: true,
		WarnLargePaste:     true,
		WordSeparators:     ` ()[]{}',"`,
		OpenLinks:          true,

		Scheme:     "phosphor",
		FontWeight: 400,
		LineHeight: 1,
		BrightBold: true,

		CursorStyle:   "block",
		CursorBlink:   true,
		Scrollback:    9001,
		ScrollOnInput: true,
		Scrollbar:     true,
		Bell:          "visual",
		CloseOnExit:   "ask",

		Shell:    "powershell",
		Font:     "Cascadia Mono",
		FontSize: 16,
		Colour:   "green",
		Effect:   true,
		CRT:      true,
		Keys: map[string]string{
			"splitRight": "Alt+Shift+Plus",
			"splitDown":  "Alt+Shift+Minus",
			"focusLeft":  "Alt+Left",
			"focusRight": "Alt+Right",
			"focusUp":    "Alt+Up",
			"focusDown":  "Alt+Down",
			"wider":      "Alt+Shift+Right",
			"narrower":   "Alt+Shift+Left",
			"taller":     "Alt+Shift+Down",
			"shorter":    "Alt+Shift+Up",
			"rename":     "F2",
			"zoom":       "Alt+Shift+Z",
			"close":      "Ctrl+Shift+W",
			"fullscreen": "F11",
			"history":    "Ctrl+Shift+H",
			"find":       "Ctrl+Shift+F",
			"broadcast":  "Ctrl+Shift+B",
			"palette":    "Ctrl+Shift+P",
			"popout":     "Ctrl+Shift+O",

			"fontBigger":  "Ctrl+Plus",
			"fontSmaller": "Ctrl+Minus",
			"fontReset":   "Ctrl+0",
		},
	}
}

// Path is where the file lives for the current user.
func Path() (string, error) {
	dir, err := datadir.Dir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "settings.json"), nil
}

var aiName = regexp.MustCompile(`^[A-Za-z]{1,10}$`)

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
	s, err := Parse(data)
	if err != nil {
		err = fmt.Errorf("%s: %w", path, err)
	}
	return s, err
}

// Parse reads settings as they are written in the file. The result is always
// usable: anything wrong is replaced by its default and described in the error.
func Parse(data []byte) (Settings, error) {
	// Decoding over the defaults keeps them for anything the file leaves out,
	// including single key bindings.
	s := Default()
	s.CloseOnExit = ""    // to tell a file from before there was this choice
	s.TutorialSeen = true // a file from before the tutorial is not a new user's
	if err := json.Unmarshal(trimBOM(data), &s); err != nil {
		d := Default()
		d.TutorialSeen = true
		return d, fmt.Errorf("not valid, so the defaults are in use: %w", err)
	}

	var problems []string
	d := Default()
	if !shell.Known(s.Shell) {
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
	if s.CloseOnExit == "" {
		// Not asking before closing also meant closing a pane whose shell ended.
		s.CloseOnExit = "ask"
		if !s.ConfirmClose {
			s.CloseOnExit = "close"
		}
	}
	choice := func(name string, value *string, fallback string, allowed ...string) {
		if !slices.Contains(allowed, *value) {
			problems = append(problems, fmt.Sprintf("unknown %s %q", name, *value))
			*value = fallback
		}
	}
	choice("statusBar", &s.StatusBar, d.StatusBar, "off", "window", "pane")
	choice("statusAlign", &s.StatusAlign, d.StatusAlign, "left", "center", "right")
	choice("statusHours", &s.StatusHours, d.StatusHours, "24", "12")
	choice("wallpaper", &s.Wallpaper, d.Wallpaper, "none", "desktop", "file")
	choice("typingEffect", &s.TypingEffect, d.TypingEffect, "off", "shooting")
	choice("outputEffect", &s.OutputEffect, d.OutputEffect, "off", "typing", "decode")
	choice("launchMode", &s.LaunchMode, d.LaunchMode, "windowed", "maximized", "fullscreen")
	choice("windowSize", &s.WindowSize, d.WindowSize, "small", "normal", "large", "huge")
	choice("scheme", &s.Scheme, d.Scheme, "phosphor", "campbell", "oneHalfDark", "solarizedDark", "tangoDark", "vintage")
	choice("cursorStyle", &s.CursorStyle, d.CursorStyle, "block", "bar", "underline")
	choice("bell", &s.Bell, d.Bell, "none", "visual", "sound", "both")
	choice("closeOnExit", &s.CloseOnExit, d.CloseOnExit, "ask", "close", "keep")
	if !aiName.MatchString(s.AIName) {
		problems = append(problems, "aiName must be 1 to 10 letters, a to z")
		s.AIName = d.AIName
	}
	number := func(name string, value *int, fallback, low, high int) {
		if *value < low || *value > high {
			problems = append(problems, fmt.Sprintf("%s must be from %d to %d", name, low, high))
			*value = fallback
		}
	}
	number("fontWeight", &s.FontWeight, d.FontWeight, 100, 900)
	number("letterSpacing", &s.LetterSpacing, d.LetterSpacing, 0, 10)
	number("padding", &s.Padding, d.Padding, 0, 32)
	number("wallpaperOpacity", &s.WallpaperOpacity, d.WallpaperOpacity, 5, 90)
	number("typingVolume", &s.TypingVolume, d.TypingVolume, 0, 100)
	number("scrollback", &s.Scrollback, d.Scrollback, 100, 100000)
	if s.LineHeight < 1 || s.LineHeight > 2 {
		problems = append(problems, "lineHeight must be from 1 to 2")
		s.LineHeight = d.LineHeight
	}
	if strings.TrimSpace(s.Font) == "" {
		s.Font = d.Font
	}
	if s.Keys == nil {
		s.Keys = d.Keys
	}
	if len(problems) > 0 {
		return s, errors.New(strings.Join(problems, "; "))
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
