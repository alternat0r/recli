package banner

import (
	"os"
	"strings"
	"time"
	"unicode"
)

// How much of a banner of one's own is printed. Command Prompt prints it with a
// single command line, which can only be so long.
const (
	maxLines  = 40
	maxColumn = 160
	maxLength = 2000
)

// custom is the user's own banner with its {words} filled in, or nil if there is
// nothing to print. Control characters are dropped, so that it is only text.
func custom(text, version, shell, name string) (lines []string) {
	if strings.TrimSpace(text) == "" {
		return nil
	}
	text = strings.NewReplacer("\r\n", "\n", "\t", "    ").Replace(strings.TrimRight(text, " \t\r\n"))
	now := time.Now()
	words := []string{
		"{version}", version,
		"{date}", now.Format("2006-01-02"),
		"{time}", now.Format("15:04:05"),
		"{user}", name,
		"{shell}", shell,
	}
	// These two are only looked up if asked for.
	if strings.Contains(text, "{computer}") {
		computer, err := os.Hostname()
		if err != nil {
			computer = "unknown"
		}
		words = append(words, "{computer}", computer)
	}
	if strings.Contains(text, "{ip}") {
		words = append(words, "{ip}", localAddress())
	}
	fill := strings.NewReplacer(words...)
	left := maxLength
	for _, line := range strings.Split(text, "\n") {
		kept := []rune(strings.Map(func(r rune) rune {
			if unicode.IsControl(r) {
				return -1
			}
			return r
		}, fill.Replace(line)))
		kept = kept[:min(len(kept), maxColumn, left)]
		left -= len(kept)
		lines = append(lines, string(kept))
		if len(lines) == maxLines {
			break
		}
	}
	return lines
}
