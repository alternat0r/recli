package desktop

import "testing"

// Uses the real registry, under a name of its own that it removes again.
func TestAutoStart(t *testing.T) {
	old := startName
	startName = "Recli-test"
	defer func() { startName = old }()
	defer SetAutoStart(false)

	for _, on := range []bool{true, false, false, true} {
		if err := SetAutoStart(on); err != nil {
			t.Fatal(err)
		}
		if got := AutoStart(); got != on {
			t.Fatalf("set %v, got %v", on, got)
		}
	}
}
