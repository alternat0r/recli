// Recli is a terminal for Windows with split panes. The program is in
// internal/app; this file only gathers what is built into it.
package main

import (
	"embed"
	"os"

	"recli/internal/app"
)

//go:embed all:frontend/dist
var page embed.FS

//go:embed frontend/src/assets/VT323-Regular.ttf
var font []byte

//go:embed wails.json
var project []byte

//go:embed frontend/src/assets/VT323-OFL.txt
var licence []byte

func main() {
	files := app.Files{Page: page, Font: font, Project: project, Licence: licence}
	// --install, --uninstall and the like do their work without a window.
	if handled, code := app.HandleArguments(files, os.Args[1:]); handled {
		os.Exit(code)
	}
	if err := app.Run(files); err != nil {
		println("Error:", err.Error())
	}
}
