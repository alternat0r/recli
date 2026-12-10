package shell

import (
	"strings"
	"testing"
)

func TestShellArgs(t *testing.T) {
	args, env, err := Args("powershell", "abc-123", []string{`it's "quoted"`})
	if err != nil || !strings.Contains(args[2], "7777;abc-123;") || strings.Contains(args[2], `"`) ||
		strings.Contains(args[2], "quoted") || len(env) != 1 {
		t.Fatalf("%v, %v", args, err)
	}
	if _, _, err := Args("powershell", "'; Remove-Item x; '", nil); err == nil {
		t.Error("a token that could end the script's text was accepted")
	}
}
