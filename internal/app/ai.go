package app

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"recli/internal/ai"
	"recli/internal/settings"
)

// The key for the AI server is kept in the settings file, encrypted together
// with the server it was given for, and never sent to the web side. Changing the
// address, by hand or by importing settings, does not take the key with it.
const keyField = "aiKey"

type savedKey struct{ Server, Key string }

// keyFor gives the saved key if it belongs to this server, and "" if not.
func keyFor(path, address string) string {
	sealed := settings.Text(path, keyField)
	if sealed == "" {
		return ""
	}
	text, err := ai.Open(sealed)
	if err != nil {
		return ""
	}
	var saved savedKey
	server, err := ai.Server(address)
	if json.Unmarshal([]byte(text), &saved) != nil || err != nil || saved.Server != server {
		return ""
	}
	return saved.Key
}

func saveKey(path, address, key string) error {
	if key = strings.TrimSpace(key); key == "" {
		return settings.Set(path, keyField, "")
	}
	server, err := ai.Server(address)
	if err != nil {
		return err
	}
	text, err := json.Marshal(savedKey{server, key})
	if err != nil {
		return err
	}
	sealed, err := ai.Seal(string(text))
	if err != nil {
		return err
	}
	return settings.Set(path, keyField, sealed)
}

// SaveAIKey keeps the key for the server at address, or with "" forgets it.
func (a *App) SaveAIKey(address, key string) error {
	path, err := settings.Path()
	if err != nil {
		return err
	}
	return saveKey(path, address, key)
}

// HasAIKey reports whether a key is saved for the server at address.
func (a *App) HasAIKey(address string) bool {
	path, err := settings.Path()
	return err == nil && keyFor(path, address) != ""
}

// AIModels lists the models of the server at address.
func (a *App) AIModels(address string) ([]string, error) {
	path, err := settings.Path()
	if err != nil {
		return nil, err
	}
	return ai.Models(a.ctx, address, keyFor(path, address))
}

// AskAI answers a conversation, sending the answer as "ai" events that carry id.
func (a *App) AskAI(id int, messages []ai.Message) error {
	return a.chat(id, messages, func(piece string) { runtime.EventsEmit(a.ctx, "ai", id, piece) })
}

// An answer shown in the terminal is printed by the shell itself, which reads it
// from a file as it is written, so that it knows where the answer has got to.

var background = regexp.MustCompile(`^\d{1,3};\d{1,3};\d{1,3}$`)

// newAIFile names the file for one shell's answers, or gives "" if it is to
// have none. An administrator shell has one whether or not the AI is allowed
// there yet, so that allowing it works in the panes already open.
func newAIFile() string {
	folder := os.TempDir()
	if elevated() {
		if folder = protectedFolder(); folder == "" {
			return ""
		}
	}
	name := make([]byte, 12)
	if _, err := rand.Read(name); err != nil {
		return ""
	}
	return filepath.ToSlash(filepath.Join(folder, "recli-ai-"+hex.EncodeToString(name)))
}

func (a *App) aiFile(session int) string {
	a.mu.Lock()
	defer a.mu.Unlock()
	if info := a.info[session]; info != nil {
		return info.answers
	}
	return ""
}

// BeginAI empties a shell's file, before the shell is told to read it.
func (a *App) BeginAI(session int) error {
	path := a.aiFile(session)
	if path == "" {
		return errors.New("this shell cannot show answers")
	}
	return os.WriteFile(path, nil, 0o600)
}

// aiName is what the user calls the AI.
func (a *App) aiName() string {
	path, err := settings.Path()
	if err != nil {
		return ""
	}
	current, _ := settings.Load(path)
	return current.AIName
}

// AskAIInShell answers into the file of the shell in this session, on the
// background "r;g;b", and gives the answer's text for the conversation. line is
// written over the line above first, where the shell was not given the question.
func (a *App) AskAIInShell(id, session int, colour, line string, messages []ai.Message) (string, error) {
	path := a.aiFile(session)
	if path == "" || !background.MatchString(colour) {
		return "", errors.New("this shell cannot show answers")
	}
	file, err := os.OpenFile(path, os.O_WRONLY|os.O_APPEND, 0o600)
	if err != nil {
		return "", err
	}
	defer file.Close()
	if line != "" {
		io.WriteString(file, "\x1b[1A\r\x1b[2K"+ai.Line(line)+"\r\n")
	}
	printer := ai.NewPrinter(file, colour)
	answered := make(chan struct{})
	defer close(answered)
	go func() {
		clock := time.NewTicker(120 * time.Millisecond)
		defer clock.Stop()
		for {
			select {
			case <-answered:
				return
			case <-clock.C:
				printer.Tick()
			}
		}
	}()
	var said strings.Builder
	err = a.chat(id, messages, func(piece string) {
		said.WriteString(piece)
		printer.Piece(piece)
	})
	problem := ""
	if err != nil {
		problem = err.Error()
	}
	printer.Close(problem)
	return said.String(), nil
}

// chat sends a conversation to the AI. Where it goes and with what key is read
// from the saved settings, not taken from the web side.
func (a *App) chat(id int, messages []ai.Message, piece func(string)) error {
	address, model, key, err := aiTarget()
	if err != nil {
		return err
	}
	size := 0
	for _, m := range messages {
		size += len(m.Content)
	}
	if size > 100_000 {
		return errors.New("that is too much to send; close this and ask again")
	}

	ctx, cancel := context.WithCancel(a.ctx)
	defer cancel()
	a.asking.Store(id, cancel)
	defer a.asking.Delete(id)
	err = ai.Chat(ctx, address, key, model, messages, piece)
	if ctx.Err() != nil {
		return nil // stopped by the user
	}
	return err
}

// StopAI gives up on an answer.
func (a *App) StopAI(id int) {
	if cancel, ok := a.asking.Load(id); ok {
		cancel.(context.CancelFunc)()
	}
}
