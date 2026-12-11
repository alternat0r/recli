package app

import "testing"

func TestLayoutsAreKept(t *testing.T) {
	t.Setenv("AppData", t.TempDir())
	was := elevated
	elevated = func() bool { return false }
	t.Cleanup(func() { elevated = was })

	a := NewApp()
	if got := a.LoadLayouts(); got != "" {
		t.Errorf("there are none yet: %q", got)
	}
	for _, layouts := range []string{`[{"name":"one"}]`, `[]`} {
		if err := a.SaveLayouts(layouts); err != nil {
			t.Fatal(err)
		}
		if got := a.LoadLayouts(); got != layouts {
			t.Errorf("got %q", got)
		}
	}
}
