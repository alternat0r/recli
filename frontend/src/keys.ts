// Turns key bindings such as "Alt+Shift+Plus" into tests against key presses.
// Keys are matched by their position on the keyboard (event.code).

export interface Chord {
    ctrl: boolean;
    alt: boolean;
    shift: boolean;
    codes: string[];
}

export interface Press {
    ctrlKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
    code: string;
}

const named: Record<string, string[]> = {
    plus: ['Equal', 'NumpadAdd'],
    minus: ['Minus', 'NumpadSubtract'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    enter: ['Enter'],
    space: ['Space'],
    tab: ['Tab'],
};

function codesFor(key: string): string[] | undefined {
    if (/^[a-z]$/.test(key)) return [`Key${key.toUpperCase()}`];
    if (/^[0-9]$/.test(key)) return [`Digit${key}`, `Numpad${key}`];
    if (/^f([1-9]|1[0-2])$/.test(key)) return [key.toUpperCase()];
    return Object.hasOwn(named, key) ? named[key] : undefined;
}

// parse returns undefined for text that is not a usable binding. A key other
// than F1 to F12 needs Ctrl or Alt, or ordinary typing would trigger it.
export function parse(binding: string): Chord | undefined {
    const parts = binding.split('+').map(part => part.trim().toLowerCase());
    const codes = codesFor(parts.pop() ?? '');
    if (!codes || parts.some(part => !['ctrl', 'alt', 'shift'].includes(part))) return undefined;
    const chord = {ctrl: parts.includes('ctrl'), alt: parts.includes('alt'), shift: parts.includes('shift'), codes};
    if (!chord.ctrl && !chord.alt && !/^F\d/.test(codes[0])) return undefined;
    return chord;
}

// matches needs the modifiers to be exactly those of the binding.
export function matches(chord: Chord, press: Press): boolean {
    return chord.ctrl === press.ctrlKey && chord.alt === press.altKey && chord.shift === press.shiftKey
        && chord.codes.includes(press.code);
}

// format names a key press the way parse reads it. It returns undefined for a
// modifier on its own, or for a key that cannot be bound.
export function format(press: Press): string | undefined {
    const {code} = press;
    const key = /^Key([A-Z])$/.exec(code)?.[1]
        ?? /^Digit([0-9])$/.exec(code)?.[1]
        ?? /^(F([1-9]|1[0-2]))$/.exec(code)?.[1]
        ?? Object.entries(named).find(([, codes]) => codes.includes(code))?.[0].replace(/^./, c => c.toUpperCase());
    if (!key) return undefined;
    const binding = [press.ctrlKey && 'Ctrl', press.altKey && 'Alt', press.shiftKey && 'Shift', key]
        .filter(Boolean).join('+');
    return parse(binding) ? binding : undefined;
}
