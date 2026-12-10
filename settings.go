package main

import (
	"os/exec"

	"recli/internal/settings"
)

// Preferences is what the web side needs to know about the settings.
type Preferences struct {
	Settings settings.Settings `json:"settings"`
	Problem  string            `json:"problem"` // empty when the file is fine
}

// Preferences reads the settings file.
func (a *App) Preferences() Preferences {
	path, err := settings.Path()
	if err != nil {
		return Preferences{Settings: settings.Default(), Problem: err.Error()}
	}
	loaded, err := settings.Load(path)
	a.confirmClose.Store(loaded.ConfirmClose)
	if err != nil {
		return Preferences{Settings: loaded, Problem: err.Error()}
	}
	return Preferences{Settings: loaded}
}

// RememberShell saves the shell to start with next time.
func (a *App) RememberShell(shell string) error { return remember("shell", shell) }

// RememberColour saves the colour to start with next time.
func (a *App) RememberColour(colour string) error { return remember("colour", colour) }

// RememberLabelPosition saves where new labels go.
func (a *App) RememberLabelPosition(position string) error {
	return remember("labelPosition", position)
}

// RememberEffect saves whether the retro effect is on.
func (a *App) RememberEffect(effect bool) error { return remember("effect", effect) }

func remember(name string, value any) error {
	path, err := settings.Path()
	if err != nil {
		return err
	}
	return settings.Set(path, name, value)
}

// EditSettings opens the settings file in Notepad.
func (a *App) EditSettings() error {
	path, err := settings.Path()
	if err != nil {
		return err
	}
	// Creates the file if it is missing. A broken file is opened all the same:
	// it is the one that needs editing.
	if _, err := settings.Load(path); err != nil {
		println(err.Error())
	}
	return exec.Command("notepad.exe", path).Start()
}
