package update

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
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
		Name:   "recli.exe",
		URL:    server.URL + "/download/installer",
		Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(content)),
		Size:   int64(len(content)),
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
		if path, _, err := source.Download(context.Background(), file, nil); err == nil {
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
	path, held, err := source.Download(context.Background(), file, nil)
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

func TestADownloadSaysHowFarItHasGot(t *testing.T) {
	content := bytes.Repeat([]byte("recli"), 100_000)
	source := fakeReleases(t, "v0.21.0", content, nil)
	_, file, err := source.Check(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	var done, total, calls int64
	_, held, err := source.Download(context.Background(), file, func(d, of int64) {
		if d < done {
			t.Errorf("went back from %d to %d", done, d)
		}
		done, total, calls = d, of, calls+1
	})
	if err != nil {
		t.Fatal(err)
	}
	held.Close()
	if size := int64(len(content)); done != size || total != size || calls < 2 {
		t.Errorf("%d of %d after %d reports", done, total, calls)
	}
}

func TestAStoppedDownloadGivesNothing(t *testing.T) {
	source := fakeReleases(t, "v0.21.0", bytes.Repeat([]byte("x"), 1<<20), nil)
	_, file, err := source.Check(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	path, _, err := source.Download(ctx, file, func(int64, int64) { cancel() })
	if err == nil || path != "" {
		t.Errorf("got %q, %v", path, err)
	}
}
