package datadir

import (
	"os"
	"path/filepath"
	"testing"
)

func TestAFolderBesideTheProgramMakesItPortable(t *testing.T) {
	home, program := t.TempDir(), t.TempDir()
	t.Setenv("AppData", home)
	was := executable
	executable = func() (string, error) { return filepath.Join(program, "recli.exe"), nil }
	t.Cleanup(func() { executable = was })

	if dir, err := Dir(); err != nil || dir != filepath.Join(home, "Recli") {
		t.Errorf("got %q, %v", dir, err)
	}
	portable := filepath.Join(program, PortableName)
	if err := os.Mkdir(portable, 0o755); err != nil {
		t.Fatal(err)
	}
	if dir, err := Dir(); err != nil || dir != portable {
		t.Errorf("got %q, %v", dir, err)
	}
}
