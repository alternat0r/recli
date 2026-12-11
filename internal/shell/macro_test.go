package shell

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"recli/internal/pty"
)

// Runs a real Command Prompt: whatever follows the AI's name on the line, none
// of it may be run.
func TestNothingAfterTheNameIsRunByCommandPrompt(t *testing.T) {
	path, err := Path("cmd", false)
	if err != nil {
		t.Fatal(err)
	}
	args, env, err := Args("cmd", "token-1", nil, Macro{Name: "ai", Command: "mkdir ran"})
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	session, err := pty.Start(path, dir, 120, 30, env, args...)
	if err != nil {
		t.Fatal(err)
	}
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		buf := make([]byte, 4096)
		for {
			if _, err := session.Read(buf); err != nil {
				return
			}
		}
	}()
	defer func() {
		session.Close()
		<-finished
	}()
	lines := []string{"@ai a & echo x>one.txt", "@AI a | echo x>two.txt", "@ai a > three.txt", `@ai "q && echo x>four.txt`}
	time.Sleep(2 * time.Second)
	for _, line := range lines {
		session.Write([]byte(line + "\r"))
		time.Sleep(700 * time.Millisecond)
	}
	if _, err := os.Stat(filepath.Join(dir, "ran")); err != nil {
		t.Fatal("the macro never ran, so this shows nothing")
	}
	made, _ := filepath.Glob(filepath.Join(dir, "*.txt"))
	if len(made) != 0 {
		t.Fatalf("text after the name was run: %v", made)
	}
}
