package app

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestAnAnswerIsPrintedUpToItsEnd(t *testing.T) {
	file := filepath.Join(t.TempDir(), "recli-ai-1")
	os.WriteFile(file, []byte("one "), 0o600)
	go func() {
		time.Sleep(200 * time.Millisecond)
		os.WriteFile(file, []byte("one two\r\n\r\n\x04"), 0o600)
	}()
	var got strings.Builder
	printFile(file, "tok", func(s string) { got.WriteString(s) }, 10*time.Second)
	if got.String() != "\x1b]7777;tok;ai\x1b\\one two\r\n" {
		t.Fatalf("%q", got.String())
	}
}

func TestOnlyAFileOfAnswersIsPrinted(t *testing.T) {
	file := filepath.Join(t.TempDir(), "secrets.txt")
	os.WriteFile(file, []byte("x\x04"), 0o600)
	printFile(file, "tok", func(s string) { t.Errorf("printed %q", s) }, time.Second)
}
