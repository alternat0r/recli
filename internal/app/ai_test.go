package app

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTheAIKeyStaysWithItsServer(t *testing.T) {
	path := filepath.Join(t.TempDir(), "settings.json")
	if err := saveKey(path, "https://one.example/v1", "sk-test"); err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(path)
	if strings.Contains(string(data), "sk-test") {
		t.Fatal("the key is readable in the file")
	}
	if got := keyFor(path, "https://ONE.example/other"); got != "sk-test" {
		t.Fatalf("same server: %q", got)
	}
	for _, address := range []string{"https://two.example/v1", "http://one.example/v1", "https://one.example:444/v1", ""} {
		if got := keyFor(path, address); got != "" {
			t.Errorf("%q was given the key", address)
		}
	}
	if err := saveKey(path, "", ""); err != nil || keyFor(path, "https://one.example/v1") != "" {
		t.Fatal("not forgotten", err)
	}
}
