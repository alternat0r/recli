package ai

import (
	"io"
	"strings"
)

// End marks the end of an answer in the file a shell reads it from. No answer
// can hold it: Printer takes control characters out.
const End = "\x04"

// Printer lays an answer out for a terminal as it arrives: every line on a
// background of its own, and nothing else to tell it from the shell's output.
// What the AI sends cannot move the cursor or do anything but show.
type Printer struct {
	out   io.Writer
	paint string
	held  string // the start of a line, until it is known not to be a fence
	open  bool   // a line is on the screen and not yet finished
	code  bool
	any   bool
}

// NewPrinter shows "…" at once, to be written over. background is "r;g;b".
func NewPrinter(out io.Writer, background string) *Printer {
	p := &Printer{out: out, paint: "\x1b[48;2;" + background + "m"}
	io.WriteString(out, p.paint+" …\x1b[K\x1b[0m\r")
	return p
}

// plain drops what a terminal would act on, and the marks that reorder text.
func plain(text string) string {
	return strings.Map(func(r rune) rune {
		switch {
		case r == '\n':
			return r
		case r == '\t':
			return ' '
		case r < 0x20 || (r >= 0x7f && r <= 0x9f) || (r >= 0x202a && r <= 0x202e) || (r >= 0x2066 && r <= 0x2069):
			return -1
		}
		return r
	}, text)
}

// Piece adds more of the answer.
func (p *Printer) Piece(text string) {
	for _, part := range strings.SplitAfter(plain(text), "\n") {
		if part == "" {
			continue
		}
		whole := strings.HasSuffix(part, "\n")
		p.add(strings.TrimSuffix(part, "\n"), whole)
	}
}

func (p *Printer) add(text string, ends bool) {
	if !p.open {
		p.held += text
		start := strings.TrimLeft(p.held, " ")
		// It may yet be a fence, which is not shown.
		if !ends && (len(start) < 3 && strings.HasPrefix("```", start) || strings.HasPrefix(start, "```")) {
			return
		}
		text, p.held = p.held, ""
		if strings.HasPrefix(strings.TrimLeft(text, " "), "```") {
			p.code = !p.code
			return
		}
		indent := " "
		if p.code {
			indent = "    "
		}
		io.WriteString(p.out, p.paint+indent)
		p.open, p.any = true, true
	}
	if !p.code {
		text = strings.ReplaceAll(text, "`", "")
	}
	io.WriteString(p.out, text)
	if ends {
		p.finishLine()
	}
}

func (p *Printer) finishLine() {
	// Filled to the edge, then back to the shell's own colours.
	io.WriteString(p.out, "\x1b[K\x1b[0m\r\n")
	p.open = false
}

// Close finishes the answer, saying what went wrong if anything did.
func (p *Printer) Close(problem string) {
	if p.held != "" {
		p.add("", true)
	}
	if p.open {
		p.finishLine()
	}
	if problem != "" {
		p.code = false
		p.add(plain(strings.ReplaceAll(problem, "\n", " ")), true)
	}
	if !p.any {
		p.add("(stopped)", true)
	}
	io.WriteString(p.out, End)
}
