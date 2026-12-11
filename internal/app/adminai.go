package app

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"

	"recli/internal/ai"
	"recli/internal/desktop"
	"recli/internal/settings"
)

// The AI is off in administrator windows until it is allowed from one of them.
// The permission, and where it sends questions, are kept in the registry where
// only administrators can write: the settings file can be changed by any program
// the user runs, which could otherwise point an administrator window's AI at a
// server of its own.
var adminAIStore = &desktop.AdminAI

type adminAI struct {
	URL    string `json:"url"`
	Model  string `json:"model"`
	Screen bool   `json:"screen"`
	Key    string `json:"key,omitempty"` // as ai.Seal made it
}

func loadAdminAI() (adminAI, bool) {
	var c adminAI
	text := adminAIStore.Load()
	return c, text != "" && json.Unmarshal([]byte(text), &c) == nil && c.URL != "" && c.Model != ""
}

// AdminAIState is what an administrator window is told about its AI.
type AdminAIState struct {
	Allowed bool   `json:"allowed"`
	URL     string `json:"url"`
	Model   string `json:"model"`
	Screen  bool   `json:"screen"`
}

// AdminAI says whether this administrator window may use the AI, and how.
func (a *App) AdminAI() AdminAIState {
	if !elevated() {
		return AdminAIState{}
	}
	c, ok := loadAdminAI()
	if !ok {
		return AdminAIState{}
	}
	return AdminAIState{Allowed: true, URL: c.URL, Model: c.Model, Screen: c.Screen}
}

// AllowAdminAI lets administrator windows ask this server, with the key saved
// for it now.
func (a *App) AllowAdminAI(address, model string, screen bool) error {
	if !elevated() {
		return errors.New("only an administrator window can allow this")
	}
	address, model = strings.TrimSpace(address), strings.TrimSpace(model)
	if _, err := ai.Server(address); err != nil {
		return err
	}
	if model == "" {
		return errors.New("name a model first")
	}
	path, err := settings.Path()
	if err != nil {
		return err
	}
	c := adminAI{URL: address, Model: model, Screen: screen}
	if key := keyFor(path, address); key != "" {
		if c.Key, err = ai.Seal(key); err != nil {
			return err
		}
	}
	text, err := json.Marshal(c)
	if err != nil {
		return err
	}
	return adminAIStore.Save(string(text))
}

// ForbidAdminAI turns the AI off in administrator windows again.
func (a *App) ForbidAdminAI() error {
	if !elevated() {
		return errors.New("only an administrator window can change this")
	}
	return adminAIStore.Save("")
}

// aiTarget is where a question goes and with what, read from where this window
// trusts: never from the web side.
func aiTarget() (address, model, key string, err error) {
	if elevated() {
		c, ok := loadAdminAI()
		if !ok {
			return "", "", "", errors.New("the AI is off in administrator windows; allow it under Settings → AI in this window")
		}
		if c.Key != "" {
			if key, err = ai.Open(c.Key); err != nil {
				return "", "", "", err
			}
		}
		return c.URL, c.Model, key, nil
	}
	path, err := settings.Path()
	if err != nil {
		return "", "", "", err
	}
	current, _ := settings.Load(path)
	if !current.AIEnabled {
		return "", "", "", errors.New("turn the AI on under Settings → AI")
	}
	if current.AIURL == "" || current.AIModel == "" {
		return "", "", "", errors.New("name a server and a model under Settings → AI")
	}
	return current.AIURL, current.AIModel, keyFor(path, current.AIURL), nil
}

// An administrator shell prints its answers from a folder that only
// administrators can write in, made once for this run of Recli.
var (
	protected     string
	protectedOnce sync.Once
)

func protectedFolder() string {
	protectedOnce.Do(func() {
		windir, err := windows.GetSystemWindowsDirectory()
		if err != nil {
			return
		}
		name := make([]byte, 12)
		if _, err := rand.Read(name); err != nil {
			return
		}
		path := filepath.Join(windir, "Temp", "recli-ai-"+hex.EncodeToString(name))
		// Owned by the administrators, with nobody else let in.
		descriptor, err := windows.SecurityDescriptorFromString("O:BAD:P(A;OICI;FA;;;BA)(A;OICI;FA;;;SY)")
		if err != nil {
			return
		}
		attributes := windows.SecurityAttributes{SecurityDescriptor: descriptor}
		attributes.Length = uint32(unsafe.Sizeof(attributes))
		utf16, err := windows.UTF16PtrFromString(path)
		// It fails if the folder is there already, which would not be ours.
		if err == nil && windows.CreateDirectory(utf16, &attributes) == nil {
			protected = path
		}
	})
	return protected
}

func removeProtectedFolder() {
	if protected != "" {
		os.RemoveAll(protected)
	}
}
