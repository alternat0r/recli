package app

import (
	"context"
	"io/fs"
	"os"
	"path/filepath"

	"recli/internal/datadir"
	"recli/internal/desktop"
	"recli/internal/pty"
	"recli/internal/settings"
	"recli/internal/setup"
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
	Licence []byte // the font's
}

// Run opens the window and returns when it has closed.
func Run(files Files) error {
	// A window of Windows' own stands in until the page can draw its own.
	window.StartSplash(files.Font)
	defer window.StopSplash()

	projectFile = files.Project
	app := NewApp()
	app.startShell = startShell(os.Args[1:])
	app.openFolder = desktop.OpenFolder(os.Args[1:])

	title := "Recli"
	platform := &windows.Options{}
	pty.Use(pseudoConsole())
	if isAdmin() {
		title = "Recli (Administrator)"
		// Not beside a portable copy, where any program could get at it.
		platform.WebviewUserDataPath = protectWebView()
	} else if dir, ok := datadir.Portable(); ok {
		platform.WebviewUserDataPath = filepath.Join(dir, "webview")
	}

	// The window's own settings are needed before there is a window.
	chosen := settings.Default()
	if path, err := settings.Path(); err == nil {
		chosen, _ = settings.Load(path) // problems are reported by the web side
	}
	size := map[string][2]int{"small": {800, 600}, "normal": {1024, 768}, "large": {1280, 900}, "huge": {1600, 1000}}[chosen.WindowSize]
	// On a small screen, such as a virtual machine's, the chosen size may not fit.
	roomWidth, roomHeight := window.ScreenRoom()
	width, height := window.Fit(size[0], size[1], roomWidth, roomHeight)
	state := map[string]options.WindowStartState{"maximized": options.Maximised, "fullscreen": options.Fullscreen}[chosen.LaunchMode]

	return wails.Run(&options.App{
		Title:            title,
		Frameless:        true, // the web side draws the title bar
		Windows:          platform,
		Width:            width,
		Height:           height,
		WindowStartState: state,
		AlwaysOnTop:      chosen.AlwaysOnTop,
		AssetServer:      &assetserver.Options{Assets: files.Page},
		BackgroundColour: &options.RGBA{R: 0, G: 0, B: 0, A: 255},
		// The page is ready, and Wails shows the window right after this.
		OnDomReady: func(ctx context.Context) {
			window.StopSplash()
		},
		OnStartup: func(ctx context.Context) {
			app.startup(ctx)
			go update.RemoveOld()
			if exe, err := os.Executable(); err == nil {
				go setup.RemoveOld(exe)
			}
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
