# Privacy Policy

Last updated: 11 December 2026

Recli is a terminal for Windows. It has no accounts, advertising, analytics or crash reporting, and its author receives no data from it. What it keeps stays on your computer.

This policy covers the Recli program and its install script. It does not cover the shells and programs you run inside Recli, which keep and send data in their own ways.

## What Recli keeps on your computer

| What | Contents | Where |
|---|---|---|
| History | Commands you ran, with the time, folder, shell, pane label and whether they failed; also when terminals opened and closed | `history.jsonl` |
| Settings | Your choices, your own banner and, if set, a salted hash of the close password (never the password) | `settings.json` |
| Layouts and last session | How panes were split, with their labels, colours, shells and folders | `layouts.json`, `session.json` |
| Statistics | Counts and times only, such as characters typed and time open; never what was typed | `stats.json` |
| Web view data | Working files of the window that draws Recli | `%APPDATA%\recli.exe`, and `%LOCALAPPDATA%\Recli` |

These files are in `%APPDATA%\Recli`, or in `recli-data` beside the program for a portable copy.

- History, settings and the other files are plain text. Anyone, or any program, with access to your Windows account can read them.
- Administrator windows record their history in the same file. Their layouts and session are kept in the registry, under `HKEY_LOCAL_MACHINE\SOFTWARE\Recli`.
- Options you switch on, such as starting with Windows or "Open in Recli" in Explorer, add entries to your registry.

**Do not type passwords or keys into commands.** They would be kept in the history, and shells keep their own histories too. A command that starts with a space is left out of Recli's history.

## What goes over the network

Recli itself connects to the internet only to look for and fetch updates, from GitHub.

- With **Check for updates** on (it is on at first), Recli asks GitHub for the latest release when it starts and once a day. You can turn this off under **Settings → Startup**.
- **Check now**, installing an update, and the `irm` install line also contact GitHub.

GitHub receives what any web request carries, such as your IP address and the program's name. Recli sends no information about you, your computer or what you do. [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) applies to those requests.

Recli's window is drawn by Microsoft Edge WebView2, a Windows component. Microsoft may collect diagnostic data from it according to your Windows settings and [Microsoft's privacy statement](https://privacy.microsoft.com/privacystatement). If WebView2 is missing, Recli offers to download it from Microsoft.

Ctrl+clicking a web address opens it in your browser.

## Other information Recli reads

- The banner can show the time, your user name, computer name and local IP address. It is only displayed in the terminal.
- The status bar reads processor, graphics card and memory use.
- The clipboard is read when you paste and written when you copy, including copy on select.

None of this is sent anywhere by Recli.

## Your control

- Turn history off under **Settings**, or clear it from the History screen.
- Delete `%APPDATA%\Recli` (or `recli-data`) and `%LOCALAPPDATA%\Recli` to remove what Recli keeps. Uninstalling leaves your settings and history in place.
- A file made with **Export settings** holds your settings, banner and layouts, including folder paths and labels. Look through it before sharing it.

## Changes and questions

Changes to this policy appear in this file, and its history on GitHub shows what changed. For questions, [open an issue](https://github.com/alternat0r/recli/issues). Issues are public, so do not put private information in them.
