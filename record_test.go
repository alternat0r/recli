package main

import (
	"strings"
	"testing"
	"time"
)

func TestHistoryAndSession(t *testing.T) {
	t.Setenv("AppData", t.TempDir())
	a := NewApp()
	a.info[1] = &paneInfo{pane: 3, label: "web", shell: "cmd", folder: `C:\work`, started: time.Now()}

	a.RecordCommand(1, Command{Command: "dir"})
	a.RecordCommand(1, Command{Command: " secret"}) // left out: starts with a space
	a.RecordCommand(2, Command{Command: "nobody"})  // no such shell
	a.RecordCommand(1, Command{Command: strings.Repeat("é", 5000)})
	a.keepHistory.Store(false)
	a.RecordCommand(1, Command{Command: "not kept"})

	records, err := a.History()
	if err != nil || len(records) != 2 {
		t.Fatalf("got %d records, %v", len(records), err)
	}
	if r := records[1]; r.Command != "dir" || r.Pane != 3 || r.Label != "web" || r.Folder != `C:\work` {
		t.Errorf("record: %+v", r)
	}
	if got := len(records[0].Command); got > 4010 {
		t.Errorf("a long command was kept whole: %d bytes", got)
	}

	if err := a.SaveSession(`{"x":1}`); err != nil {
		t.Fatal(err)
	}
	want := `{"x":1}`
	if isAdmin() {
		want = "" // an administrator window keeps none
	}
	if got := a.LoadSession(); got != want {
		t.Errorf("session %q, want %q", got, want)
	}
	if err := a.SaveSession(""); err != nil || a.LoadSession() != "" {
		t.Errorf("the session was not forgotten: %v", err)
	}
}

func TestShellArgs(t *testing.T) {
	args, env, err := shellArgs("powershell", "abc-123", []string{`it's "quoted"`})
	if err != nil || !strings.Contains(args[2], "7777;abc-123;") || strings.Contains(args[2], `"`) ||
		strings.Contains(args[2], "quoted") || len(env) != 1 {
		t.Fatalf("%v, %v", args, err)
	}
	if _, _, err := shellArgs("powershell", "'; Remove-Item x; '", nil); err == nil {
		t.Error("a token that could end the script's text was accepted")
	}
}
