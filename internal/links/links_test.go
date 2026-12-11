package links

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestPathsAreFoundAsTerminalsWriteThem(t *testing.T) {
	folder := t.TempDir()
	spaced := filepath.Join(folder, "my files")
	if err := os.MkdirAll(filepath.Join(spaced, "src"), 0o755); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(spaced, "src", "main.go")
	if err := os.WriteFile(file, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	slashed := "/mnt/" + strings.ToLower(file[:1]) + filepath.ToSlash(file[2:])
	for _, c := range []struct {
		text, folder, written string
		line, column          int
	}{
		{file + " was changed", "", file, 0, 0},
		{`src\main.go:12:5: undefined`, spaced, `src\main.go:12:5`, 12, 5},
		{`src/main.go(7,3): error`, spaced, `src/main.go(7,3)`, 7, 3},
		{"./src/main.go, then", spaced, "./src/main.go", 0, 0},
		{slashed + ":4", "", slashed + ":4", 4, 0},
		{`my files\src\main.go.`, folder, `my files\src\main.go`, 0, 0},
	} {
		written, found, ok := Find(c.text, c.folder)
		if !ok || written != c.written || !strings.EqualFold(found.Path, file) || found.Line != c.line || found.Column != c.column {
			t.Errorf("%q: got %q %+v", c.text, written, found)
		}
	}
	for _, text := range []string{"nothing.go", `..\nowhere`, `\\server\share\x`, "//server/share", `\Windows`} {
		if written, found, ok := Find(text, ""); ok {
			t.Errorf("%q: got %q %+v", text, written, found)
		}
	}
}

func TestNothingFoundIsRun(t *testing.T) {
	for path, want := range map[string]string{
		`C:\x\tool.exe`:   `explorer.exe /select,"C:\x\tool.exe"`,
		`C:\x\a.lnk`:      `explorer.exe /select,"C:\x\a.lnk"`,
		`C:\x\page.url`:   `explorer.exe /select,"C:\x\page.url"`,
		`C:\x\run.bat`:    `notepad.exe "C:\x\run.bat"`,
		`C:\x\a & b.ps1`:  `notepad.exe "C:\x\a & b.ps1"`,
		`C:\x\README.TXT`: `notepad.exe "C:\x\README.TXT"`,
	} {
		program, line := Command(Target{Path: path}, "", `C:\Windows`, `C:\Windows\System32`)
		if got := filepath.Base(program) + " " + line; got != want {
			t.Errorf("%s: %s", path, got)
		}
	}
	program, line := Command(Target{Path: `C:\x\a.go`, Line: 3}, `C:\Code.exe`, "", "")
	if program != `C:\Code.exe` || line != `--goto "C:\x\a.go:3:1"` {
		t.Errorf("%s %s", program, line)
	}
	if _, line := Command(Target{Path: `C:\x`, Folder: true}, "", "", ""); line != `"C:\x"` {
		t.Errorf("a folder: %s", line)
	}
}
