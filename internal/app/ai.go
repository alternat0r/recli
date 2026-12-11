package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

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
// Where it goes and with what key is read from the saved settings, not taken
// from the web side.
func (a *App) AskAI(id int, messages []ai.Message) error {
	// What an AI says may one day be run, and not with these rights.
	if isAdmin() {
		return errors.New("the AI is off in administrator windows")
	}
	path, err := settings.Path()
	if err != nil {
		return err
	}
	current, _ := settings.Load(path)
	if !current.AIEnabled {
		return errors.New("turn the AI on under Settings → AI")
	}
	if current.AIURL == "" || current.AIModel == "" {
		return errors.New("name a server and a model under Settings → AI")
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
	err = ai.Chat(ctx, current.AIURL, keyFor(path, current.AIURL), current.AIModel, messages,
		func(piece string) { runtime.EventsEmit(a.ctx, "ai", id, piece) })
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
