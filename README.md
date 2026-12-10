# Recli

Reincarnate Command Line Interface: a Windows terminal. See [DRAFT.md](DRAFT.md) for the plan.

Milestones 1 to 4 are in place: split panes, each with its own shell and label, in a retro look.

| Action | Keys |
|---|---|
| Split right | Alt+Shift+Plus |
| Split down | Alt+Shift+Minus |
| Move focus | Alt+Arrow |
| Rename pane | F2 |
| Zoom pane | Alt+Shift+Z |
| Close pane | Ctrl+Shift+W |

- Each pane's title bar has buttons for the same actions. Drag a divider to resize.
- Double-click a label to rename it. An empty name restores the shell name. Programs cannot change it.
- The arrow beside the label changes the shell.
- A new pane uses the same shell as the one it was split from. Changing a pane's shell ends what is running in it.
- The round icon in a title bar picks green, amber or white, and turns the retro effect (glow, scanlines, vignette) off. It applies to all panes.
- The font is VT323 ([licence](frontend/src/assets/VT323-OFL.txt)), with Cascadia Mono for characters it lacks.
- Select text, then press Ctrl+C or Ctrl+Shift+C, or right-click, to copy it.

## Build

Needs Go, Node and the Wails command line tool (`go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.2`).

    wails build        # writes build/bin/recli.exe
    wails dev          # run with live reload
    go test ./...
    npm test --prefix frontend
