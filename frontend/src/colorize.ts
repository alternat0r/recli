// Colours what is on the screen by what it says: folders and kinds of file in a
// "dir" listing, and error and warning lines. Neither shell does this itself.
// What the shell sent is not touched; colour is laid over the characters, so it
// works the same for PowerShell and Command Prompt.

import type {IMarker} from '@xterm/xterm';

export type Kind = 'folder' | 'link' | 'program' | 'archive' | 'media' | 'code' | 'document' |
    'heading' | 'error' | 'warning';

export const palette: Record<Kind, string> = {
    folder: '#5cb3ff',
    link: '#4fe3d6',
    heading: '#4fe3d6',
    program: '#ff9a4d',
    archive: '#ff6ec7',
    media: '#c18cff',
    code: '#ffe066',
    document: '#ffffff',
    error: '#ff5c5c',
    warning: '#ffd54a',
};

export interface Span {
    start: number; // where in the line, and for how many characters
    length: number;
    kind: Kind;
}

const extensions: [Kind, string][] = [
    ['program', 'exe com bat cmd ps1 psm1 msi msix vbs wsf sh jar scr'],
    ['archive', 'zip 7z rar gz tgz tar bz2 xz zst cab iso img'],
    ['media', 'png jpg jpeg gif bmp tif tiff svg ico webp heic mp3 wav flac aac ogg m4a mp4 mkv avi mov wmv webm'],
    ['code', 'go mod sum ts tsx js jsx mjs cjs py rb php java kt cs c h cpp hpp rs swift lua sql html htm css scss json xml yml yaml toml ini cfg conf nsi nsh dll sys'],
    ['document', 'txt md pdf doc docx odt rtf xls xlsx csv ppt pptx log'],
];
const byExtension = new Map<string, Kind>(
    extensions.flatMap(([kind, list]) => list.split(' ').map(extension => [extension, kind] as [string, Kind])));

// Dates and times as Windows writes them in its various regions.
const date = String.raw`(?:\d{1,4}[./-]\d{1,2}[./-]\d{1,4}\.?|\d{1,2}[- ]\p{L}{3,4}\.?[- ]\d{2,4})`;
const time = String.raw`\d{1,2}[:.]\d{2}(?:\s?[APap]\.?[Mm]\.?|\s?(?:PG|PTG))?`;

// Get-ChildItem: mode, date, time, then a size for a file, then the name.
const powershell = new RegExp(String.raw`^([dl-][a-][r-][h-][s-][l-]?)\s+${date}\s+${time}(\s+\d+)?\s+(?=\S)`, 'u');
// cmd's dir: date, time, then a size or what sort of folder it is, then the name.
const command = new RegExp(String.raw`^${date}\s+${time}\s+(<[A-Z]+>|\d{1,3}(?:[,.   ]\d{3})*|\d+)\s+(?=\S)`, 'u');

const heading = /^\s*(?:Directory:|Directory of) /;
const error = /^(?:error|fatal|failed)\b[: ]|is not recognized as (?:an internal|the name)|^Access is denied\.|^The system cannot (?:find|move)|^File Not Found$|^The syntax of the command is incorrect/i;
const warning = /^warning\b[: ]/i;

function named(name: string): Kind | undefined {
    const dot = name.lastIndexOf('.');
    return dot < 0 ? undefined : byExtension.get(name.slice(dot + 1).toLowerCase());
}

// classify says which parts of one line to colour.
export function classify(line: string): Span[] {
    const text = line.trimEnd();
    if (!text) return [];
    const span = (start: number, kind: Kind | undefined, length = text.length - start): Span[] =>
        kind && length > 0 ? [{start, length, kind}] : [];

    let match = powershell.exec(text);
    if (match) {
        const start = match[0].length;
        const kind = match[1][0] === 'd' ? 'folder' : match[1][0] === 'l' ? 'link' : named(text.slice(start));
        return span(start, kind);
    }
    match = command.exec(text);
    if (match) {
        const start = match[0].length;
        const sort = match[1];
        if (sort === '<DIR>') return span(start, 'folder');
        if (sort.startsWith('<')) {
            // "name [target]": only the name.
            const target = text.indexOf(' [', start);
            return span(start, 'link', (target < 0 ? text.length : target) - start);
        }
        return span(start, named(text.slice(start)));
    }
    const kind = heading.test(text) ? 'heading' : error.test(text) ? 'error' : warning.test(text) ? 'warning' : undefined;
    const start = text.length - text.trimStart().length;
    return span(start, kind);
}

// What the colouring needs of an xterm.js terminal.
export interface Terminal {
    readonly rows: number;
    readonly buffer: {readonly active: Buffer};
    registerMarker(offset: number): IMarker | undefined;
    registerDecoration(options: {marker: IMarker; x: number; width: number; foregroundColor: string}): {dispose(): void} | undefined;
}

interface Buffer {
    readonly type: 'normal' | 'alternate';
    readonly viewportY: number;
    readonly baseY: number;
    readonly cursorY: number;
    getLine(y: number): Line | undefined;
}

interface Line {
    readonly length: number;
    translateToString(trimRight?: boolean): string;
    getCell(x: number): {getChars(): string; getWidth(): number} | undefined;
}

// column turns a place in a line's text into a place on the screen, which differ
// after characters two cells wide.
function column(line: Line, index: number): number {
    let at = 0;
    for (let x = 0; x < line.length; x++) {
        if (at >= index) return x;
        const cell = line.getCell(x);
        if (cell && cell.getWidth() > 0) at += cell.getChars().length || 1;
    }
    return line.length;
}

export class Colorizer {
    private readonly terminal: Terminal;
    private readonly enabled: () => boolean;
    private painted: {marker: IMarker; text: string; decorations: {dispose(): void}[]}[] = [];

    constructor(terminal: Terminal, enabled: () => boolean) {
        this.terminal = terminal;
        this.enabled = enabled;
    }

    // update looks at the lines now showing. Call it after each render.
    update() {
        const buffer = this.terminal.buffer.active;
        // A full-screen program colours itself.
        if (!this.enabled() || buffer.type === 'alternate') return;
        this.painted = this.painted.filter(entry => !entry.marker.isDisposed);
        const byLine = new Map(this.painted.map(entry => [entry.marker.line, entry]));

        for (let y = buffer.viewportY; y < buffer.viewportY + this.terminal.rows; y++) {
            const line = buffer.getLine(y);
            if (!line) break;
            const text = line.translateToString(true);
            const old = byLine.get(y);
            if (old?.text === text) continue;
            if (old) this.erase(old);

            const spans = classify(text);
            if (!spans.length) continue;
            const marker = this.terminal.registerMarker(y - buffer.baseY - buffer.cursorY);
            if (!marker) continue;
            const decorations = spans.flatMap(({start, length, kind}) => {
                const x = column(line, start);
                const width = column(line, start + length) - x;
                const made = this.terminal.registerDecoration({marker, x, width, foregroundColor: palette[kind]});
                return made ? [made] : [];
            });
            this.painted.push({marker, text, decorations});
        }
    }

    // clear takes all the colour off.
    clear() {
        for (const entry of [...this.painted]) this.erase(entry);
    }

    private erase(entry: Colorizer['painted'][number]) {
        for (const decoration of entry.decorations) decoration.dispose();
        entry.marker.dispose();
        this.painted = this.painted.filter(other => other !== entry);
    }
}
