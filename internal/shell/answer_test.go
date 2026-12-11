package shell

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"recli/internal/pty"
)

// Runs real shells, unseen: pressing Recli's key must say it was taken up, print
// the answer's file as it grows, and leave the shell ready for the next command.
func TestShellsPrintAnswers(t *testing.T) {
	for _, shell := range []string{"powershell", "gitbash", "wsl"} {
		t.Run(shell, func(t *testing.T) {
			t.Parallel()
			path, err := Path(shell, false)
			if err != nil {
				t.Skip(err)
			}
			answers := filepath.ToSlash(filepath.Join(t.TempDir(), "answer"))
			args, env, err := Args(shell, "token-1", nil)
			if err != nil {
				t.Fatal(err)
			}
			if shell == "powershell" {
				args[len(args)-1] = "Set-PSReadLineOption -HistorySaveStyle SaveNothing -ErrorAction Ignore\n" + args[len(args)-1]
			} else {
				env = append(env, "HISTFILE=/dev/null")
			}
			session, err := pty.Start(path, os.TempDir(), 120, 30, append(env, "RECLI_AI="+answers), args...)
			if err != nil {
				t.Fatal(err)
			}
			var mu sync.Mutex
			var output bytes.Buffer
			finished := make(chan struct{})
			go func() {
				defer close(finished)
				buf := make([]byte, 4096)
				for {
					n, err := session.Read(buf)
					mu.Lock()
					output.Write(buf[:n])
					mu.Unlock()
					// Answer a request for the cursor position, as a terminal would.
					if bytes.Contains(buf[:n], []byte("\x1b[6n")) {
						session.Write([]byte("\x1b[1;1R"))
					}
					if err != nil {
						return
					}
				}
			}()
			defer func() {
				session.Close()
				<-finished
			}()
			waitFor := func(text string, times int) {
				t.Helper()
				for deadline := time.Now().Add(90 * time.Second); ; time.Sleep(100 * time.Millisecond) {
					mu.Lock()
					seen := output.String()
					mu.Unlock()
					if strings.Count(seen, text) >= times {
						return
					}
					if time.Now().After(deadline) {
						t.Fatalf("no %q in %q", text, seen)
					}
				}
			}

			waitFor("\x1b]9;9;", 1)
			time.Sleep(time.Second)
			os.WriteFile(answers, nil, 0o600)
			session.Write([]byte("@ai a question"))
			time.Sleep(time.Second)
			session.Write([]byte("\x1b[24;7~"))
			waitFor("\x1b]7777;token-1;ai", 1)
			add := func(text string) {
				file, err := os.OpenFile(answers, os.O_WRONLY|os.O_APPEND, 0o600)
				if err != nil {
					t.Fatal(err)
				}
				defer file.Close()
				file.WriteString(text)
			}
			add("first-part-é\r\n")
			waitFor("first-part-é", 1) // before the answer is finished
			add("second-part\r\n\x04")
			waitFor("second-part", 1)
			time.Sleep(time.Second)
			// Had any of the question been left on the line, this would not run.
			session.Write([]byte("echo ready-$((40+2))\r"))
			waitFor("ready-42", 1)
		})
	}
}
