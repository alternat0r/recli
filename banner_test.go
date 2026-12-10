package main

import (
	"bytes"
	"os"
	"strings"
	"testing"
	"time"

	"recli/internal/pty"
)

// Command Prompt reads the banner's text as part of a command line, so check that
// every character that means something to it comes out as written.
func TestCmdPrintsTheBannerAsWritten(t *testing.T) {
	printedByCmd(t, []string{`|_| \_\_____\____|`, " User : a&b|c<d>e^f(g)h", "", " IP   : 10.0.0.1", "END-OF-BANNER"})
}

// printedByCmd checks that Command Prompt prints each line as written. The last
// must be "END-OF-BANNER".
func printedByCmd(t *testing.T, lines []string) {
	t.Helper()
	path, err := shellPath("cmd")
	if err != nil {
		t.Fatal(err)
	}
	args, env, err := shellArgs("cmd", "token-1", lines)
	if err != nil {
		t.Fatal(err)
	}
	session, err := pty.Start(path, os.TempDir(), 120, 30, env, args...)
	if err != nil {
		t.Fatal(err)
	}
	read := make(chan []byte, 100)
	go func() {
		for {
			buf := make([]byte, 4096)
			n, err := session.Read(buf)
			read <- buf[:n]
			if err != nil {
				close(read)
				return
			}
		}
	}()
	defer func() {
		session.Close()
		for range read {
		}
	}()

	var output bytes.Buffer
	deadline := time.After(30 * time.Second)
	// The console may pass the prompt's folder report on before it draws the text.
	for !strings.Contains(output.String(), "END-OF-BANNER") {
		select {
		case data := <-read:
			output.Write(data)
		case <-deadline:
			t.Fatalf("no banner in %q", output.String())
		}
	}
	for _, line := range lines {
		if !strings.Contains(output.String(), line) {
			t.Errorf("missing %q in %q", line, output.String())
		}
	}
	if strings.Contains(output.String(), "RECLI_") {
		t.Errorf("a variable name was printed: %q", output.String())
	}
}

func TestEveryBannerStyleCanBePrinted(t *testing.T) {
	for i, art := range bannerStyles {
		lines := append(strings.Split(art, "\n"), "END-OF-BANNER")
		for _, line := range lines {
			if strings.ContainsAny(line, `"%`) || len(line) > 48 || strings.IndexFunc(line, func(r rune) bool { return r < ' ' || r > '~' }) >= 0 {
				t.Errorf("style %d cannot be handed to Command Prompt: %q", i, line)
			}
		}
		printedByCmd(t, lines)
	}
}

func TestARandomBannerIsNotTheLastOne(t *testing.T) {
	last := ""
	for range 50 {
		got := strings.Join(bannerArt(true), "\n")
		if got == last {
			t.Fatal("the same lettering twice running")
		}
		last = got
	}
	if got := bannerArt(false); !strings.HasPrefix(bannerStyles[0], got[0]) {
		t.Errorf("the usual lettering is not the first: %q", got[0])
	}
}
