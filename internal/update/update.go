// Package update finds newer releases of Recli on GitHub and downloads their
// program. It is downloaded only when asked for, checked against the SHA-256
// that GitHub records for it, and held so that it cannot be changed between the
// check and being started.
//
// A release is tagged like v1.2.3 and carries the program.
package update

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"golang.org/x/sys/windows"
)

const downloadLimit = 300 << 20

// Source is where releases are, apart so that tests can stand in for it.
type Source struct {
	client    *http.Client
	latest    string // the address describing the newest release
	downloads string // what the address of every download starts with
	current   string
}

// GitHub is the releases of repository, "owner/name", for a copy of version current.
func GitHub(repository, current string) (Source, error) {
	if repository == "" {
		return Source{}, errors.New("this copy of Recli was built without a place to get updates from")
	}
	return Source{
		client: &http.Client{
			Timeout: 10 * time.Minute,
			CheckRedirect: func(request *http.Request, via []*http.Request) error {
				if request.URL.Scheme != "https" || len(via) > 5 {
					return errors.New("refused to follow GitHub's redirect")
				}
				return nil
			},
		},
		latest:    "https://api.github.com/repos/" + repository + "/releases/latest",
		downloads: "https://github.com/" + repository + "/releases/download/",
		current:   current,
	}, nil
}

// Update is a release newer than this one. Version is empty if there is none.
type Update struct {
	Version string `json:"version"`
	Notes   string `json:"notes"`
}

// Asset is a file of a release.
type Asset struct {
	Name   string `json:"name"`
	URL    string `json:"browser_download_url"`
	Digest string `json:"digest"` // "sha256:..."
	Size   int64  `json:"size"`
}

func (s Source) get(ctx context.Context, address string) (*http.Response, error) {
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

// Check finds the newest release, and its program if it is newer than this.
func (s Source) Check(ctx context.Context) (Update, Asset, error) {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	response, err := s.get(ctx, s.latest)
	if err != nil {
		return Update{}, Asset{}, err
	}
	defer response.Body.Close()
	var release struct {
		Tag    string  `json:"tag_name"`
		Notes  string  `json:"body"`
		Assets []Asset `json:"assets"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&release); err != nil {
		return Update{}, Asset{}, fmt.Errorf("could not read GitHub's answer: %w", err)
	}
	next := strings.TrimPrefix(release.Tag, "v")
	if !newer(next, s.current) {
		return Update{}, Asset{}, nil
	}
	const name = "recli.exe" // the program installs itself
	for _, file := range release.Assets {
		if file.Name != name {
			continue
		}
		if len(file.URL) < len(s.downloads) || !strings.EqualFold(file.URL[:len(s.downloads)], s.downloads) {
			return Update{}, Asset{}, errors.New("the download is not where it should be")
		}
		notes := []rune(strings.TrimSpace(release.Notes))
		if len(notes) > 500 {
			notes = append(notes[:500], '…')
		}
		return Update{Version: next, Notes: string(notes)}, file, nil
	}
	return Update{}, Asset{}, fmt.Errorf("release %s has no file named %s", release.Tag, name)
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

// counted tells how far a download has got, each time more of it arrives.
type counted struct {
	from        io.Reader
	done, total int64
	report      func(done, total int64)
}

func (c *counted) Read(b []byte) (int, error) {
	n, err := c.from.Read(b)
	if n > 0 {
		c.done += int64(n)
		c.report(c.done, c.total)
	}
	return n, err
}

// Download saves the program in a folder of its own and returns its path and
// a hold on it, which keeps others from changing it until it is closed.
func (s Source) Download(ctx context.Context, file Asset, progress func(done, total int64)) (string, io.Closer, error) {
	want, found := strings.CutPrefix(file.Digest, "sha256:")
	if !found || len(want) != 2*sha256.Size {
		return "", nil, errors.New("GitHub gave no fingerprint to check the download against")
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
	path := filepath.Join(folder, "recli.exe")
	target, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o700)
	if err != nil {
		return "", nil, err
	}
	body := io.Reader(io.LimitReader(response.Body, downloadLimit))
	if progress != nil {
		total := file.Size // 0 or less if neither knows
		if total <= 0 {
			total = response.ContentLength
		}
		body = &counted{from: body, total: total, report: progress}
	}
	_, err = io.Copy(target, body)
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

// RemoveOld clears away what earlier updates downloaded.
func RemoveOld() {
	old, _ := filepath.Glob(filepath.Join(os.TempDir(), "recli-update-*"))
	for _, folder := range old {
		os.RemoveAll(folder) // fails harmlessly for one still running
	}
}

// Launch starts it as administrator with these arguments, so Windows asks for
// permission. It is a variable so that tests do not run anything.
var Launch = func(path, arguments string) error {
	file, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	verb, _ := windows.UTF16PtrFromString("runas")
	args, err := windows.UTF16PtrFromString(arguments)
	if err != nil {
		return err
	}
	return windows.ShellExecute(0, verb, file, args, nil, windows.SW_SHOWNORMAL)
}
