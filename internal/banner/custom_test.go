package banner

import (
	"slices"
	"strings"
	"testing"
)

func TestABannerOfOnesOwn(t *testing.T) {
	got := custom("Hello {user}\r\n\tv{version} in {shell} \x1b[31m {nothing}\n\n", "1.2.3", "cmd", "sam")
	want := []string{"Hello sam", "    v1.2.3 in cmd [31m {nothing}"}
	if !slices.Equal(got, want) {
		t.Errorf("got %q", got)
	}
	if custom(" \n ", "1", "cmd", "sam") != nil {
		t.Error("blank text is not a banner")
	}
}

func TestALongBannerIsCut(t *testing.T) {
	lines := custom(strings.Repeat(strings.Repeat("x", 500)+"\n", 100), "1", "cmd", "sam")
	total := 0
	for _, line := range lines {
		total += len(line)
		if len(line) > maxColumn {
			t.Errorf("line of %d", len(line))
		}
	}
	if len(lines) > maxLines || total > maxLength {
		t.Errorf("%d lines, %d characters", len(lines), total)
	}
}

func TestOnesOwnReplacesTheBuiltInBanner(t *testing.T) {
	lines, width := Lines("1", "mine {version}", "cmd", false, false, 80, 24)
	if !slices.Equal(lines, []string{"mine 1", ""}) || width != 6 {
		t.Errorf("got %q, %d", lines, width)
	}
	small, width := Lines("1", "far too wide for this", "cmd", false, false, 10, 24)
	if !slices.Equal(small, []string{" Version : 1", ""}) || width != 0 {
		t.Errorf("got %q, %d", small, width)
	}
}
