// Package stats keeps the running totals shown under Settings: numbers and
// times only, never what was typed.
package stats

import (
	"encoding/json"
	"os"
	"path/filepath"
	"syscall"
	"time"

	"golang.org/x/sys/windows"
)

// Totals is everything counted since Recli was first used.
type Totals struct {
	FirstUsed int64 `json:"firstUsed"` // Unix seconds
	Launches  int64 `json:"launches"`
	Open      int64 `json:"open"`    // seconds Recli has been running
	Active    int64 `json:"active"`  // seconds of those spent typing
	Longest   int64 `json:"longest"` // seconds of the longest single run
	Typed     int64 `json:"typed"`
	Commands  int64 `json:"commands"`
	Terminals int64 `json:"terminals"`
}

// Add counts more of everything. The longest run is the greater of the two.
func (t *Totals) Add(more Totals) {
	t.Launches += more.Launches
	t.Open += more.Open
	t.Active += more.Active
	t.Longest = max(t.Longest, more.Longest)
	t.Typed += more.Typed
	t.Commands += more.Commands
	t.Terminals += more.Terminals
}

// Load reads the totals. A file that is missing or damaged counts as empty.
func Load(path string) Totals {
	var t Totals
	data, err := os.ReadFile(path)
	if err != nil || json.Unmarshal(data, &t) != nil {
		return Totals{}
	}
	return t
}

// Save adds more to what is in the file. Other Recli windows may be doing the
// same, so each takes its turn.
func Save(path string, more Totals) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	unlock, err := lock(path + ".lock")
	if err != nil {
		return err
	}
	defer unlock()
	t := Load(path)
	if t.FirstUsed == 0 {
		t.FirstUsed = created(filepath.Dir(path)).Unix()
	}
	t.Add(more)
	data, err := json.Marshal(t)
	if err != nil {
		return err
	}
	// Written aside and renamed, so that being cut off leaves the old one.
	if err := os.WriteFile(path+".tmp", data, 0o600); err != nil {
		return err
	}
	return os.Rename(path+".tmp", path)
}

// lock opens a file that no one else can open until it is let go.
func lock(path string) (func(), error) {
	name, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, err
	}
	for tries := 0; ; tries++ {
		handle, err := windows.CreateFile(name, windows.GENERIC_WRITE, 0, nil,
			windows.OPEN_ALWAYS, windows.FILE_ATTRIBUTE_NORMAL, 0)
		if err == nil {
			return func() { windows.CloseHandle(handle) }, nil
		}
		if tries == 100 {
			return nil, err
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// created is when the folder Recli keeps its files in was made: the first time
// it was run, also for those who used it before anything was counted.
func created(folder string) time.Time {
	if info, err := os.Stat(folder); err == nil {
		if data, ok := info.Sys().(*syscall.Win32FileAttributeData); ok {
			return time.Unix(0, data.CreationTime.Nanoseconds())
		}
	}
	return time.Now()
}
