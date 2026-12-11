package conpty

import (
	"os"
	"path/filepath"
	"testing"

	"golang.org/x/sys/windows"
)

func TestOnlyWhatWasBuiltInIsLoaded(t *testing.T) {
	dir := t.TempDir()
	if Present(dir) {
		t.Fatal("an empty folder")
	}
	if err := os.WriteFile(filepath.Join(dir, libraryName), []byte("something else"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, hostName), host, 0o755); err != nil {
		t.Fatal(err)
	}
	if _, err := Open(dir); err == nil {
		t.Fatal("a changed file was loaded")
	}
}

// The folder stays behind: what is loaded cannot be deleted until the test ends.
func TestItMakesResizesAndClosesAConsole(t *testing.T) {
	// What an earlier run loaded can be deleted now that it has ended.
	left, _ := filepath.Glob(filepath.Join(os.TempDir(), "recli-conpty-test-*"))
	for _, path := range left {
		os.RemoveAll(path)
	}
	dir, err := os.MkdirTemp("", "recli-conpty-test-")
	if err != nil {
		t.Fatal(err)
	}
	if err := Write(dir); err != nil || !Present(dir) {
		t.Fatalf("write: %v", err)
	}
	api, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	var inRead, inWrite, outRead, outWrite, console windows.Handle
	windows.CreatePipe(&inRead, &inWrite, nil, 0)
	windows.CreatePipe(&outRead, &outWrite, nil, 0)
	defer windows.CloseHandle(inWrite)
	defer windows.CloseHandle(outRead)
	if err := api.Create(windows.Coord{X: 80, Y: 24}, inRead, outWrite, &console); err != nil {
		t.Fatal(err)
	}
	windows.CloseHandle(inRead)
	windows.CloseHandle(outWrite)
	if err := api.Resize(console, windows.Coord{X: 100, Y: 30}); err != nil {
		t.Error(err)
	}
	go func() { // it flushes as it closes
		b := make([]byte, 4096)
		var n uint32
		for windows.ReadFile(outRead, b, &n, nil) == nil {
		}
	}()
	api.Close(console)
}
