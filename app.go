package main

import (
	"context"
	"encoding/base64"
	"fmt"
	"os"
	"os/exec"
	"sync"
	"sync/atomic"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"recli/internal/pty"
)

// App owns the shell processes, one per pane. Its exported methods are callable
// from the web side, which picks the id of each shell it starts.
type App struct {
	ctx context.Context

	mu       sync.Mutex
	sessions map[int]*pty.PTY

	confirmClose atomic.Bool // ask before the window closes
	quitting     atomic.Bool // the app is closing itself, so do not ask
	unanswered   atomic.Bool // the web side was told to ask and has not yet

	startShell string // the shell this window was opened for, if one was named
}

func NewApp() *App {
	a := &App{sessions: map[int]*pty.PTY{}}
	a.confirmClose.Store(true)
	return a
}

// beforeClose runs when the window is about to close. True keeps it open.
// The web side asks the question, so that it matches the rest of the app.
func (a *App) beforeClose(ctx context.Context) bool {
	locked := a.HasClosePassword()
	if a.quitting.Load() || (!locked && !a.confirmClose.Load()) {
		return false
	}
	// With a password only the web side can ask, so it is told again each time.
	// Should the page hang, Task Manager still ends Recli.
	if !a.unanswered.Swap(true) || locked {
		// Not on this thread: it is the one that has to carry these out.
		go func() {
			runtime.WindowUnminimise(ctx)
			runtime.WindowShow(ctx)
			runtime.EventsEmit(ctx, "close-requested")
		}()
		return true
	}
	// The page never responded to the last request, so use the system's dialog.
	answer, err := runtime.MessageDialog(ctx, runtime.MessageDialogOptions{
		Type:          runtime.QuestionDialog,
		Title:         "Close Recli?",
		Message:       "Close Recli? Everything running in its panes will end.",
		DefaultButton: "No",
	})
	// If the question cannot be shown, do not trap the user in the window.
	return err == nil && answer != "Yes"
}

// CloseAsked records that the web side is showing the close question.
func (a *App) CloseAsked() { a.unanswered.Store(false) }

// Quit closes the window without asking again. It does nothing and returns
// false if a close password is set and this is not it.
func (a *App) Quit(password string) bool {
	if stored := storedPassword(); stored != "" && !passwordMatches(stored, password) {
		return false
	}
	a.quitting.Store(true)
	runtime.Quit(a.ctx)
	return true
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
}

func (a *App) shutdown(context.Context) {
	a.mu.Lock()
	sessions := a.sessions
	a.sessions = map[int]*pty.PTY{}
	a.mu.Unlock()
	for _, session := range sessions {
		session.Close()
	}
}

// Start launches the named shell at the given size.
func (a *App) Start(id int, shell string, cols, rows int) error {
	path, err := shellPath(shell)
	if err != nil {
		return err
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	session, err := pty.Start(path, home, cols, rows)
	if err != nil {
		return err
	}

	a.Close(id) // The id is only in use if the web side was reloaded.
	a.mu.Lock()
	a.sessions[id] = session
	a.mu.Unlock()
	go a.forward(id, session)
	return nil
}

// Close ends the shell with this id, if it is running.
func (a *App) Close(id int) {
	a.mu.Lock()
	session := a.sessions[id]
	delete(a.sessions, id)
	a.mu.Unlock()
	// Closed outside the lock: closing can wait for forward to drain the output,
	// and forward takes the same lock.
	if session != nil {
		session.Close()
	}
}

// Write sends keyboard input to a shell.
func (a *App) Write(id int, data string) error {
	session := a.session(id)
	if session == nil {
		return nil
	}
	_, err := session.Write([]byte(data))
	return err
}

// Resize tells a shell the new terminal size.
func (a *App) Resize(id, cols, rows int) error {
	session := a.session(id)
	if session == nil {
		return nil
	}
	return session.Resize(cols, rows)
}

func (a *App) session(id int) *pty.PTY {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.sessions[id]
}

// forward sends shell output to the web side until the shell ends.
func (a *App) forward(id int, session *pty.PTY) {
	buf := make([]byte, 32*1024)
	for {
		n, err := session.Read(buf)
		if n > 0 && a.session(id) == session {
			// Base64 keeps the bytes intact, including characters split across reads.
			runtime.EventsEmit(a.ctx, "output", id, base64.StdEncoding.EncodeToString(buf[:n]))
		}
		if err != nil {
			break
		}
	}
	// Report only a shell that ended by itself, not one we closed.
	if a.session(id) == session {
		a.Close(id)
		runtime.EventsEmit(a.ctx, "exit", id)
	}
}

// shellPath turns a shell name from the web side into a program to run.
// Only these names are accepted, so the web side cannot run arbitrary programs.
func shellPath(name string) (string, error) {
	if isAdmin() {
		return adminShellPath(name)
	}
	switch name {
	case "powershell":
		// Prefer PowerShell 7 and fall back to Windows PowerShell.
		if path, err := exec.LookPath("pwsh.exe"); err == nil {
			return path, nil
		}
		return "powershell.exe", nil
	case "cmd":
		if path := os.Getenv("ComSpec"); path != "" {
			return path, nil
		}
		return "cmd.exe", nil
	}
	return "", fmt.Errorf("unknown shell %q", name)
}
