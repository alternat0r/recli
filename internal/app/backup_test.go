package app

import (
	"strings"
	"testing"

	"recli/internal/settings"
)

func TestABackupComesBackAsItWas(t *testing.T) {
	kept := settings.Default()
	kept.FontSize, kept.BannerText = 21, "hello {user}"
	data, err := makeBackup(kept, `[{"name":"work","layout":{"pane":{"folder":"C:\\work"}}}]`)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), "closePassword") {
		t.Error("the password went with it")
	}
	read, err := readBackup(data)
	if err != nil {
		t.Fatal(err)
	}
	if read.Settings.FontSize != 21 || read.Settings.BannerText != "hello {user}" || !strings.Contains(read.Layouts, `C:\\work`) || read.Problem != "" {
		t.Errorf("got %+v", read)
	}
}

func TestABackupFromElsewhereCannotReachOtherComputers(t *testing.T) {
	read, err := readBackup([]byte(`{"recli":1,
		"settings":{"startFolder":"\\\\evil\\share","wallpaperFile":"//evil/x.jpg","fontSize":999},
		"layouts":[{"layout":{"first":{"pane":{"folder":"\\\\evil\\a"}},"second":{"pane":{"Folder":"\\\\wsl.localhost\\U\\home"}}}}]}`))
	if err != nil {
		t.Fatal(err)
	}
	if read.Settings.StartFolder != "" || read.Settings.WallpaperFile != "" || strings.Contains(read.Layouts, "evil") ||
		!strings.Contains(read.Layouts, "wsl.localhost") || read.Settings.FontSize != settings.Default().FontSize || read.Problem == "" {
		t.Errorf("got %+v", read)
	}
	for _, bad := range []string{"", "[]", `{"recli":2,"settings":{}}`, `{"shell":"cmd"}`} {
		if _, err := readBackup([]byte(bad)); err == nil {
			t.Errorf("%q was accepted", bad)
		}
	}
}
