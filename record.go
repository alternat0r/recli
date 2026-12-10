package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"recli/internal/history"
	"recli/internal/settings"
)

// What the history needs to know about one running shell.
type paneInfo struct {
	pane    int
	label   string
	shell   string
	folder  string
	started time.Time
}

// record adds to the history, if it is being kept. A history that cannot be
// written must not get in the way of the terminal.
func (a *App) record(info paneInfo, r history.Record) {
	if !a.keepHistory.Load() {
		return
	}
	path, err := history.Path()
	if err != nil {
		return
	}
	r.Pane, r.Label, r.Shell, r.Admin = info.pane, info.label, info.shell, isAdmin()
	if r.Folder == "" {
		r.Folder = info.folder
	}
	if err := history.Append(path, r); err != nil {
		println("history:", err.Error())
	}
}

// ended records that a shell is over.
func (a *App) ended(info paneInfo, kind string) {
	now := time.Now()
	a.record(info, history.Record{Time: now.UTC().Format(time.RFC3339), Kind: kind,
		Seconds: now.Sub(info.started).Seconds()})
}

// Describe keeps the label and folder of a running shell up to date.
func (a *App) Describe(id int, label, folder string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if info := a.info[id]; info != nil {
		info.label, info.folder = label, folder
	}
}

// Command is what the web side saw run in a shell.
type Command struct {
	Command  string  `json:"command"`
	Folder   string  `json:"folder"`
	Started  string  `json:"started"` // RFC 3339
	Seconds  float64 `json:"seconds"`
	Failed   bool    `json:"failed"`
	ExitCode int     `json:"exitCode"`
}

// RecordCommand adds a command to the history. One typed after a space is left
// out, so that something private can be run without being kept.
func (a *App) RecordCommand(id int, c Command) {
	a.mu.Lock()
	info, running := a.info[id], paneInfo{}
	if info != nil {
		running = *info
	}
	a.mu.Unlock()
	if info == nil || c.Command == "" || strings.HasPrefix(c.Command, " ") {
		return
	}
	if len(c.Command) > 4000 {
		c.Command = strings.ToValidUTF8(c.Command[:4000], "") + "…"
	}
	a.record(running, history.Record{Time: c.Started, Kind: "command", Command: c.Command,
		Folder: c.Folder, Seconds: c.Seconds, Failed: c.Failed, ExitCode: c.ExitCode})
}

// History returns the newest records first.
func (a *App) History() ([]history.Record, error) {
	path, err := history.Path()
	if err != nil {
		return nil, err
	}
	return history.Read(path, 2000)
}

// ClearHistory removes the whole history.
func (a *App) ClearHistory() error {
	path, err := history.Path()
	if err != nil {
		return err
	}
	return history.Clear(path)
}

// The session is the layout to offer at the next start. The web side makes sense
// of it; here it is only kept.
func sessionPath() (string, error) {
	path, err := settings.Path()
	if err != nil {
		return "", err
	}
	return filepath.Join(filepath.Dir(path), "session.json"), nil
}

// LoadSession returns the saved session, or "" if there is none.
func (a *App) LoadSession() string {
	path, err := sessionPath()
	if err != nil {
		return ""
	}
	data, err := os.ReadFile(path)
	if err != nil || len(data) > 1<<20 {
		return ""
	}
	return string(data)
}

// SaveSession keeps the session; "" forgets it. An administrator window neither
// keeps nor restores one: the file can be changed without those rights.
func (a *App) SaveSession(session string) error {
	if isAdmin() {
		return nil
	}
	path, err := sessionPath()
	if err != nil {
		return err
	}
	if session == "" {
		if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	// Written aside and renamed, so that being cut off leaves the old one.
	if err := os.WriteFile(path+".tmp", []byte(session), 0o600); err != nil {
		return err
	}
	return os.Rename(path+".tmp", path)
}

var plainToken = regexp.MustCompile(`^[0-9a-zA-Z-]{1,64}$`)

// PowerShell tells Recli, just before each prompt, what ran and where it is now.
// The messages are terminal control sequences, which are not shown. The user's
// own prompt is kept. NONCE stops other output posing as a command.
const powershellHook = `$global:__recliLast = $null
$global:__recliPrompt = $function:prompt
function global:prompt {
$ok = $global:?
$code = $global:LASTEXITCODE
$e = [char]27
$out = ''
try {
$h = Get-History -Count 1
# At the first prompt the newest entry is this script itself.
if ($null -eq $global:__recliLast) {
$global:__recliLast = [long]$h.Id
} elseif ($h -and $h.Id -ne $global:__recliLast) {
$global:__recliLast = $h.Id
$j = ConvertTo-Json -Compress @{command = $h.CommandLine; started = $h.StartExecutionTime.ToUniversalTime().ToString('o'); seconds = ($h.EndExecutionTime - $h.StartExecutionTime).TotalSeconds; failed = (-not $ok); exitCode = $(if ($ok -or $code -eq $global:__recliCode) { 0 } else { [int]$code })}
$out = $e + ']7777;NONCE;' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($j)) + $e + '\'
}
# The code stays until another program sets one, so only a new one is reported.
$global:__recliCode = $code
if ($PWD.Provider.Name -eq 'FileSystem') { $out += $e + ']9;9;' + $PWD.ProviderPath + $e + '\' }
} catch {}
$global:LASTEXITCODE = $code
if (-not $ok) { Write-Error 'recli' -ErrorAction Ignore }
$out + ((& $global:__recliPrompt) -join '')
}`

// shellArgs gives the options and extra variables that make a shell print the
// banner, report its folder and, for PowerShell, report its commands. Command
// Prompt can only report the folder. The shell prints the banner itself, so that
// it is part of the console's own screen and survives being redrawn. It is
// handed over in variables, so that nothing in it is ever read as a command.
func shellArgs(shell, nonce string, banner []string) (args, env []string, err error) {
	if !plainToken.MatchString(nonce) {
		return nil, nil, errors.New("bad token")
	}
	if shell == "cmd" {
		var show, forget strings.Builder
		for i, line := range banner {
			name := fmt.Sprintf("RECLI_%d", i)
			// An unset variable would be printed by name, so none is left empty.
			env = append(env, name+"="+cmdEscape.Replace(line)+" ")
			fmt.Fprintf(&show, "echo(%%%s%%&", name)
			fmt.Fprintf(&forget, "set %s=&", name)
		}
		return []string{"/K", show.String() + forget.String() + `prompt $E]9;9;$P$E\%PROMPT%`}, env, nil
	}
	script := strings.Replace(powershellHook, "NONCE", nonce, 1)
	if len(banner) > 0 {
		env = []string{"RECLI_BANNER=" + strings.Join(banner, "\n")}
		script = "Write-Host $env:RECLI_BANNER\n$env:RECLI_BANNER = $null\n" + script
	}
	// Encoding would hide the script from antivirus tools, which rightly mistrust that.
	return []string{"-NoExit", "-Command", script}, env, nil
}
