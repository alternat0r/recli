package banner

import (
	"strings"
	"testing"
)

func TestARandomBannerIsNotTheLastOne(t *testing.T) {
	last := ""
	for range 50 {
		got := strings.Join(Art(true), "\n")
		if got == last {
			t.Fatal("the same lettering twice running")
		}
		last = got
	}
	if got := Art(false); !strings.HasPrefix(Styles[0], got[0]) {
		t.Errorf("the usual lettering is not the first: %q", got[0])
	}
}

func TestTheBannerGivesTheVersion(t *testing.T) {
	if got := strings.Join(Lines("1.2.3", false, false), "\n"); !strings.Contains(got, " Version : 1.2.3\n") {
		t.Errorf("no version in:\n%s", got)
	}
}
