package shell

import (
	"os"
	"path/filepath"
	"testing"
)

func TestShellPath(t *testing.T) {
	for _, name := range []string{"powershell", "cmd"} {
		if path, err := Path(name, false); err != nil || path == "" {
			t.Errorf("%s: path %q, error %v", name, path, err)
		}
	}
	if _, err := Path("notepad.exe", false); err == nil {
		t.Error("expected unknown names to be rejected")
	}
}

func TestAdminShellPathIgnoresTheEnvironment(t *testing.T) {
	t.Setenv("ComSpec", `C:\somewhere\else.exe`)
	t.Setenv("PATH", t.TempDir())
	for _, name := range []string{"powershell", "cmd"} {
		path, err := adminPath(name)
		if err != nil || !filepath.IsAbs(path) {
			t.Fatalf("%s: path %q, error %v", name, path, err)
		}
		if _, err := os.Stat(path); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}
