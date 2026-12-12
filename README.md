# Recli

[![Tests](https://github.com/alternat0r/recli/actions/workflows/tests.yml/badge.svg)](https://github.com/alternat0r/recli/actions/workflows/tests.yml)
[![Latest release](https://img.shields.io/github/v/release/alternat0r/recli?color=2ea043)](https://github.com/alternat0r/recli/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/alternat0r/recli/total?color=2ea043)](https://github.com/alternat0r/recli/releases)
![Status: in development](https://img.shields.io/badge/status-in%20development-orange)
![Platform: Windows](https://img.shields.io/badge/platform-Windows-0078d4)
![Built with Go](https://img.shields.io/badge/built%20with-Go-00add8)
[![Licence: Apache 2.0](https://img.shields.io/badge/licence-Apache%202.0-blue)](LICENSE)

**Reincarnate Command Line Interface**: a retro-looking Windows terminal with split panes, for PowerShell and Command Prompt.

<a href="https://www.youtube.com/shorts/2eg57IUZSZo">
  <img src="https://img.youtube.com/vi/2eg57IUZSZo/maxresdefault.jpg" width="100%" alt="A short video of Recli: three labelled panes running commands over a lake wallpaper, with the CRT effect on">
</a>

▶ [Watch Recli in action on YouTube](https://www.youtube.com/shorts/2eg57IUZSZo)

## Features

**Panes**
- Split right or down as often as you like, drag to resize, zoom one to fill the window. Recli asks before a split that would leave little room to type.
- Each pane has its own shell (PowerShell or Command Prompt) and colour.
- Up to three labels a pane, which you can drag left and right, each with its own font, background and animation: blink, marquee, pulse or flicker, at a speed you set.
- Move a pane to its own window and merge it back, with its shell still running.

**AI (off until you turn it on)**
- Type `@` and press Tab to fill in the name, `@ai` unless you change it, then your question; the answer is printed in the terminal on a shaded background. Esc or Ctrl+C stops it. It cannot run anything. It is off in administrator windows unless you allow it from one.
- Name it as you like, up to 10 letters, such as `@jarvis`.
- Bring your own server: any OpenAI-style address, with a model and API key, set under **Settings → AI**. The key is encrypted by Windows.
- Allow **Send screen text** and it can explain the error in front of you.

**Administrator**
- A shield button restarts the window as administrator, after Windows asks you to agree.

**Shells**
- If Git Bash or WSL is missing, the shell menu offers to install it, with winget or `wsl --install`, after asking you.

**Look**
- Green, amber, white or any colour, with an optional retro glow and CRT screen.
- Five Windows Terminal colour schemes.
- Cascadia Mono by default, the retro VT323 built in, or any installed font.
- Text size per pane, plus line spacing, letter spacing, padding and cursor style.
- An optional status bar, for the window or for every terminal: CPU, GPU, free memory, characters typed, time, date, uptime and folder, each switched on or off, aligned left, center or right.
- Statistics under Settings: when you started using Recli, time open and typing, terminals, commands and characters. Only numbers, kept on your PC.
- Your own banner for new terminals, with `{version}`, `{user}`, `{computer}`, `{ip}`, `{date}`, `{time}` and `{shell}` filled in.
- Find text in a terminal and its scrollback with Ctrl+Shift+F.
- Type into all the terminals you can see at once with Ctrl+Shift+B.
- Save a layout under a name, and open it again from the title bar.
- A wallpaper behind the panes: your desktop picture or your own file, as faint or strong as you like.
- A **Shooting** typing effect: each key fires at the cursor, with muzzle flash, sparks, bullet holes and gunfire sound.

**Typing and output**
- Suggests the rest of a command from your history; **Tab** completes it.
- Multi-colour `dir` and `ls` listings, errors and warnings.
- Optional **Typing** or **Hacker decode** output animation.
- Highlight to copy, right-click to paste, a warning before risky pastes, Ctrl+click links.
- A short tutorial for first-time users, which you can replay from Settings.
- A start-up banner with the version, time, user and local IP address, in one of seven ASCII styles if you like.

**Memory**
- Command history with time, folder and duration.
- Offers your last layout back: panes, labels, colours and folders.

**Windows integration**
- Minimise to the system tray, start with Windows, always on top, full screen.
- **Open in Recli** on folders, and `recli` in the Run box.
- Administrator shells in their own, clearly marked window.
- Checks GitHub for new versions and installs them when you agree.
- Optional password to close.

<img src="docs/screenshots/settings.png" width="100%" alt="The appearance settings: CRT screen, wallpaper, typing effect and more">

## Install

In PowerShell:

```powershell
irm https://raw.githubusercontent.com/alternat0r/recli/main/install.ps1 | iex
```

[The script](install.ps1) downloads the latest release, checks it against GitHub's SHA-256 fingerprint and has Recli install itself; Windows asks before anything is installed. Close Recli first if you have it open. Running a script straight from the internet means trusting it, so read it first if you like.

Or download `recli.exe` from the [latest release](https://github.com/alternat0r/recli/releases/latest). It is the whole program, and there is no separate installer:

| To | Do this |
|---|---|
| Use it without installing | run `recli.exe` from any folder |
| Install it for everyone | `recli.exe --install` |
| Remove it | `recli.exe --uninstall`, or from Windows' list of installed apps |
| Make it portable | `recli.exe --portable` once; settings and history are then kept in `recli-data` beside it |

Add `--quiet` to install or remove it without questions. `recli.exe --help` lists the rest. An administrator window of a portable copy still keeps its saved session and layouts in the registry, where ordinary programs cannot change them.

Recli needs 64-bit Windows 10 (1809 or later) or Windows 11, with Microsoft's WebView2, which Windows 11 has already; Recli offers to fetch it if it is missing. The program is not code-signed, so Windows may warn you.

## Keys

| Action | Keys |
|---|---|
| Split right / down | Alt+Shift+Plus / Alt+Shift+Minus |
| Move between panes | Alt+Arrow |
| Wider / narrower pane | Alt+Shift+Right / Left |
| Taller / shorter pane | Alt+Shift+Down / Up |
| Zoom pane | Alt+Shift+Z |
| Close pane | Ctrl+Shift+W |
| Label pane | F2 |
| Move pane to its own window, or back | Ctrl+Shift+O |
| History | Ctrl+Shift+H |
| Command palette: find and run any action | Ctrl+Shift+P |
| Find text | Ctrl+Shift+F |
| Type into all terminals | Ctrl+Shift+B |
| Text bigger / smaller / normal | Ctrl+Plus / Ctrl+Minus / Ctrl+0 |
| Full screen | F11 |
| Accept a suggestion | Tab, Right or End |

All but the last can be changed under **Settings → Keys**.

## Good to know

- **Ctrl+click** opens web addresses, folders (in Explorer) and text files (in Visual Studio Code if you have it, else Notepad). Other files are only shown where they are; nothing is run.
- **Git Bash** and **WSL** appear in the shell menu if installed. History, suggestions and folder tracking work with their usual prompts.
- **Settings → Startup** exports your settings, banner and layouts to a file, and imports one. The close password, history and statistics are not in it.
- Settings are behind the gear in the title bar and kept in `%APPDATA%\Recli\settings.json`.
- Recli uses its own copy of Microsoft's newer console component, so lines stay whole when a window changes size. An administrator window of a copy that is not installed uses the one in Windows instead.
- History is plain text in `%APPDATA%\Recli\history.jsonl`. Start a command with a space to leave it out, and do not type passwords into commands.
- The close password stops accidents and passers-by, not a determined person. If you forget it, delete the `closePassword` line from the settings file.
- Administrator windows keep their saved layout apart, where only administrators can change it.
- Command Prompt reports less than PowerShell, so its history has no success or failure and only approximate times.
- Suggestions need the standard prompt. Colouring works on full `dir` and `ls` listings, not bare names.
- Recli cannot be the Windows default terminal, and has no tabs, custom shell profiles or a see-through window.

## Build

You need [Go](https://go.dev/dl/), [Node.js](https://nodejs.org/) and Wails (`go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.2`).

    build.bat        # build\bin\recli.exe
    build.bat test   # build and run all tests

`wails dev` runs the app with live reload.

| Folder | What is in it |
|---|---|
| `main.go` | The entry point, which builds in the page and the font |
| `internal/app/` | The window, its shells and everything the page can ask for |
| `internal/conpty/` | Microsoft's console component, built into the program |
| `internal/` (the rest) | Shells, settings, history, banner, updates and Windows integration |
| `frontend/` | The interface (TypeScript and xterm.js) and its tests |
| `build/` | Icon and Windows details |
| `docs/` | [Original design](docs/design.md) and screenshots |

## Release

Run `release.bat` on `main` with no changes waiting to be committed. It raises the last number of `productVersion` in `wails.json` (`0.39.0` becomes `0.39.1`), commits and pushes that, then pushes the tag of `v` plus that version. Run `release.bat check` to build and test without releasing.

[GitHub then builds, tests and publishes it](.github/workflows/release.yml) as `recli.exe`, the file that `release.bat` and `build.bat` make. Copies of Recli then offer the update, and the `irm` line installs it. Drafts and pre-releases are ignored, and the repository must be public.

Releases built this way carry a signed record of the commit and workflow that made them. To check a download:

    gh attestation verify recli.exe --repo alternat0r/recli

## Privacy

Recli collects no data about you; what it keeps stays on your computer. It goes online for updates and, if you turn it on, to ask the AI server you choose. See the [Privacy Policy](PRIVACY.md).

## Licence & Credit

[Apache 2.0](LICENSE). The VT323 font is under the [SIL Open Font License](frontend/src/assets/VT323-OFL.txt). Recli carries Microsoft's [console component (ConPTY)](https://github.com/microsoft/terminal), under the [MIT License](internal/conpty/files/LICENSE).

