# Recli: Reincarnate Command Line Interface

Draft v0.3, 2026-12-10. All five milestones are built.

## 1. Goal

A terminal app for Windows that holds several shells in one window, lets you label each one, and looks like a retro monitor by default.

## 2. Version 1 scope

**Split panes**
- Split the focused pane right or down, nested to any depth.
- Resize by dragging the divider. Move focus by mouse or keyboard.
- Close a pane and its neighbour takes the space. Closing the last pane closes the window.
- Zoom one pane to fill the window, then restore.

**Labels**
- Every pane has a title bar with a label. The default is the shell name.
- Rename by double-clicking the label or by shortcut.
- A label stays until you change it. Programs that set the terminal title do not overwrite it.

**Terminal**
- Shells: PowerShell (default), Command Prompt, Git Bash, WSL.
- Colour, Unicode, scrollback, copy and paste, resize.

**Look**
- Monospace font bundled with the app. First candidate: VT323, with Cascadia Mono for missing glyphs.
- Retro effect on by default: glow, scanlines, vignette.
- Colour is phosphor green by default. The user can choose amber, white or any colour, separately for each pane.
- One switch turns the effect off.

**Settings**
- A JSON file for default shell, font, font size, colour, effect and key bindings.

**Not in version 1:** tabs, multiple windows, SSH manager, plugins, saved layouts, macOS and Linux.

## 3. Default keys

| Action | Keys |
|---|---|
| Split right | Alt+Shift+Plus |
| Split down | Alt+Shift+Minus |
| Move focus | Alt+Arrow |
| Rename pane | F2 |
| Zoom pane | Alt+Shift+Z |
| Close pane | Ctrl+Shift+W |

F2 and Alt+Arrow are also used by some shell programs, so all keys must be rebindable.

## 4. Stack

The language is Go.

| Part | Choice | Reason |
|---|---|---|
| App shell | Go with Wails v2 | Single `.exe` that uses the WebView2 runtime in Windows |
| Terminal rendering | xterm.js | Mature, and the retro effect is easy in CSS |
| Shell processes | ConPTY, through `golang.org/x/sys/windows` | Direct access to the Windows pseudo-terminal interface |
| UI | TypeScript, no large framework | The pane tree is small |

Wails v2 is built around one window, which suits version 1. Multiple windows or tear-off panes would need Wails v3. Check its release status before starting, as sources disagree on whether it is out of beta.

Build tools: Go, the Wails command line tool (v2.17.2) and Node. See README.md.

## 5. Structure

```
Window
 └─ Pane tree
     ├─ Split (direction, ratio) → two children
     └─ Pane (id, label, shell) ↔ one ConPTY process
```

The Go side owns the processes. The web side owns the layout, labels and drawing. They exchange: spawn, input, output, resize, exit.

## 6. Milestones

1. One pane running PowerShell.
2. Split, resize, focus, close.
3. Labels.
4. Font and retro effect.
5. Settings file and installer.

## 7. Risks

- **Retro effect:** overlays and glow are easy. Screen curvature or colour fringing needs a custom WebGL shader, so it is left until after version 1.
- **Performance:** glow and many busy panes may be slow. Test with four panes of heavy output at milestone 4.
- **Font:** checked: VT323 has no box-drawing or block characters, so Cascadia Mono supplies them.

## 8. Decisions

- Recli is a new app.
- Default colour is green; amber and white are user choices.
- No Rust. The language is Go.

## 9. Later ideas

Improvements over Windows Terminal, to be listed as they come up. Not part of version 1.

## 10. Open questions

1. Should labels and layout be restored on restart? (Assumed: not in version 1.)
