# Recli

Reincarnate Command Line Interface: a Windows terminal. See [DRAFT.md](DRAFT.md) for the plan.

Version 0.1.0: split panes, each with its own shell, label and colour, in a retro look.

## Use

| Action | Default keys |
|---|---|
| Split right | Alt+Shift+Plus |
| Split down | Alt+Shift+Minus |
| Move focus | Alt+Arrow |
| Rename pane | F2 |
| Zoom pane | Alt+Shift+Z |
| Close pane | Ctrl+Shift+W |

- Each title bar has buttons for splitting, zooming and closing. Drag a divider to resize.
- Double-click a label to rename it. An empty name restores the shell name. Programs cannot change it.
- The arrow beside the label changes the shell, which ends what is running in that pane.
- The colour swatch picks any colour for that pane. The round icon offers green, amber and white, turns the retro effect off for all panes, and opens the settings file.
- A new pane takes the shell and colour of the one it was split from.
- Select text, then press Ctrl+C or Ctrl+Shift+C, or right-click, to copy it.

## Settings

The file is `%APPDATA%\Recli\settings.json`, created at first launch. Restart Recli after editing it.

| Name | Values |
|---|---|
| `shell` | `powershell` or `cmd` |
| `font` | `VT323` (built in) or any installed monospace font |
| `fontSize` | 8 to 72 |
| `colour` | `green`, `amber`, `white` or `#rrggbb` |
| `effect` | `true` or `false` |
| `keys` | One entry per action, such as `"zoom": "F11"`. `""` turns a key off |

A key binding is `Ctrl`, `Alt` and `Shift` joined by `+` to a letter, digit, `F1` to `F12`, `Plus`, `Minus`, `Left`, `Right`, `Up`, `Down`, `Enter`, `Space` or `Tab`. Anything other than an F key needs Ctrl or Alt.

The last shell, colour and effect chosen in the window are written to the file. Colours of individual panes and labels are not kept after closing.

The font is VT323 ([licence](frontend/src/assets/VT323-OFL.txt)), with Cascadia Mono for characters it lacks.

## Build

Needs Go, Node and the Wails command line tool (`go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.2`).

    wails build        # writes build/bin/recli.exe
    wails build -nsis  # also writes the installer; needs NSIS, with makensis on PATH
    wails dev          # run with live reload
    go test ./...
    npm test --prefix frontend
