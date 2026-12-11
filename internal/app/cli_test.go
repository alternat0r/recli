package app

import "testing"

func TestWhatTheCommandLineAsksFor(t *testing.T) {
	for _, c := range []struct {
		exe  string
		args []string
		want commandLine
	}{
		{`C:\x\recli.exe`, nil, commandLine{}},
		{`C:\x\recli.exe`, []string{`C:\work`}, commandLine{}},
		{`C:\x\recli.exe`, []string{"--shell=cmd"}, commandLine{}},
		{`C:\x\recli.exe`, []string{"--install", "--quiet"}, commandLine{action: "install", quiet: true}},
		{`C:\x\recli.exe`, []string{"--uninstall"}, commandLine{action: "uninstall"}},
		{`C:\x\recli.exe`, []string{"--install", "--update", "--waiting=42"}, commandLine{action: "install", update: true, waiting: 42}},
		// What 0.34.0 and earlier do with what they download.
		{`C:\Temp\recli-update-1\recli-installer.exe`, nil, commandLine{action: "install"}},
		{`C:\Downloads\recli-amd64-installer (1).exe`, nil, commandLine{action: "install"}},
		{`C:\Downloads\recli-amd64-installer.exe`, []string{"--version"}, commandLine{action: "version"}},
	} {
		if got := parseCommand(c.exe, c.args); got != c.want {
			t.Errorf("%s %q: got %+v", c.exe, c.args, got)
		}
	}
}
