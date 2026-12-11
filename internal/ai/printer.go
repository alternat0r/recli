package ai

import (
	"io"
	"strings"
	"sync"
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
	any   bool // something of the answer is on the screen
	blank int  // empty lines held back until something follows them

	mu     sync.Mutex // Tick comes from a clock, the rest from the server
	frame  int
	closed bool
}

const spinner = `|/-\`

// What the wait is called, moving on every wordFrames turns of the spinner,
// about five seconds. The last one stays.
var words = []string{"thinking", "pondering", "digging deeper", "connecting the dots",
	"still working", "taking a while (Esc stops it)"}

const wordFrames = 42

// NewPrinter leaves a line and shows a spinner at once, to be written over.
// background is "r;g;b". However many empty lines the AI begins and ends with,
// there is one before its answer and one after.
func NewPrinter(out io.Writer, background string) *Printer {
	p := &Printer{out: out, paint: "\x1b[48;2;" + background + "m"}
	io.WriteString(out, "\x1b[?25l\r\n") // a cursor on the spinner would only flicker
	p.spin()
	return p
}

func (p *Printer) spin() {
	io.WriteString(p.out, p.paint+" "+spinner[p.frame%len(spinner):][:1]+" "+words[min(p.frame/wordFrames, len(words)-1)]+"\x1b[K\x1b[0m\r")
	p.frame++
}

// Tick turns the spinner, until there is something of the answer to show.
func (p *Printer) Tick() {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !p.any && !p.closed {
		p.spin()
	}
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

// Line is text made fit to show on a line of a terminal.
func Line(text string) string { return strings.ReplaceAll(plain(text), "\n", " ") }

// Piece adds more of the answer.
func (p *Printer) Piece(text string) {
	p.mu.Lock()
	defer p.mu.Unlock()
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
		if strings.TrimSpace(text) == "" {
			if p.any {
				p.blank++
			}
			return
		}
		indent := " "
		if p.code {
			indent = "    "
		}
		if !p.any {
			io.WriteString(p.out, "\x1b[2K\x1b[?25h") // the spinner goes
		}
		for ; p.blank > 0; p.blank-- {
			io.WriteString(p.out, p.paint)
			p.finishLine()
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
	p.mu.Lock()
	defer p.mu.Unlock()
	p.closed = true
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
	io.WriteString(p.out, "\r\n"+End)
}
