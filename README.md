# Recli

Reincarnate Command Line Interface: a Windows terminal. See [DRAFT.md](DRAFT.md) for the plan.

Version 0.23.1: split panes, each with its own shell, label and colour, in a retro look.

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
| `font` | `Cascadia Mono` (the default), `VT323` (retro, built in) or any installed monospace font |
| `fontSize` | 8 to 72 |
| `colour` | `green`, `amber`, `white` or `#rrggbb` |
| `effect` | `true` or `false` |
| `confirmClose` | `true` (default) or `false` to close without asking |
| `copyOnSelect` | `true` (default) or `false` to copy only with Ctrl+C or right-click |
| `labelPosition` | `left`, `center` or `right`: where new labels go |
| `keys` | One entry per action, such as `"zoom": "F11"`. `""` turns a key off |

A key binding is `Ctrl`, `Alt` and `Shift` joined by `+` to a letter, digit, `F1` to `F12`, `Plus`, `Minus`, `Left`, `Right`, `Up`, `Down`, `Enter`, `Space` or `Tab`. Anything other than an F key needs Ctrl or Alt.

The last shell, colour, label position and effect chosen in the window are written to the file. Colours of individual panes and labels are not kept after closing.

The default font is Cascadia Mono, with Consolas where it is missing. The retro VT323 ([licence](frontend/src/assets/VT323-OFL.txt)) is built in and can be chosen in Settings.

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

## Restoring the last session

Recli saves the layout as you work. At the next start it offers it back: the panes, their shells,
colours, labels and folders. It cannot bring back programs that were running, text that was on screen,
or variables set in a shell. With two Recli windows open, the one that changed last is the one saved.
Administrator windows are not saved. Turn it off under **Settings → Offer to restore session**.

## History

The clock in the title bar (or **Ctrl+Shift+H**) lists commands and terminals opening and closing,
with time, label, shell, folder and duration. Click a command to copy it.

- PowerShell reports a command when it finishes, so one still running when Recli closes is not listed.
- Command Prompt reports nothing, so Recli reads the line you entered. It has no pass or fail result,
  its times are approximate, and several lines pasted at once are not listed.
- If Recli is ended without warning, no closing entry is written for its terminals.
- Text typed into a program running in a shell is not recorded. A command typed after a space is left out.
- It is kept as plain text in `%APPDATA%\Recli\history.jsonl`, so do not type passwords as part of a
  command. Turn it off under **Settings → Keep command history**.

## Banner

A new terminal prints a banner with the time, your user name and this computer's address on its local
network (not the public one). **Settings → Random banner style** writes RECLI in a different one of
seven ASCII styles each time. Turn it off under **Settings → Banner in new terminals**.

## Labels

A pane can have up to three labels of 40 characters each, left, centre and right. Double-click the
title bar to add one, double-click a label to rename it, and right-click it, or choose **Label…** in the
round icon's list, to set its text, place and style.

## Start with Windows

Turn on **Settings → Start with Windows** to open Recli when you sign in. It runs as a normal user.

## A pane in its own window

Press **⧉** in a pane's title bar, or **Ctrl+Shift+O**, to move it to a new window; its shell keeps
running. Press **↩** there, or just close that window, to merge it back. Closing the main Recli window
ends every shell, wherever it is. The new window has
Recli's own title bar, and its close button merges the pane back.

## Settings like Windows Terminal's

The settings screen has five sections. **Startup** sets the shell, starting folder, window mode and size,
and always on top. **Interaction** covers copying, right-click paste, warnings before pasting several
lines or a lot of text, word separators, focus following the mouse and Ctrl+click links.
**Appearance** has the Campbell, One Half Dark, Solarized Dark, Tango Dark and Vintage colour schemes,
font, spacing and padding. **Terminal** has the cursor, scrollback, scrollbar, bell and what happens when
a shell ends. **Ctrl+Plus**, **Ctrl+Minus**, **Ctrl+0** or Ctrl+wheel size one pane's text; a small button
in its corner shows the size and puts it back.
Tabs, custom shell profiles, search, see-through windows and background pictures are not there.

## Minimise to the system tray

Turn on **Settings → Startup → Minimise to tray**. Minimising then hides the window and puts Recli's
icon by the clock, perhaps behind the **^** arrow. A note above the clock says so for a few seconds. Click it to bring the window back, or right-click for
**Show Recli** and **Quit Recli**. Shells keep running while the window is hidden.

## Open in Recli

Turn on **Settings → Startup → Open in Recli menu** to add **Open in Recli** when you right-click a folder,
the space inside one, or a drive (in Windows 11 it is under **Show more options**), and to let **Win+R**
start `recli`. It opens a new window in that folder, without offering the last session and without
replacing it. From the command line it is `recli -d <folder>`. Turning it off removes the entries.

Recli cannot be set as the Windows default terminal: double-clicking `cmd.exe` or a `.bat` file still
opens the console Windows is set to use.

## Command suggestions

As you type at a prompt, the rest of the newest matching command from your history appears faded after
the cursor. **Tab** completes it, as do **Right** and **End**. With nothing offered, Tab does the shell's
own completion as before. Commands you typed after a space are never offered. A prompt you have restyled
is not recognised. Turn this off under **Settings → Interaction → Suggest from history**.

## Multi-colour output

Turn on **Settings → Appearance → Multi-colour output**. In `dir` and `ls` listings, folders are then
blue, links cyan, programs and scripts orange, archives pink, pictures, sound and video purple, code and
configuration yellow, and documents white. Error lines are red and warnings yellow, and the colours
programs such as Git send are shown as real colours instead of shades of one. Names alone, as from
`dir /b` or `dir /w`, are not coloured.

## Hacker-style output

**Settings → Appearance → Output animation** makes command output arrive as if **Typing**, or as a
**Hacker decode** where random characters turn into the real text. What you type is never delayed, any
key shows the rest at once, and very large output and full-screen programs are not animated.

## Updates

Recli looks at the latest release of [alternat0r/recli](https://github.com/alternat0r/recli) when it
starts and once a day. If it is newer, an **Update** button appears in the title bar; nothing is
downloaded or installed until you choose to. Turn the check off, or run it by hand, under
**Settings → Startup**. The repository must be public for this to work.

### Publishing a release

1. Raise `productVersion` in `wails.json`, and run `build.bat installer`.
2. On GitHub, create a release tagged `v` and that version, such as `v0.20.0`.
3. Attach `build/bin/recli-amd64-installer.exe` without renaming it, then publish.

Drafts and pre-releases are not offered.

