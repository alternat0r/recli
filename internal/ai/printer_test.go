package ai

import (
	"strings"
	"testing"
)

func print(pieces []string, problem string) string {
	var out strings.Builder
	p := NewPrinter(&out, "1;2;3")
	for _, piece := range pieces {
		p.Piece(piece)
	}
	p.Close(problem)
	_, after, _ := strings.Cut(out.String(), "thinking\x1b[K\x1b[0m\r")
	return strings.NewReplacer("\x1b[2K\x1b[?25h", "", "\x1b[48;2;1;2;3m", "<", "\x1b[K\x1b[0m\r\n", ">\n", "\r\n", "\n", End, "$").Replace(after)
}

func TestAnAnswerIsLaidOutAsItArrives(t *testing.T) {
	got := print([]string{"Run `di", "r`:\n`", "``powershell\n", "dir `x\n```", "\n\nDone."}, "")
	want := "< Run dir:>\n<    dir `x>\n<>\n< Done.>\n\n$"
	if got != want {
		t.Fatalf("%q", got)
	}
}

func TestTheSpinnerTurnsUntilThereIsAnAnswer(t *testing.T) {
	var out strings.Builder
	p := NewPrinter(&out, "1;2;3")
	p.Tick()
	if !strings.Contains(out.String(), "| thinking") || !strings.Contains(out.String(), "/ thinking") {
		t.Fatalf("%q", out.String())
	}
	p.Piece("Yes")
	shown := out.Len()
	p.Tick()
	p.Close("")
	p.Tick()
	if after := out.String()[shown:]; strings.Contains(after, "thinking") || !strings.HasSuffix(after, End) {
		t.Fatalf("%q", after)
	}
}

func TestALongWaitIsCalledSomethingElse(t *testing.T) {
	var out strings.Builder
	p := NewPrinter(&out, "1;2;3")
	said := func() string {
		all := strings.Split(out.String(), "\r")
		return all[len(all)-2]
	}
	for i := 1; i < wordFrames; i++ {
		p.Tick()
	}
	if !strings.Contains(said(), " thinking") {
		t.Fatalf("%q", said())
	}
	p.Tick()
	if !strings.Contains(said(), " pondering") {
		t.Fatalf("%q", said())
	}
	for i := 0; i < wordFrames*len(words); i++ {
		p.Tick()
	}
	if !strings.Contains(said(), words[len(words)-1]) {
		t.Fatalf("%q", said())
	}
}

func TestOneEmptyLineEachSideWhateverTheAISends(t *testing.T) {
	var out strings.Builder
	p := NewPrinter(&out, "1;2;3")
	if !strings.HasPrefix(out.String(), "\x1b[?25l\r\n") {
		t.Fatalf("no line left before: %q", out.String())
	}
	p.Close("")
	if got := print([]string{"\n", "\n  \nYes.\n", "\n\n"}, ""); got != "< Yes.>\n\n$" {
		t.Fatalf("%q", got)
	}
}

func TestTheAICannotWorkTheTerminal(t *testing.T) {
	got := print([]string{"a\x1b]52;c;eA==\x07b\x1b[2Jc\r\x04‮d\u009be"}, "")
	if got != "< a]52;c;eA==b[2Jcde>\n\n$" {
		t.Fatalf("%q", got)
	}
}

func TestProblemsAndStopsAreSaid(t *testing.T) {
	if got := print([]string{"half"}, "cut off"); got != "< half>\n< cut off>\n\n$" {
		t.Fatalf("%q", got)
	}
	if got := print(nil, ""); got != "< (stopped)>\n\n$" {
		t.Fatalf("%q", got)
	}
}
