package main

// Updates come from the GitHub releases of one repository, which is compiled in:
// a setting could be changed by anything that can write the settings file, and
// would then choose what gets run, perhaps as administrator.
//
// A release is tagged like v1.2.3 and carries the installer. It is downloaded
// only when asked for, checked against the SHA-256 that GitHub records for it,
// and held so that it cannot be changed between the check and being started.

import (
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"time"

	wails "github.com/wailsapp/wails/v2/pkg/runtime"
	"golang.org/x/sys/windows"
)

// updateRepository is "owner/name" on GitHub, and must be public for Recli to
// read it. If empty, Recli does not look for updates. A build can change it:
//
//	wails build -ldflags "-X main.updateRepository=owner/name"
var updateRepository = "alternat0r/recli"

//go:embed wails.json
var projectFile []byte

// version is the one the installer is built with.
func version() string {
	var project struct {
		Info struct {
			ProductVersion string `json:"productVersion"`
		} `json:"info"`
	}
	json.Unmarshal(projectFile, &project)
	return project.Info.ProductVersion
}

const installerLimit = 300 << 20

// updateSource is where releases are, apart so that tests can stand in for it.
type updateSource struct {
	client    *http.Client
	latest    string // the address describing the newest release
	downloads string // what the address of every installer starts with
	current   string
}

func githubSource() (updateSource, error) {
	if updateRepository == "" {
		return updateSource{}, errors.New("this copy of Recli was built without a place to get updates from")
	}
	return updateSource{
		client: &http.Client{
			Timeout: 10 * time.Minute,
			CheckRedirect: func(request *http.Request, via []*http.Request) error {
				if request.URL.Scheme != "https" || len(via) > 5 {
					return errors.New("refused to follow GitHub's redirect")
				}
				return nil
			},
		},
		latest:    "https://api.github.com/repos/" + updateRepository + "/releases/latest",
		downloads: "https://github.com/" + updateRepository + "/releases/download/",
		current:   version(),
	}, nil
}

// Update is a release newer than this one. Version is empty if there is none.
type Update struct {
	Version string `json:"version"`
	Notes   string `json:"notes"`
}

type asset struct {
	Name   string `json:"name"`
	URL    string `json:"browser_download_url"`
	Digest string `json:"digest"` // "sha256:..."
	Size   int64  `json:"size"`
}

func (s updateSource) get(ctx context.Context, address string) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("User-Agent", "Recli") // GitHub insists on one
	response, err := s.client.Do(request)
	if err != nil {
		return nil, fmt.Errorf("could not reach GitHub: %w", err)
	}
	if response.StatusCode != http.StatusOK {
		response.Body.Close()
		// Which is also the answer about a repository that is private.
		if response.StatusCode == http.StatusNotFound {
			return nil, errors.New("no published release was found")
		}
		return nil, fmt.Errorf("GitHub answered %s", response.Status)
	}
	return response, nil
}

// check finds the newest release, and its installer if it is newer than this.
func (s updateSource) check(ctx context.Context) (Update, asset, error) {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	response, err := s.get(ctx, s.latest)
	if err != nil {
		return Update{}, asset{}, err
	}
	defer response.Body.Close()
	var release struct {
		Tag    string  `json:"tag_name"`
		Notes  string  `json:"body"`
		Assets []asset `json:"assets"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&release); err != nil {
		return Update{}, asset{}, fmt.Errorf("could not read GitHub's answer: %w", err)
	}
	next := strings.TrimPrefix(release.Tag, "v")
	if !newer(next, s.current) {
		return Update{}, asset{}, nil
	}
	name := "recli-" + runtime.GOARCH + "-installer.exe"
	for _, file := range release.Assets {
		if file.Name != name {
			continue
		}
		if len(file.URL) < len(s.downloads) || !strings.EqualFold(file.URL[:len(s.downloads)], s.downloads) {
			return Update{}, asset{}, errors.New("the installer is not where it should be")
		}
		notes := []rune(strings.TrimSpace(release.Notes))
		if len(notes) > 500 {
			notes = append(notes[:500], '…')
		}
		return Update{Version: next, Notes: string(notes)}, file, nil
	}
	return Update{}, asset{}, fmt.Errorf("release %s has no file named %s", release.Tag, name)
}

// newer is true if a is a later version than b. Versions are numbers and dots;
// anything else is never newer.
func newer(a, b string) bool {
	numbers := func(version string) []int {
		var parts []int
		for _, part := range strings.Split(version, ".") {
			n, err := strconv.Atoi(part)
			if err != nil {
				return nil
			}
			parts = append(parts, n)
		}
		return parts
	}
	x, y := numbers(a), numbers(b)
	if x == nil || y == nil {
		return false
	}
	for len(x) < len(y) {
		x = append(x, 0)
	}
	for len(y) < len(x) {
		y = append(y, 0)
	}
	return slices.Compare(x, y) > 0
}

// download saves the installer in a folder of its own and returns its path and
// a hold on it, which keeps others from changing it until it is closed.
func (s updateSource) download(ctx context.Context, file asset) (string, io.Closer, error) {
	want, found := strings.CutPrefix(file.Digest, "sha256:")
	if !found || len(want) != 2*sha256.Size {
		return "", nil, errors.New("GitHub gave no fingerprint to check the installer against")
	}
	response, err := s.get(ctx, file.URL)
	if err != nil {
		return "", nil, err
	}
	defer response.Body.Close()

	folder, err := os.MkdirTemp("", "recli-update-")
	if err != nil {
		return "", nil, err
	}
	path := filepath.Join(folder, "recli-installer.exe")
	target, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o700)
	if err != nil {
		return "", nil, err
	}
	_, err = io.Copy(target, io.LimitReader(response.Body, installerLimit))
	if closed := target.Close(); err == nil {
		err = closed
	}
	if err != nil {
		os.RemoveAll(folder)
		return "", nil, fmt.Errorf("the download failed: %w", err)
	}

	// Checked through a handle that shares only reading, so what was checked is
	// what is started.
	name, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return "", nil, err
	}
	handle, err := windows.CreateFile(name, windows.GENERIC_READ, windows.FILE_SHARE_READ, nil,
		windows.OPEN_EXISTING, windows.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		return "", nil, err
	}
	held := os.NewFile(uintptr(handle), path)
	sum := sha256.New()
	if _, err := io.Copy(sum, held); err != nil {
		held.Close()
		return "", nil, err
	}
	if !strings.EqualFold(hex.EncodeToString(sum.Sum(nil)), want) {
		held.Close()
		os.RemoveAll(folder)
		return "", nil, errors.New("the download does not match its fingerprint, so it was thrown away")
	}
	return path, held, nil
}

// removeOldDownloads clears away installers from earlier updates.
func removeOldDownloads() {
	old, _ := filepath.Glob(filepath.Join(os.TempDir(), "recli-update-*"))
	for _, folder := range old {
		os.RemoveAll(folder) // fails harmlessly for one still running
	}
}

// launchInstaller starts it as double-clicking would, so Windows asks for
// permission. It is a variable so that tests do not run anything.
var launchInstaller = func(path string) error {
	file, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	verb, _ := windows.UTF16PtrFromString("open")
	return windows.ShellExecute(0, verb, file, nil, nil, windows.SW_SHOWNORMAL)
}

// Version is this copy's.
func (a *App) Version() string { return version() }

// UpdatesAvailable is false in a copy built without a place to get them from.
func (a *App) UpdatesAvailable() bool { return updateRepository != "" }

// CheckForUpdate looks for a release newer than this one.
func (a *App) CheckForUpdate() (Update, error) {
	source, err := githubSource()
	if err != nil {
		return Update{}, err
	}
	found, _, err := source.check(a.ctx)
	return found, err
}

// InstallUpdate downloads the newest release, starts its installer and closes
// Recli. As with closing, it returns false if a close password is set and this
// is not it.
func (a *App) InstallUpdate(password string) (bool, error) {
	if stored := storedPassword(); stored != "" && !passwordMatches(stored, password) {
		return false, nil
	}
	source, err := githubSource()
	if err != nil {
		return true, err
	}
	found, file, err := source.check(a.ctx)
	if err != nil {
		return true, err
	}
	if found.Version == "" {
		return true, errors.New("there is no newer version any more")
	}
	path, held, err := source.download(a.ctx, file)
	if err != nil {
		return true, err
	}
	defer held.Close()
	if err := launchInstaller(path); err != nil {
		return true, fmt.Errorf("the installer was not started: %w", err)
	}
	a.quitting.Store(true)
	wails.Quit(a.ctx)
	return true, nil
}
