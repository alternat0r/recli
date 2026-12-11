package setup

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"golang.org/x/sys/windows/registry"

	"recli/internal/conpty"
)

func write(t *testing.T, path, text string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(text), 0o755); err != nil {
		t.Fatal(err)
	}
}

func read(path string) string {
	data, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	return string(data)
}

func TestInstallingReplacesAndRemovingLeavesOtherFiles(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "Recli")
	source := filepath.Join(t.TempDir(), "download.exe")
	target := filepath.Join(dir, "recli.exe")
	write(t, source, "first")
	if err := writeFiles(dir, source, []byte("licence")); err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(dir, "uninstall.exe"), "from the old installer")
	write(t, source, "second")
	if err := writeFiles(dir, source, []byte("licence")); err != nil {
		t.Fatal(err)
	}
	if read(target) != "second" || read(filepath.Join(dir, "uninstall.exe")) != "" || read(target+".old") != "" {
		t.Errorf("after updating: %q", read(target))
	}
	if err := writeFiles(dir, target, []byte("licence")); err != nil || read(target) != "second" {
		t.Errorf("installing onto itself: %q, %v", read(target), err)
	}

	write(t, filepath.Join(dir, "mine.txt"), "keep")
	if removeFiles(dir, source) {
		t.Error("the program was not the one running")
	}
	if read(target) != "" || read(filepath.Join(dir, "mine.txt")) != "keep" {
		t.Error("only Recli's own files go")
	}
}

func TestAFailedCopyPutsTheOldOneBack(t *testing.T) {
	target := filepath.Join(t.TempDir(), "recli.exe")
	write(t, target, "works")
	if err := Replace(target, t.TempDir()); err == nil { // a folder cannot be copied
		t.Fatal("no error")
	}
	if read(target) != "works" {
		t.Errorf("got %q", read(target))
	}
}

func TestTheEntryForRemovingIt(t *testing.T) {
	const key = `Software\ReclingTest-uninstall`
	t.Cleanup(func() { registry.DeleteKey(registry.CURRENT_USER, key) })
	if err := register(registry.CURRENT_USER, key, `C:\Program Files\Recli`, "1.2.3", 4096); err != nil {
		t.Fatal(err)
	}
	entry, err := registry.OpenKey(registry.CURRENT_USER, key, registry.QUERY_VALUE)
	if err != nil {
		t.Fatal(err)
	}
	defer entry.Close()
	got, _, _ := entry.GetStringValue("UninstallString")
	if got != `"C:\Program Files\Recli\recli.exe" --uninstall` {
		t.Errorf("got %s", got)
	}
}

func TestAShortcutIsMade(t *testing.T) {
	path := filepath.Join(t.TempDir(), "Recli.lnk")
	if err := shortcut(path, `C:\Windows\notepad.exe`); err != nil {
		t.Fatal(err)
	}
	if info, err := os.Stat(path); err != nil || info.Size() == 0 {
		t.Error("no shortcut")
	}
}

func TestAProgramCanDeleteItsFolderAfterwards(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "has space & sign")
	if err := os.Mkdir(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(dir, "recli.exe"), "x")
	if err := deleteAfterExit(dir); err != nil {
		t.Fatal(err)
	}
	if err := exec.Command("ping", "-n", "7", "127.0.0.1").Run(); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Error("the folder is still there")
	}
}

func TestAProgramKnowsWhetherItIsRunning(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	if Running(exe) { // this process does not count
		t.Error("only this one is running")
	}
}

func TestRemovingACleanInstallLeavesNoFolder(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "Recli")
	source := filepath.Join(t.TempDir(), "download.exe")
	write(t, source, "program")
	if err := writeFiles(dir, source, []byte("licence")); err != nil {
		t.Fatal(err)
	}
	if !conpty.Present(dir) {
		t.Error("the console component was not copied")
	}
	removeFiles(dir, source)
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Error("the folder is still there")
	}
}
