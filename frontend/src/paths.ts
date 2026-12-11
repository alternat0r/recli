// Where in a line a file or folder might be named. Whether one is really there is
// for Recli itself to say. No DOM code, so it can be tested alone.

export interface Piece {
    at: number; // where it starts in the line
    text: string; // what to look at: a name may be shorter than this
}

const MOST = 20;

// pieces finds what could be paths: after a drive or a Linux disk the rest of
// the line, as names there may hold spaces; what is in quotes; and single words
// with a slash or an ending, such as "src/main.go" or "notes.txt".
export function pieces(line: string): Piece[] {
    const found: Piece[] = [];
    const taken = new Set<number>();
    const add = (at: number, text: string) => {
        if (found.length < MOST && !taken.has(at)) {
            taken.add(at);
            found.push({at, text: text.trimEnd()});
        }
    };
    for (const match of line.matchAll(/(?<![\w])[A-Za-z]:[\\/]|(?<=^|[\s"'=(])\/(?:mnt\/[a-z]|[a-z]|home)\//g)) {
        add(match.index, line.slice(match.index));
    }
    for (const match of line.matchAll(/(["'])([^"']*[\\/.][^"']*)\1/g)) add(match.index + 1, match[2]);
    for (const match of line.matchAll(/[^\s"'<>|*?=]+/g)) {
        const word = match[0];
        if (word.includes('://') || !(/[\\/]/.test(word) || /[\w)\]-]\.[A-Za-z]\w{0,7}(?:[:(]\d|[.,;:)\]]*$)/.test(word))) continue;
        // Brackets around a word are not part of it.
        const opened = /^[([{]+/.exec(word)?.[0].length ?? 0;
        add(match.index + opened, word.slice(opened));
    }
    return found.sort((a, b) => a.at - b.at);
}
