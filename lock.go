package main

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"recli/internal/settings"
)

// The close password keeps someone else from closing Recli. It is not security
// against a determined person: ending the process or editing the settings file
// gets round it.

const (
	passwordField = "closePassword" // in the settings file; never sent to the web side
	hashRounds    = 200_000
	minPassword   = 4
)

// HasClosePassword reports whether closing the window needs a password.
func (a *App) HasClosePassword() bool { return storedPassword() != "" }

// SetClosePassword sets, changes or, with an empty next, removes the password.
// current must match the password in force, if there is one.
func (a *App) SetClosePassword(current, next string) error {
	if stored := storedPassword(); stored != "" && !passwordMatches(stored, current) {
		return errors.New("the current password is wrong")
	}
	value := ""
	if next != "" {
		if len([]rune(next)) < minPassword {
			return fmt.Errorf("use at least %d characters", minPassword)
		}
		var err error
		if value, err = hashPassword(next); err != nil {
			return err
		}
	}
	path, err := settings.Path()
	if err != nil {
		return err
	}
	return settings.Set(path, passwordField, value)
}

// storedPassword is read each time, so that deleting it from the file by hand
// works at once for someone who has forgotten it.
func storedPassword() string {
	path, err := settings.Path()
	if err != nil {
		return ""
	}
	return settings.Text(path, passwordField)
}

// hashPassword gives "rounds$salt$hash", so the password itself is never saved.
func hashPassword(password string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key, err := pbkdf2.Key(sha256.New, password, salt, hashRounds, sha256.Size)
	if err != nil {
		return "", err
	}
	encode := base64.RawStdEncoding.EncodeToString
	return fmt.Sprintf("%d$%s$%s", hashRounds, encode(salt), encode(key)), nil
}

func passwordMatches(stored, password string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 3 {
		return false
	}
	rounds, err := strconv.Atoi(parts[0])
	if err != nil || rounds < 1 || rounds > 10_000_000 {
		return false
	}
	salt, err := base64.RawStdEncoding.DecodeString(parts[1])
	if err != nil {
		return false
	}
	want, err := base64.RawStdEncoding.DecodeString(parts[2])
	if err != nil || len(want) == 0 {
		return false
	}
	got, err := pbkdf2.Key(sha256.New, password, salt, rounds, len(want))
	return err == nil && subtle.ConstantTimeCompare(got, want) == 1
}
