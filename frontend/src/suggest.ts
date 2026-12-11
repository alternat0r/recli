// Offers the rest of a command from the history, faded, after what has been
// typed. Windows PowerShell, Command Prompt and Bash do not do this, so what is
// typed is read off the screen: whatever follows the shell's prompt, up to the
// cursor. A prompt the user has restyled is not recognised, and gets no offers.

const MOST = 2000;
const lists = new Map<string, string[]>(); // by shell, newest first

// remember adds a command that was run. One typed after a space is private, and
// one of several lines cannot be put back by typing.
export function remember(shell: string, command: string) {
    if (!command.trim() || command.startsWith(' ') || /[\x00-\x1f\x7f]/.test(command)) return;
    const list = lists.get(shell) ?? [];
    const at = list.indexOf(command);
    if (at >= 0) list.splice(at, 1);
    list.unshift(command);
    list.length = Math.min(list.length, MOST);
    lists.set(shell, list);
}

export function forget() {
    lists.clear();
}

// rest is what would finish typed: from the newest command that starts with it,
// preferring one with the same capitals.
export function rest(shell: string, typed: string): string {
    if (!typed.trim()) return '';
    const list = lists.get(shell) ?? [];
    const lower = typed.toLowerCase();
    const found = list.find(c => c.length > typed.length && c.startsWith(typed)) ??
        list.find(c => c.length > typed.length && c.toLowerCase().startsWith(lower));
    return found?.slice(typed.length) ?? '';
}

// The shells' own prompts. Git Bash puts "$ " on a line of its own.
const prompts: Record<string, RegExp> = {
    powershell: /^PS [^>]*> /,
    cmd: /^[A-Za-z]:\\[^<>|"]*>/,
    gitbash: /^\$ /,
    wsl: /^[^\s@]+@[^\s:]+:[^$#]*[$#] /,
};

// typedAfter gives what follows the prompt in a line up to the cursor, or ''
// if it does not start with one.
export function typedAfter(shell: string, line: string): string {
    const match = (prompts[shell] ?? prompts.powershell).exec(line);
    return match ? line.slice(match[0].length) : '';
}

interface Line {
    readonly isWrapped: boolean;
    translateToString(trimRight?: boolean, start?: number, end?: number): string;
}

export interface Screen {
    readonly type: 'normal' | 'alternate';
    readonly baseY: number;
    readonly cursorY: number;
    readonly cursorX: number;
    getLine(y: number): Line | undefined;
}

// typedOn reads the command being typed. It is '' unless the cursor is at its
// end, which is the only place where more can be added.
export function typedOn(shell: string, screen: Screen): string {
    if (screen.type === 'alternate') return '';
    let row = screen.baseY + screen.cursorY;
    const current = screen.getLine(row);
    // Erased text leaves spaces behind, which are not trimmed by the terminal.
    if (!current || current.translateToString(true, screen.cursorX).trim()) return '';
    const below = screen.getLine(row + 1);
    if (below?.isWrapped && below.translateToString(true).trim()) return '';

    let line = current.translateToString(false, 0, screen.cursorX);
    while (row > 0 && screen.getLine(row)?.isWrapped) {
        line = screen.getLine(--row)!.translateToString(false) + line;
    }
    return typedAfter(shell, line);
}
