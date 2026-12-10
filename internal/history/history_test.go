package history

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAppendReadClear(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sub", "history.jsonl")
	if records, err := Read(path, 10); err != nil || len(records) != 0 {
		t.Fatalf("a missing file: %v, %v", records, err)
	}
	for _, command := range []string{"one", "two", "three"} {
		if err := Append(path, Record{Kind: "command", Command: command}); err != nil {
			t.Fatal(err)
		}
	}
	file, _ := os.OpenFile(path, os.O_APPEND|os.O_WRONLY, 0)
	file.WriteString("{half a li\n")
	file.Close()

	records, err := Read(path, 2)
	if err != nil || len(records) != 2 || records[0].Command != "three" || records[1].Command != "two" {
		t.Fatalf("got %v, %v", records, err)
	}
	if err := Clear(path); err != nil {
		t.Fatal(err)
	}
	if records, _ := Read(path, 10); len(records) != 0 {
		t.Fatalf("after clearing: %v", records)
	}
}

func TestOldRecordsAreDropped(t *testing.T) {
	old := limit
	limit = 2000
	defer func() { limit = old }()
	path := filepath.Join(t.TempDir(), "history.jsonl")
	for range 100 {
		Append(path, Record{Kind: "command", Command: strings.Repeat("x", 50)})
	}
	Append(path, Record{Kind: "command", Command: "newest"})
	info, _ := os.Stat(path)
	records, err := Read(path, 1000)
	if err != nil || info.Size() > 3000 || records[0].Command != "newest" {
		t.Fatalf("size %d, error %v", info.Size(), err)
	}
}
