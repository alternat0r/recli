package desktop

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestOnlyALocalPictureIsRead(t *testing.T) {
	folder := t.TempDir()
	write := func(name, content string) string {
		path := filepath.Join(folder, name)
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
		return path
	}
	got, err := Picture(write("a.png", "\x89PNG\r\n\x1a\nrest"))
	if err != nil || !strings.HasPrefix(got, "data:image/png;base64,") {
		t.Errorf("got %q, %v", got, err)
	}
	// What it is counts, not what it is called.
	for _, bad := range []string{
		write("secret.png", "password=hunter2"),
		write("page.jpg", "<html></html>"),
		`\\server\share\a.png`, `//server/share/a.png`, `a.png`,
		filepath.Join(folder, "missing.png"),
	} {
		if got, err := Picture(bad); err == nil {
			t.Errorf("%s was accepted: %q", bad, got)
		}
	}
}
