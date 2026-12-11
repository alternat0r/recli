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
	lines, _ := Lines("1.2.3", "", "powershell", false, false, 120, 30)
	if got := strings.Join(lines, "\n"); !strings.Contains(got, " Version : 1.2.3\n") {
		t.Errorf("no version in:\n%s", got)
	}
}

func TestASmallPaneHasNoLettering(t *testing.T) {
	for _, size := range [][2]int{{20, 30}, {120, 10}, {0, 0}} {
		got, width := Lines("1.2.3", "", "powershell", false, false, size[0], size[1])
		if strings.Join(got, "|") != " Version : 1.2.3|" || width != 0 {
			t.Errorf("%v: %d, %q", size, width, got)
		}
	}
	got, width := Lines("1.2.3", "", "powershell", false, false, 120, 30)
	if len(got) < 8 || width < 20 || width > 120 {
		t.Errorf("a large pane has no lettering: %d, %q", width, got[0])
	}
}
