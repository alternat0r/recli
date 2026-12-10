package pty

import (
	"bytes"
	"io"
	"os"
	"testing"
	"time"
)

// Runs a real shell: send a command, see its result, then exit.
func TestShellRoundTrip(t *testing.T) {
	p, err := Start("cmd.exe", os.TempDir(), 80, 24, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer p.Close()

	output := make(chan []byte, 1)
	go func() {
		var buf bytes.Buffer
		io.Copy(&buf, p)
		output <- buf.Bytes()
	}()

	if err := p.Resize(100, 30); err != nil {
		t.Fatal(err)
	}
	// The sum only appears if the shell ran the command, not just echoed it.
	if _, err := p.Write([]byte("set /a 1234+4321\r\nexit\r\n")); err != nil {
		t.Fatal(err)
	}

	select {
	case got := <-output:
		if !bytes.Contains(got, []byte("5555")) {
			t.Fatalf("no result in output: %q", got)
		}
	case <-time.After(20 * time.Second):
		t.Fatal("shell did not exit")
	}
}

func TestRejectsBadSize(t *testing.T) {
	if _, err := Start("cmd.exe", os.TempDir(), 0, 24, nil); err == nil {
		t.Fatal("expected an error")
	}
}
