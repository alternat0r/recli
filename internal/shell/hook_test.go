package shell

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"os"
	"regexp"
	"sync"
	"testing"
	"time"

	"recli/internal/banner"
	"recli/internal/pty"
)

// report is what the script sends about a command that ran.
type report struct {
	Command  string  `json:"command"`
	Started  string  `json:"started"`
	Seconds  float64 `json:"seconds"`
	Failed   bool    `json:"failed"`
	ExitCode int     `json:"exitCode"`
}

// Runs a real PowerShell, unseen, to check what it reports to Recli.
func TestPowerShellReportsCommands(t *testing.T) {
	path, err := Path("powershell", false)
	if err != nil {
		t.Fatal(err)
	}
	lines, _ := banner.Lines("0.0.0", "", "powershell", false, false, 120, 30)
	args, env, err := Args("powershell", "token-1", lines)
	if err != nil {
		t.Fatal(err)
	}
	// Keeps the test's commands out of the user's own PowerShell history.
	args[len(args)-1] = "Set-PSReadLineOption -HistorySaveStyle SaveNothing -ErrorAction Ignore\n" + args[len(args)-1]
	session, err := pty.Start(path, os.TempDir(), 120, 30, env, args...)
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
			// Answer a request for the cursor position, as a terminal would.
			ask := bytes.Contains(buf[:n], []byte("\x1b[6n"))
			mu.Unlock()
			if ask {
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

	pattern := regexp.MustCompile(`\x1b\]7777;token-1;([A-Za-z0-9+/=]+)`)
	count := func(pattern string) int {
		mu.Lock()
		defer mu.Unlock()
		return len(regexp.MustCompile(pattern).FindAll(output.Bytes(), -1))
	}
	// Each prompt reports the folder, so counting those counts the prompts.
	waitFor := func(prompts int) {
		for deadline := time.Now().Add(60 * time.Second); count(`\x1b\]9;9;`) < prompts; {
			if time.Now().After(deadline) {
				mu.Lock()
				defer mu.Unlock()
				t.Fatalf("no prompt %d in %q", prompts, output.String())
			}
			time.Sleep(100 * time.Millisecond)
		}
	}

	commands := []string{"Get-Date -Format yyyy", "cmd /c exit 3", "Get-Item nothing-here"}
	waitFor(1)
	for i, command := range commands {
		time.Sleep(500 * time.Millisecond)
		session.Write([]byte(command + "\r"))
		waitFor(i + 2)
	}

	mu.Lock()
	found := pattern.FindAllSubmatch(output.Bytes(), -1)
	mu.Unlock()
	var got []report
	for _, match := range found {
		data, err := base64.StdEncoding.DecodeString(string(match[1]))
		if err != nil {
			t.Fatal(err)
		}
		var c report
		if err := json.Unmarshal(data, &c); err != nil {
			t.Fatalf("%s: %v", data, err)
		}
		got = append(got, c)
	}
	want := []report{{Command: commands[0]}, {Command: commands[1], Failed: true, ExitCode: 3},
		{Command: commands[2], Failed: true}}
	if len(got) != len(want) {
		t.Fatalf("reported %+v", got)
	}
	for i, c := range got {
		if c.Command != want[i].Command || c.Failed != want[i].Failed || c.ExitCode != want[i].ExitCode || c.Started == "" {
			t.Errorf("command %d: %+v, want %+v", i, c, want[i])
		}
	}
}
