// What the status bar says. No DOM code, so it can be tested alone.

export interface Choices {
    statusClock: boolean;
    statusDate: boolean;
    statusCPU: boolean;
    statusMemory: boolean;
    statusGPU: boolean;
    statusTyped: boolean;
    statusUptime: boolean;
    statusFolder: boolean;
    statusVersion: boolean;
    statusHours: string; // "24" or "12"
    statusSeconds: boolean;
}

export interface Readings {
    now: Date;
    cpu: number; // percent, or -1 if not known
    gpu: number;
    memoryFree: number; // bytes
    memoryTotal: number;
    uptime: number; // seconds
    typed: number;
    typedEver?: number; // only the window's bar has it
    folder: string;
    version: string; // of Recli
}

export interface Item {
    name: string; // what it is, for the style sheet and the tooltip
    text: string;
    title: string;
}

const two = (n: number) => String(n).padStart(2, '0');
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function clock(now: Date, hours: string, seconds: boolean): string {
    const hour = now.getHours();
    const rest = `:${two(now.getMinutes())}${seconds ? `:${two(now.getSeconds())}` : ''}`;
    if (hours !== '12') return two(hour) + rest;
    return `${hour % 12 || 12}${rest} ${hour < 12 ? 'AM' : 'PM'}`;
}

export const date = (now: Date) => `${days[now.getDay()]} ${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;

export const size = (bytes: number) =>
    (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`);

// downloading says how far a download has got, as a part of one and in words.
export function downloading(done: number, total: number): [number, string] {
    if (total <= 0) return [0, `Downloading… ${size(done)}`];
    const part = Math.min(1, done / total);
    const megabytes = (bytes: number) => (bytes / 1024 ** 2).toFixed(1);
    return [part, `Downloading… ${Math.floor(part * 100)}% (${megabytes(done)} of ${megabytes(total)} MB)`];
}

// plainNotes leaves out of a release's notes what means nothing in a small box.
export const plainNotes = (notes: string) =>
    notes.replace(/^\*\*Full Changelog\*\*:.*$/gm, '').replace(/\*\*/g, '').trim();

export const percent = (value: number) => (value < 0 ? '–' : `${Math.round(value)}%`);

export function duration(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    const [d, h, m] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
    return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export const count = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// items lists what is turned on, in the order shown.
export function items(choices: Choices, read: Readings): Item[] {
    const list: Item[] = [];
    const add = (on: boolean, name: string, text: string, title: string) => on && list.push({name, text, title});
    add(choices.statusFolder && read.folder !== '', 'folder', read.folder, 'Current folder');
    add(choices.statusCPU, 'cpu', `CPU ${percent(read.cpu)}`, 'Processor in use');
    add(choices.statusGPU, 'gpu', `GPU ${percent(read.gpu)}`, 'Graphics card in use');
    add(choices.statusMemory, 'memory', `RAM ${read.memoryTotal ? size(read.memoryFree) : '–'} free`,
        read.memoryTotal ? `Free of ${size(read.memoryTotal)}` : 'Free memory');
    const ever = read.typedEver === undefined ? '' : ` (${count(read.typedEver)} all time)`;
    add(choices.statusTyped, 'typed', `Typed ${count(read.typed)}${ever}`,
        read.typedEver === undefined ? 'Characters typed in this terminal' : 'Characters typed since Recli started, and ever');
    add(choices.statusUptime, 'uptime', `Up ${duration(read.uptime)}`, 'Since Windows started');
    add(choices.statusVersion && read.version !== '', 'version', `Recli ${read.version}`, 'Version of Recli');
    add(choices.statusDate, 'date', date(read.now), 'Date');
    add(choices.statusClock, 'clock', clock(read.now, choices.statusHours, choices.statusSeconds), 'Time');
    return list;
}

export interface Totals {
    firstUsed: number; // Unix seconds
    launches: number;
    open: number; // seconds
    active: number;
    longest: number;
    typed: number;
    commands: number;
    terminals: number;
}

// statistics lists the totals as they are shown under Settings.
export function statistics(totals: Totals): [string, string][] {
    const since = new Date(totals.firstUsed * 1000);
    const spent = (seconds: number) => (seconds < 60 ? 'less than a minute' : duration(seconds));
    return [
        ['Using Recli since', totals.firstUsed ? `${date(since)}, ${clock(since, '24', false)}` : '–'],
        ['Time open', spent(totals.open)],
        ['Time typing', spent(totals.active)],
        ['Longest run', spent(totals.longest)],
        ['Times started', count(totals.launches)],
        ['Terminals opened', count(totals.terminals)],
        ['Commands run', count(totals.commands)],
        ['Characters typed', count(totals.typed)],
    ];
}

// isCharacter says whether a key press typed a character.
export function isCharacter(event: {key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; getModifierState(key: string): boolean}): boolean {
    // AltGr, which types characters on many keyboards, looks like Ctrl and Alt.
    const shortcut = event.metaKey || ((event.ctrlKey || event.altKey) && !event.getModifierState('AltGraph'));
    return !shortcut && [...event.key].length === 1;
}
