package app

import (
	"os"

	"golang.org/x/sys/windows"

	"recli/internal/desktop"
	"recli/internal/pty"
	"recli/internal/settings"
	"recli/internal/shell"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Preferences is what the web side needs to know about the settings.
type Preferences struct {
	Settings settings.Settings `json:"settings"`
	Problem  string            `json:"problem"` // empty when the file is fine
	Admin    bool              `json:"admin"`   // this window runs as administrator
	// StartShell is the shell this window was opened for. It is not saved.
	StartShell string   `json:"startShell"`
	OpenFolder string   `json:"openFolder"` // asked for on the command line
	Home       string   `json:"home"`       // where shells start by default
	Shells     []string `json:"shells"`     // those that can be started here
	// WindowsBuild tells the terminal how Windows' console behaves.
	WindowsBuild uint32 `json:"windowsBuild"`
}

// Preferences reads the settings file.
func (a *App) Preferences() Preferences {
	p := a.readSettings()
	p.Admin, p.StartShell, p.OpenFolder = isAdmin(), a.startShell, a.openFolder
	p.Shells = shell.Available(p.Admin)
	p.Home, _ = os.UserHomeDir()
	p.WindowsBuild = windows.RtlGetVersion().BuildNumber
	// Recli's own pseudo console behaves as a recent Windows' does, which tells
	// the terminal to rearrange its lines when the size changes.
	if pty.Bundled() {
		p.WindowsBuild = max(p.WindowsBuild, 22000)
	}
	return p
}

func (a *App) readSettings() Preferences {
	path, err := settings.Path()
	if err != nil {
		return Preferences{Settings: settings.Default(), Problem: err.Error()}
	}
	loaded, err := settings.Load(path)
	a.confirmClose.Store(loaded.ConfirmClose)
	a.keepHistory.Store(loaded.History)
	a.showBanner.Store(loaded.Banner)
	a.randomBanner.Store(loaded.RandomBanner)
	a.bannerText.Store(loaded.BannerText)
	a.toTray.Store(loaded.MinimiseToTray)
	if err != nil {
		return Preferences{Settings: loaded, Problem: err.Error()}
	}
	return Preferences{Settings: loaded}
}

// TutorialSeen records that the tour for new users has been closed.
func (a *App) TutorialSeen() error { return remember("tutorialSeen", true) }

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

// RememberCRT saves whether the CRT screen effect is on.
func (a *App) RememberCRT(on bool) error { return remember("crt", on) }

func remember(name string, value any) error {
	path, err := settings.Path()
	if err != nil {
		return err
	}
	return settings.Set(path, name, value)
}

// ChooseFolder asks for a folder. "" means the choice was dropped.
func (a *App) ChooseFolder() (string, error) {
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{Title: "Starting folder"})
}

// ChooseImage asks for a picture. "" means the choice was dropped.
func (a *App) ChooseImage() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title:   "Wallpaper",
		Filters: []runtime.FileFilter{{DisplayName: "Pictures", Pattern: "*.jpg;*.jpeg;*.png;*.gif;*.bmp;*.webp"}},
	})
}

// Wallpaper gives the picture the saved settings ask for, as a "data:" address,
// or "" for none.
func (a *App) Wallpaper() (string, error) {
	chosen := a.readSettings().Settings
	switch chosen.Wallpaper {
	case "desktop":
		path, err := desktop.DesktopPicture()
		if err != nil {
			return "", err
		}
		return desktop.Picture(path)
	case "file":
		if chosen.WallpaperFile == "" {
			return "", nil
		}
		return desktop.Picture(chosen.WallpaperFile)
	}
	return "", nil
}

// DefaultSettings is what "Reset to defaults" shows.
func (a *App) DefaultSettings() settings.Settings { return settings.Default() }

// SaveSettings writes everything chosen on the settings screen.
func (a *App) SaveSettings(next settings.Settings) error {
	path, err := settings.Path()
	if err != nil {
		return err
	}
	if err := settings.Save(path, next); err != nil {
		return err
	}
	a.confirmClose.Store(next.ConfirmClose)
	a.keepHistory.Store(next.History)
	a.showBanner.Store(next.Banner)
	a.randomBanner.Store(next.RandomBanner)
	a.bannerText.Store(next.BannerText)
	a.toTray.Store(next.MinimiseToTray)
	return nil
}
