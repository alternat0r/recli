// Recli is a terminal for Windows with split panes. The program is in
// internal/app; this file only gathers what is built into it.
package main

import (
	"embed"

	"recli/internal/app"
)

//go:embed all:frontend/dist
var page embed.FS

//go:embed frontend/src/assets/VT323-Regular.ttf
var font []byte

//go:embed wails.json
var project []byte

func main() {
	if err := app.Run(app.Files{Page: page, Font: font, Project: project}); err != nil {
		println("Error:", err.Error())
	}
}
