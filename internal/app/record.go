package app

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"recli/internal/desktop"
	"recli/internal/history"
	"recli/internal/settings"
	"recli/internal/stats"
)

// What the history needs to know about one running shell.
type paneInfo struct {
	pane    int
	label   string
	shell   string
	folder  string
	started time.Time
	answers string // the file the shell prints the AI's answers from; "" if it cannot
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
	if c.Command != "" {
		a.counter.count(stats.Totals{Commands: 1})
	}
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

// An administrator window has a session of its own, which ordinary programs
// cannot change.
var (
	elevated      = isAdmin
	adminSessions = &desktop.AdminSessions
)

// LoadSession returns the saved session, or "" if there is none.
func (a *App) LoadSession() string {
	if elevated() {
		return adminSessions.Load()
	}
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

// SaveSession keeps the session; "" forgets it.
func (a *App) SaveSession(session string) error {
	if elevated() {
		return adminSessions.Save(session)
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
