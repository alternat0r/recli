# Recli

Reincarnate Command Line Interface: a Windows terminal. See [DRAFT.md](DRAFT.md) for the plan.

Version 0.11.0: split panes, each with its own shell, label and colour, in a retro look.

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
- To label a pane, double-click its title bar or press F2. The label shows at the top of the terminal. An empty label removes it. Programs cannot change it.
- To style a label, right-click it, or choose **Label…** from the round icon: position, font, background colour, blinking and blink speed (up to 3 a second). Styles last until the pane is closed.
- The icon at the left of a title bar shows the shell (filled box: PowerShell, window: Command Prompt). Click it to switch.
- Recli asks before closing a pane or the window, before switching a running shell, and when a shell ends by itself.
- The colour swatch picks any colour for that pane. The round icon offers green, amber and white, turns the retro effect off for all panes, and opens the settings screen.
- A new pane takes the shell and colour of the one it was split from.
- Highlighting text copies it to the clipboard. Ctrl+C, Ctrl+Shift+C and right-click on a selection copy it too.

## Settings

Choose **Settings…** from the round icon in a title bar. **Save** applies the changes at once.

They are stored in `%APPDATA%\Recli\settings.json`, created at first launch. If you edit the file by hand, restart Recli.

| Name | Values |
|---|---|
| `shell` | `powershell` or `cmd` |
| `font` | `VT323` (built in) or any installed monospace font |
| `fontSize` | 8 to 72 |
| `colour` | `green`, `amber`, `white` or `#rrggbb` |
| `effect` | `true` or `false` |
| `confirmClose` | `true` (default) or `false` to close without asking |
| `copyOnSelect` | `true` (default) or `false` to copy only with Ctrl+C or right-click |
| `labelPosition` | `left`, `center` or `right`: where new labels go |
| `keys` | One entry per action, such as `"zoom": "F11"`. `""` turns a key off |

A key binding is `Ctrl`, `Alt` and `Shift` joined by `+` to a letter, digit, `F1` to `F12`, `Plus`, `Minus`, `Left`, `Right`, `Up`, `Down`, `Enter`, `Space` or `Tab`. Anything other than an F key needs Ctrl or Alt.

The last shell, colour, label position and effect chosen in the window are written to the file. Colours of individual panes and labels are not kept after closing.

The font is VT323 ([licence](frontend/src/assets/VT323-OFL.txt)), with Cascadia Mono for characters it lacks.

## Build

Needs Go, Node and the Wails command line tool (`go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.2`).

    build.bat             # writes build\bin\recli.exe
    build.bat installer   # also writes the installer; needs NSIS
    build.bat test        # builds, then runs all tests

`wails dev` runs the app with live reload.

The icon is drawn by `node build/icon/make-icon.mjs`; edit that file to change it.

## Close password

Set it under **Settings → Close password**. Closing the window, or the last pane, then asks for it.
It stops accidents and passers-by, not a determined person: Task Manager, signing out of Windows
and editing the settings file all get round it. If you forget it, delete the `closePassword` line
from `%APPDATA%\Recli\settings.json`.

## Administrator and full screen

Recli runs as a normal user. For an administrator shell, open the shell icon's list and choose
**PowerShell as administrator…** or **Command Prompt as administrator…**. After the Windows prompt
a second Recli window opens, marked **Administrator**; splits in that window are administrator too.

**CRT screen**, in the round icon's list or in Settings, makes the window look like an old tube
monitor. It is off unless you turn it on.

**F11** switches full screen on and off. It can be changed under **Settings → Keys**.

