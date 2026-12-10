package main

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/windows/registry"

	"recli/internal/desktop"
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

	// Stand-ins for the registry and for who is running, so that the test gives
	// the same answers with or without rights and leaves the real one alone.
	store := desktop.SessionStore{Root: registry.CURRENT_USER, Path: `Software\Recli-test-record`}
	wasElevated, wasStore := elevated, adminSessions
	adminSessions = &store
	t.Cleanup(func() {
		elevated, adminSessions = wasElevated, wasStore
		registry.DeleteKey(store.Root, store.Path)
	})

	// A normal window and an administrator one each get back their own.
	for _, admin := range []bool{false, true} {
		elevated = func() bool { return admin }
		if got := a.LoadSession(); got != "" {
			t.Errorf("admin %v starts with %q", admin, got)
		}
		want := fmt.Sprintf(`{"admin":%v}`, admin)
		if err := a.SaveSession(want); err != nil {
			t.Fatal(err)
		}
		if got := a.LoadSession(); got != want {
			t.Errorf("admin %v: session %q", admin, got)
		}
	}
	for _, admin := range []bool{false, true} {
		elevated = func() bool { return admin }
		if err := a.SaveSession(""); err != nil || a.LoadSession() != "" {
			t.Errorf("admin %v: the session was not forgotten: %v", admin, err)
		}
	}
}
