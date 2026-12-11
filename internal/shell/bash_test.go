package shell

import (
	"bytes"
	"io"
	"os"
	"strings"
	"testing"
	"time"

	"recli/internal/pty"
)

// Runs the real shells, where this computer has them: each must print the
// banner, report its folder and report the command with how it ended.
func TestBashReportsToRecli(t *testing.T) {
	for _, name := range []string{"gitbash", "wsl"} {
		t.Run(name, func(t *testing.T) {
			path, err := Path(name, false)
			if err != nil {
				t.Skip(err)
			}
			args, env, err := Args(name, "token-1", []string{`it's "quoted" $HOME %s`})
			if err != nil {
				t.Fatal(err)
			}
			p, err := pty.Start(path, os.TempDir(), 120, 30, env, args...)
			if err != nil {
				t.Fatal(err)
			}
			defer p.Close()
			chunks := make(chan []byte, 100)
			go func() {
				defer close(chunks)
				for {
					b := make([]byte, 4096)
					n, err := p.Read(b)
					if n > 0 {
						chunks <- b[:n]
					}
					if err != nil {
						return
					}
				}
			}()
			var got bytes.Buffer
			wait := func(text string) {
				deadline := time.After(60 * time.Second)
				for !strings.Contains(got.String(), text) {
					select {
					case chunk, open := <-chunks:
						if !open {
							t.Fatalf("ended before %q: %q", text, got.String())
						}
						got.Write(chunk)
						if bytes.Contains(chunk, []byte("\x1b[c")) {
							p.Write([]byte("\x1b[?1;2c"))
						}
					case <-deadline:
						t.Fatalf("no %q in %q", text, got.String())
					}
				}
			}
			wait("]9;9;")
			wait(`it's "quoted" $HOME %s`)
			got.Reset()
			p.Write([]byte("false\r"))
			wait("]7777;token-1;b;1;ZmFsc2U=") // "false", which ended with 1
			wait("]9;9;")
			p.Write([]byte("exit\r"))
			io.Copy(io.Discard, p)
		})
	}
}
