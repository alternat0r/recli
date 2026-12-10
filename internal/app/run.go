package app

import (
	"context"
	"io/fs"
	"os"

	"recli/internal/desktop"
	"recli/internal/settings"
	"recli/internal/update"
	"recli/internal/window"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

// Files are what the program carries inside it. They are embedded by main.go,
// as only a file there can reach them.
type Files struct {
	Page    fs.FS  // the built web side
	Font    []byte // the retro font, which the note by the clock is drawn in
	Project []byte // wails.json
}

// Run opens the window and returns when it has closed.
func Run(files Files) error {
	projectFile = files.Project
	app := NewApp()
	app.startShell = startShell(os.Args[1:])
	app.openFolder = desktop.OpenFolder(os.Args[1:])

	title := "Recli"
	platform := &windows.Options{}
	if isAdmin() {
		title = "Recli (Administrator)"
		platform.WebviewUserDataPath = protectWebView()
	}

	// The window's own settings are needed before there is a window.
	chosen := settings.Default()
	if path, err := settings.Path(); err == nil {
		chosen, _ = settings.Load(path) // problems are reported by the web side
	}
	size := map[string][2]int{"small": {800, 600}, "normal": {1024, 768}, "large": {1280, 900}, "huge": {1600, 1000}}[chosen.WindowSize]
	state := map[string]options.WindowStartState{"maximized": options.Maximised, "fullscreen": options.Fullscreen}[chosen.LaunchMode]

	return wails.Run(&options.App{
		Title:            title,
		Frameless:        true, // the web side draws the title bar
		Windows:          platform,
		Width:            size[0],
		Height:           size[1],
		WindowStartState: state,
		AlwaysOnTop:      chosen.AlwaysOnTop,
		AssetServer:      &assetserver.Options{Assets: files.Page},
		BackgroundColour: &options.RGBA{R: 0, G: 0, B: 0, A: 255},
		OnStartup: func(ctx context.Context) {
			app.startup(ctx)
			go update.RemoveOld()
			window.StartTray(title, files.Font, app.toTray.Load)
		},
		OnBeforeClose: app.beforeClose,
		OnShutdown: func(ctx context.Context) {
			window.StopTray()
			app.shutdown(ctx)
		},
		Bind: []interface{}{app},
	})
}
