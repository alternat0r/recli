// Package history keeps what happened in Recli's terminals, one JSON record to a
// line, so that a crash can spoil at most the last one.
package history

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"sync"

	"recli/internal/datadir"
)

// Record is one command, or one terminal opening or closing.
type Record struct {
	Time     string  `json:"time"` // RFC 3339; for a command, when it started
	Kind     string  `json:"kind"` // "command", "opened", "closed", "exited" or "ended"
	Pane     int     `json:"pane"`
	Label    string  `json:"label,omitempty"`
	Shell    string  `json:"shell"`
	Folder   string  `json:"folder,omitempty"`
	Command  string  `json:"command,omitempty"`
	Seconds  float64 `json:"seconds,omitempty"` // how long it ran or was open
	Failed   bool    `json:"failed,omitempty"`
	ExitCode int     `json:"exitCode,omitempty"`
	Admin    bool    `json:"admin,omitempty"`
}

// The file is cut to its newer half when it grows past this.
var limit = int64(8 << 20)

var mu sync.Mutex

// Path is where the file lives for the current user.
func Path() (string, error) {
	dir, err := datadir.Dir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "history.jsonl"), nil
}

// Append adds a record to the end of the file.
func Append(path string, r Record) error {
	line, err := json.Marshal(r)
	if err != nil {
		return err
	}
	mu.Lock()
	defer mu.Unlock()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	if err := trim(path); err != nil {
		return err
	}
	file, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = file.Write(append(line, '\n'))
	return errors.Join(err, file.Close())
}

func trim(path string) error {
	info, err := os.Stat(path)
	if err != nil || info.Size() <= limit {
		return nil // a missing file needs no cutting
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	rest := data[len(data)/2:]
	if at := bytes.IndexByte(rest, '\n'); at >= 0 {
		rest = rest[at+1:]
	}
	return os.WriteFile(path, rest, 0o600)
}

// Read returns up to max records, the newest first. Lines it cannot read are
// skipped.
func Read(path string, max int) ([]Record, error) {
	mu.Lock()
	defer mu.Unlock()
	file, err := os.Open(path)
	if errors.Is(err, fs.ErrNotExist) {
		return []Record{}, nil
	}
	if err != nil {
		return nil, err
	}
	defer file.Close()

	records := []Record{}
	lines := bufio.NewScanner(file)
	lines.Buffer(make([]byte, 64<<10), 1<<20)
	for lines.Scan() {
		var r Record
		if json.Unmarshal(lines.Bytes(), &r) == nil && r.Kind != "" {
			records = append(records, r)
		}
	}
	if err := lines.Err(); err != nil {
		return nil, err
	}
	slices.Reverse(records)
	return records[:min(max, len(records))], nil
}

// Clear removes every record.
func Clear(path string) error {
	mu.Lock()
	defer mu.Unlock()
	if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}
