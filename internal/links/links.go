// Package links finds the files and folders named in a terminal and opens them.
// What a terminal shows can come from anywhere, so nothing found is ever run.
package links

import (
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// Target is a file or folder that was found.
type Target struct {
	Path   string
	Folder bool
	Line   int // where in the file, or 0
	Column int
}

var (
	// "file.go:12:5" and, as some compilers put it, "file.cs(12,5)".
	position = regexp.MustCompile(`^(.*?)(?::(\d{1,7})(?::(\d{1,7}))?|\((\d{1,7})(?:,\s?(\d{1,7}))?\))$`)
	mounted  = regexp.MustCompile(`^/(?:mnt/)?([a-zA-Z])(/.*)?$`)
	wslShare = regexp.MustCompile(`(?i)^\\\\(?:wsl\.localhost|wsl\$)\\[^\\]+`)
)

// Remote says whether path is on another computer, which looking at it would
// sign in to. Linux's own files, shared by WSL, are not.
func Remote(path string) bool {
	path = strings.ReplaceAll(path, "/", `\`)
	return strings.HasPrefix(path, `\\`) && !wslShare.MatchString(path)
}

// local turns a path as a shell wrote it into one Windows can look at, from the
// folder the shell is in. "" if there is none.
func local(path, folder string) string {
	linux := wslShare.FindString(folder)
	switch {
	case linux != "" && strings.HasPrefix(path, "/") && !mounted.MatchString(path):
		path = linux + path
	case mounted.MatchString(path):
		part := mounted.FindStringSubmatch(path)
		path = strings.ToUpper(part[1]) + `:\` + strings.TrimPrefix(part[2], "/")
	case filepath.IsAbs(path):
	case folder == "" || path == "" || strings.HasPrefix(path, "/") || strings.HasPrefix(path, `\`):
		return ""
	default:
		path = filepath.Join(folder, path)
	}
	path = filepath.Clean(path)
	// A colon past the drive names a hidden stream or a device.
	if Remote(path) || len(path) > 2 && strings.Contains(path[2:], ":") || !filepath.IsAbs(path) {
		return ""
	}
	return path
}

// look gives what text names, if it is there.
func look(text, folder string) (Target, bool) {
	var found Target
	if part := position.FindStringSubmatch(text); part != nil {
		text = part[1]
		found.Line, _ = strconv.Atoi(part[2] + part[4])
		found.Column, _ = strconv.Atoi(part[3] + part[5])
	}
	found.Path = local(text, folder)
	if found.Path == "" {
		return Target{}, false
	}
	info, err := os.Stat(found.Path)
	if err != nil {
		return Target{}, false
	}
	found.Folder = info.IsDir()
	return found, true
}

const trailing = " .,;:\"'`)]}>"

// Find gives the longest beginning of text that names something, as written, and
// what it is. A path may hold spaces, so text is the rest of a line and shorter
// pieces are tried, ending at each space or mark.
func Find(text, folder string) (string, Target, bool) {
	if len(text) > 400 {
		text = text[:400]
	}
	tried := 0
	for end := len(text); end > 0 && tried < 24; end-- {
		if end < len(text) && !strings.ContainsRune(trailing, rune(text[end])) {
			continue
		}
		written := text[:end]
		// A closing bracket may be the end of "(12,5)" and so part of it.
		for _, candidate := range []string{strings.TrimRight(written, trailing), written} {
			if candidate == "" {
				continue
			}
			tried++
			if found, ok := look(candidate, folder); ok {
				return candidate, found, true
			}
		}
	}
	return "", Target{}, false
}

// Files that are read as text. Opening one in an editor does not run it.
var textFiles = map[string]bool{}

func init() {
	for _, extension := range strings.Fields("txt log md json jsonl yaml yml toml ini cfg conf csv tsv xml html htm " +
		"css scss js mjs cjs ts tsx jsx vue go mod sum py rb rs c h cpp hpp cc cs java kt swift php lua " +
		"sh bash ps1 psm1 psd1 bat cmd sql diff patch gitignore gitattributes env properties gradle tf proto") {
		textFiles["."+extension] = true
	}
}

// Command is how to show a target: the program and the rest of its command line.
// editor is Visual Studio Code, or "" for Notepad.
func Command(target Target, editor, windows, system string) (program, line string) {
	quoted := `"` + target.Path + `"` // a Windows path cannot hold a quote
	explorer := filepath.Join(windows, "explorer.exe")
	switch {
	case target.Folder:
		return explorer, quoted
	case !textFiles[strings.ToLower(filepath.Ext(target.Path))]:
		return explorer, "/select," + quoted // shown where it is, not opened
	case editor != "":
		if target.Line > 0 {
			quoted = `"` + target.Path + ":" + strconv.Itoa(target.Line) + ":" + strconv.Itoa(max(target.Column, 1)) + `"`
		}
		return editor, "--goto " + quoted
	}
	return filepath.Join(system, "notepad.exe"), quoted
}
