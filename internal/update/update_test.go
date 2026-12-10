package update

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"testing"
)

func TestNewerComparesNumbersNotText(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want bool
	}{
		{"0.20.0", "0.19.0", true},
		{"0.100.0", "0.99.9", true},
		{"1.0", "0.9.9", true},
		{"0.19.0", "0.19.0", false},
		{"0.19", "0.19.0", false},
		{"0.9.0", "0.19.0", false},
		{"2.0.0-beta", "1.0.0", false},
		{"", "1.0.0", false},
	} {
		if got := newer(c.a, c.b); got != c.want {
			t.Errorf("newer(%q, %q) = %v", c.a, c.b, got)
		}
	}
}

// fakeReleases stands in for GitHub with one release holding one file.
func fakeReleases(t *testing.T, tag string, content []byte, change func(*Asset)) Source {
	t.Helper()
	mux := http.NewServeMux()
	server := httptest.NewTLSServer(mux)
	t.Cleanup(server.Close)
	file := Asset{
		Name:   "recli-" + runtime.GOARCH + "-installer.exe",
		URL:    server.URL + "/download/installer",
		Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(content)),
	}
	if change != nil {
		change(&file)
	}
	mux.HandleFunc("/latest", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]any{"tag_name": tag, "body": "What is new", "assets": []Asset{file}})
	})
	mux.HandleFunc("/download/installer", func(w http.ResponseWriter, r *http.Request) { w.Write(content) })
	return Source{client: server.Client(), latest: server.URL + "/latest", downloads: server.URL + "/download/", current: "0.20.0"}
}

func TestOnlyANewerReleaseIsOffered(t *testing.T) {
	for tag, want := range map[string]string{"v0.21.0": "0.21.0", "v0.20.0": "", "v0.2.0": ""} {
		found, _, err := fakeReleases(t, tag, nil, nil).Check(context.Background())
		if err != nil || found.Version != want {
			t.Errorf("%s: got %q, %v", tag, found.Version, err)
		}
	}
}

func TestAnInstallerFromElsewhereIsRefused(t *testing.T) {
	source := fakeReleases(t, "v9.0.0", nil, func(a *Asset) { a.URL = "https://example.com/recli.exe" })
	if _, _, err := source.Check(context.Background()); err == nil {
		t.Error("accepted")
	}
}

func TestTheDownloadMustMatchItsFingerprint(t *testing.T) {
	t.Setenv("TMP", t.TempDir())
	for name, change := range map[string]func(*Asset){
		"wrong":   func(a *Asset) { a.Digest = "sha256:" + strings.Repeat("0", 64) },
		"missing": func(a *Asset) { a.Digest = "" },
	} {
		source := fakeReleases(t, "v9.0.0", []byte("installer"), change)
		_, file, err := source.Check(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		if path, _, err := source.Download(context.Background(), file); err == nil {
			t.Errorf("%s fingerprint: accepted %s", name, path)
		}
	}
	if left, _ := os.ReadDir(os.TempDir()); len(left) != 0 {
		t.Errorf("a refused download was left behind: %v", left)
	}
}

func TestTheCheckedFileCanBeRunButNotChanged(t *testing.T) {
	// A real program, to be sure that holding it does not stop it starting.
	program, err := os.ReadFile(os.Getenv("SystemRoot") + `\System32\whoami.exe`)
	if err != nil {
		t.Skip(err)
	}
	t.Setenv("TMP", t.TempDir())
	source := fakeReleases(t, "v9.0.0", program, nil)
	_, file, err := source.Check(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	path, held, err := source.Download(context.Background(), file)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("something else"), 0o700); err == nil {
		t.Error("the file could be overwritten while held")
	}
	if err := os.Remove(path); err == nil {
		t.Error("the file could be removed while held")
	}
	if err := exec.Command(path).Run(); err != nil {
		t.Errorf("the held program did not run: %v", err)
	}
	held.Close()
}

func TestWithoutARepositoryNothingIsAsked(t *testing.T) {
	if _, err := GitHub("", "1.0.0"); err == nil {
		t.Error("no error")
	}
}
