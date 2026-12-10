package desktop

import (
	"testing"

	"golang.org/x/sys/windows/registry"
)

func TestASessionIsKeptAndForgotten(t *testing.T) {
	// Under the current user, so that the test needs no rights and leaves the
	// real one alone.
	store := SessionStore{Root: registry.CURRENT_USER, Path: `Software\Recli-test-sessions`}
	t.Cleanup(func() { registry.DeleteKey(store.Root, store.Path) })

	if got := store.Load(); got != "" {
		t.Fatalf("there was already %q", got)
	}
	if err := store.Save(`{"x":1}`); err != nil {
		t.Fatal(err)
	}
	if got := store.Load(); got != `{"x":1}` {
		t.Errorf("got %q", got)
	}
	for range 2 { // forgetting twice is not an error
		if err := store.Save(""); err != nil || store.Load() != "" {
			t.Errorf("not forgotten: %q, %v", store.Load(), err)
		}
	}
}
