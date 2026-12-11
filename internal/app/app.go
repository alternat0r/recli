// Package app is Recli behind its window: the shells, and what the page may ask
// of Windows.
package app

import (
	"context"
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"recli/internal/banner"
	"recli/internal/history"
	"recli/internal/pty"
	"recli/internal/shell"
	"recli/internal/sysinfo"
)

// App owns the shell processes, one per pane. Its exported methods are callable
// from the web side, which picks the id of each shell it starts.
type App struct {
	ctx context.Context

	mu       sync.Mutex
	sessions map[int]*pty.PTY
	info     map[int]*paneInfo // for the history, by the same ids

	confirmClose atomic.Bool // ask before the window closes
	quitting     atomic.Bool // the app is closing itself, so do not ask
	unanswered   atomic.Bool // the web side was told to ask and has not yet

	startShell  string       // the shell this window was opened for, if one was named
	openFolder  string       // the folder it was opened in, if one was named
	keepHistory atomic.Bool  // commands and terminals are being recorded
	showBanner  atomic.Bool  // new terminals print the banner
	bannerText  atomic.Value // the user's own banner, a string; "" for the built-in one
	// randomBanner picks the banner's lettering anew each time.
	randomBanner atomic.Bool
	toTray       atomic.Bool // minimising hides the window by the clock

	asking sync.Map // the answers awaited from the AI: id to context.CancelFunc

	sampler sysinfo.Sampler // for the status bar
	counter counter         // for the statistics

	stopUpdate context.CancelFunc // of the download under way, kept under mu
}

func NewApp() *App {
	a := &App{sessions: map[int]*pty.PTY{}, info: map[int]*paneInfo{}}
	a.confirmClose.Store(true)
	a.keepHistory.Store(true)
	a.showBanner.Store(true)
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
			// This brings back a minimised window too. WindowUnminimise would
			// also shrink a maximised one.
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
	a.counter.start()
}

func (a *App) shutdown(context.Context) {
	a.counter.save()
	a.mu.Lock()
	sessions, info := a.sessions, a.info
	a.sessions, a.info = map[int]*pty.PTY{}, map[int]*paneInfo{}
	a.mu.Unlock()
	for _, pane := range info {
		if pane.answers != "" {
			os.Remove(pane.answers)
		}
		a.ended(*pane, "ended")
	}
	for _, session := range sessions {
		session.Close()
	}
	removeProtectedFolder()
}

// Launch is what the web side asks for when it starts a shell.
type Launch struct {
	ID     int    `json:"id"`
	Pane   int    `json:"pane"`
	Label  string `json:"label"`
	Shell  string `json:"shell"`
	Folder string `json:"folder"` // "" or a folder that is gone means home
	Token  string `json:"token"`  // proves that a reported command is from the shell
	Cols   int    `json:"cols"`
	Rows   int    `json:"rows"`
}

// Start launches the named shell at the given size. It gives the columns the
// banner's lettering needs to stay whole, or 0 if there is none.
func (a *App) Start(launch Launch) (int, error) {
	id := launch.ID
	path, err := shell.Path(launch.Shell, isAdmin())
	if err != nil {
		return 0, err
	}
	var lines []string
	var lettering int
	if a.showBanner.Load() {
		own, _ := a.bannerText.Load().(string)
		lines, lettering = banner.Lines(version(), own, launch.Shell, a.randomBanner.Load(), isAdmin(), launch.Cols, launch.Rows)
	}
	answers := newAIFile()
	var macros []shell.Macro
	if launch.Shell == "cmd" && answers != "" {
		if exe, err := os.Executable(); err == nil {
			macros = []shell.Macro{{Name: a.aiName(), Command: printMacro(exe, answers, launch.Token)}}
		}
	}
	args, env, err := shell.Args(launch.Shell, launch.Token, lines, macros...)
	if err != nil {
		return 0, err
	}
	folder, err := os.UserHomeDir()
	if err != nil {
		return 0, err
	}
	if stat, err := os.Stat(launch.Folder); err == nil && stat.IsDir() && filepath.IsAbs(launch.Folder) {
		folder = launch.Folder
	}
	// A folder inside Linux is one WSL is better asked for by name.
	if launch.Shell == "wsl" && strings.HasPrefix(folder, `\\`) {
		args = append(args, "--cd", folder)
	}
	// Set even when empty, so that one left in the user's environment, which an
	// ordinary program can write, is never what an administrator shell reads.
	env = append(env, "RECLI_AI="+answers)
	session, err := pty.Start(path, folder, launch.Cols, launch.Rows, env, args...)
	if err != nil {
		return 0, err
	}
	info := paneInfo{pane: launch.Pane, label: launch.Label, shell: launch.Shell, folder: folder, started: time.Now(), answers: answers}

	a.Close(id) // The id is only in use if the web side was reloaded.
	a.mu.Lock()
	a.sessions[id] = session
	copied := info
	a.info[id] = &copied
	a.mu.Unlock()
	a.counter.opened(launch.Pane)
	a.record(info, history.Record{Time: info.started.UTC().Format(time.RFC3339), Kind: "opened"})
	go a.forward(id, session)
	return lettering, nil
}

// SystemStats reads how busy the computer is, for the status bar. The graphics
// card is asked only if wanted.
func (a *App) SystemStats(gpu bool) sysinfo.Stats { return a.sampler.Read(gpu) }

// Close ends the shell with this id, if it is running.
func (a *App) Close(id int) { a.end(id, "closed") }

func (a *App) end(id int, why string) {
	a.mu.Lock()
	session, info := a.sessions[id], a.info[id]
	delete(a.sessions, id)
	delete(a.info, id)
	a.mu.Unlock()
	if info != nil {
		if info.answers != "" {
			os.Remove(info.answers)
		}
		a.ended(*info, why)
	}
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
		a.end(id, "exited")
		runtime.EventsEmit(a.ctx, "exit", id)
	}
}
