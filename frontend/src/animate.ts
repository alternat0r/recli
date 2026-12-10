// Makes command output arrive as if it were being typed, or decrypted. The
// terminal ends up exactly as if the output had been written at once: only the
// pace changes, and in "decode" the not-yet-revealed characters are stand-ins
// that the real ones are then written over.

export type Mode = 'off' | 'typing' | 'decode';

// What the animator needs of a terminal.
export interface Screen {
    write(data: string | Uint8Array, done?: () => void): void;
    cursorX(): number;
    cols(): number;
    // fullScreen is true while a program such as an editor owns the screen.
    fullScreen(): boolean;
}

const TICK = 16; // milliseconds between steps
const PACE = 4; // characters a step, when there is little to show
const CATCH_UP = 50; // a longer queue is shown in about this many steps
const AT_ONCE = 12000; // and one longer than this is not animated at all
const GLYPHS = '0123456789ABCDEF#$%&@*+=<>?/\\|[]{}';

// A piece of output: text to be revealed, or something to pass through whole.
interface Token {
    text: string;
    shown: boolean; // true for printable text
}

// An escape sequence: CSI, OSC (and the like) ending in BEL or ST, or two bytes.
const SEQUENCE = /^\x1b(?:\[[0-?]*[ -/]*[@-~]|[\]P_^X][^\x07\x1b]*(?:\x07|\x1b\\)|(?![\[\]P_^X])[ -/]*[0-~])/;
// The terminal answers the shell's questions as if typed; that is not typing.
export const isReply = (data: string) => /^\x1b(?:\[[?>]?[\d;]*[Rcn]|\[[IO]|\]|P)/.test(data);

// Printable ASCII can be stood in for; other text is revealed but not replaced,
// as a character may be two cells wide.
const PIECE = /^(?:[ -~]+|[^\x00-\x1f\x7f -~]+)/;

// tokenize splits output, and gives back an unfinished escape sequence at the
// end to be put in front of what comes next.
export function tokenize(data: string): {tokens: Token[]; rest: string} {
    const tokens: Token[] = [];
    let at = 0;
    while (at < data.length) {
        const tail = data.slice(at);
        if (tail[0] === '\x1b') {
            const sequence = SEQUENCE.exec(tail)?.[0];
            if (!sequence) {
                // Unfinished, unless it is too long to be a sequence at all.
                if (tail.length < 4096) return {tokens, rest: tail};
                tokens.push({text: tail[0], shown: false});
                at++;
                continue;
            }
            tokens.push({text: sequence, shown: false});
            at += sequence.length;
            continue;
        }
        const piece = PIECE.exec(tail)?.[0];
        tokens.push(piece ? {text: piece, shown: true} : {text: tail[0], shown: false});
        at += (piece ?? tail[0]).length;
    }
    return {tokens, rest: ''};
}

export class Animator {
    private readonly screen: Screen;
    private readonly mode: () => Mode;
    private readonly later: (step: () => void) => void;
    private readonly random: () => number;

    private queue: Token[] = [];
    private rest = ''; // the start of an escape sequence still arriving
    private waiting = 0; // characters queued
    private busy = false; // a step is on its way
    private generation = 0; // changed to make a pending step do nothing
    private typing = false; // the user is part way through a line
    private decoder = new TextDecoder();
    // A run being decoded: what is still hidden of it, on the cursor's row.
    private hidden = '';

    constructor(screen: Screen, mode: () => Mode,
        later: (step: () => void) => void = step => setTimeout(step, TICK),
        random: () => number = Math.random) {
        this.screen = screen;
        this.mode = mode;
        this.later = later;
        this.random = random;
    }

    // push takes output from the shell.
    push(data: Uint8Array) {
        const text = this.decoder.decode(data, {stream: true});
        if (this.mode() === 'off' || this.typing || this.screen.fullScreen()) {
            this.flush();
            this.screen.write(this.rest + text);
            this.rest = '';
            return;
        }
        const {tokens, rest} = tokenize(this.rest + text);
        this.rest = rest;
        for (const token of tokens) {
            this.queue.push(token);
            this.waiting += token.text.length;
        }
        if (this.waiting > AT_ONCE) {
            this.flush();
            return;
        }
        this.start();
    }

    // typed is told what the user sends to the shell. What comes back while a
    // line is being typed is its echo, which must not lag.
    typed(data: string) {
        if (isReply(data)) return;
        this.typing = !data.includes('\r') && !data.includes('\x03');
        this.flush();
    }

    // flush shows everything that is waiting, at once.
    flush() {
        const text = this.hidden + this.queue.map(token => token.text).join('');
        this.clear();
        if (text) this.screen.write(text);
    }

    // clear forgets what is waiting, for a screen that is being wiped.
    clear() {
        this.generation++;
        this.queue = [];
        this.hidden = '';
        this.waiting = 0;
        this.busy = false;
    }

    private start() {
        if (this.busy || (!this.queue.length && !this.hidden)) return;
        this.busy = true;
        const generation = this.generation;
        this.later(() => this.step(generation));
    }

    private step(generation: number) {
        if (generation !== this.generation) return;
        let budget = Math.max(PACE, Math.ceil(this.waiting / CATCH_UP));
        let out = '';
        const next = () => {
            if (generation !== this.generation) return;
            this.busy = false;
            this.start();
        };

        if (this.hidden) {
            const real = this.hidden.slice(0, budget);
            this.hidden = this.hidden.slice(real.length);
            this.waiting -= real.length;
            budget -= real.length;
            out += real + this.standIns(this.hidden);
            // Anything after the run waits until it has been revealed.
            this.screen.write(out, next);
            return;
        }

        while (this.queue.length && budget > 0) {
            const token = this.queue[0];
            if (!token.shown) {
                out += token.text;
                this.waiting -= token.text.length;
                this.queue.shift();
                continue;
            }
            if (this.mode() === 'decode' && /^[ -~]{4}/.test(token.text)) {
                // The cursor is only known once what is before has been written.
                if (out) break;
                // Stopping short of the last column, where the cursor behaves differently.
                const room = this.screen.cols() - 1 - this.screen.cursorX();
                if (room >= 4) {
                    this.hidden = token.text.slice(0, room);
                    token.text = token.text.slice(room);
                    if (!token.text) this.queue.shift();
                    this.screen.write(this.standIns(this.hidden), next);
                    return;
                }
            }
            const part = token.text.slice(0, budget);
            token.text = token.text.slice(part.length);
            if (!token.text) this.queue.shift();
            out += part;
            budget -= part.length;
            this.waiting -= part.length;
        }
        this.screen.write(out, next);
    }

    // standIns writes random characters over a run and puts the cursor back.
    private standIns(run: string): string {
        if (!run) return '';
        const noise = Array.from(run, c => (c === ' ' ? ' ' : GLYPHS[Math.floor(this.random() * GLYPHS.length)]));
        return `${noise.join('')}\x1b[${run.length}D`;
    }
}
