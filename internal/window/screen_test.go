package window

import "testing"

func TestAWindowIsNoBiggerThanTheScreen(t *testing.T) {
	for _, c := range []struct{ width, height, roomW, roomH, wantW, wantH int }{
		{1024, 768, 1920, 1040, 1024, 768},
		{1024, 768, 1024, 728, 1024, 728}, // a 1024 by 768 screen with a taskbar
		{1600, 1000, 1280, 672, 1280, 672},
		{800, 600, 0, 0, 800, 600}, // Windows did not say
	} {
		if w, h := Fit(c.width, c.height, c.roomW, c.roomH); w != c.wantW || h != c.wantH {
			t.Errorf("%+v: got %d by %d", c, w, h)
		}
	}
	// Whatever this computer's screen, it is read or reported as unknown.
	if w, h := ScreenRoom(); w < 0 || h < 0 || (w == 0) != (h == 0) {
		t.Errorf("room %d by %d", w, h)
	}
}
