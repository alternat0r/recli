package app

import (
	"path/filepath"
	"testing"
)

func TestAnAdministratorLoadsOnlyFromTheInstalledCopy(t *testing.T) {
	const exe = `C:\Somewhere\recli.exe`
	if got := consoleFolder(exe, true, false); got != "" {
		t.Errorf("not installed, as administrator: %s", got)
	}
	for _, admin := range []bool{false, true} {
		if got := consoleFolder(exe, admin, true); got != `C:\Somewhere` {
			t.Errorf("installed, administrator %v: %s", admin, got)
		}
	}
	t.Setenv("LocalAppData", `C:\Users\x\AppData\Local`)
	if got := consoleFolder(exe, false, false); filepath.Dir(got) != `C:\Users\x\AppData\Local\Recli` {
		t.Errorf("not installed: %s", got)
	}
}
