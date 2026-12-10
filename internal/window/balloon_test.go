//go:build amd64

package window

import "testing"

func TestBalloonColoursFollowTheChosenColour(t *testing.T) {
	// Windows writes colours blue first.
	for colour, want := range map[string]uint32{
		"green":   0x66ff33,
		"amber":   0x00b0ff,
		"#abf7ab": 0xabf7ab,
		"#FF8000": 0x0080ff,
		"#000010": 0x66ff33, // too dark to read
		"#zzzzzz": 0x66ff33,
	} {
		tone, back := balloonColours(colour)
		if tone != want {
			t.Errorf("%s: got %06x, want %06x", colour, tone, want)
		}
		if back&0xff > 20 || back>>8&0xff > 20 || back>>16 > 20 {
			t.Errorf("%s: background %06x is not dark", colour, back)
		}
	}
}
