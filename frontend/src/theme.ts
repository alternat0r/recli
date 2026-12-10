// The retro look: phosphor colours and the terminal theme made from them.

type RGB = [number, number, number];

interface Phosphor {
    tone: RGB;
    background: RGB;
}

export const presets: Record<string, Phosphor & {name: string}> = {
    green: {name: 'Green', tone: [51, 255, 102], background: [2, 12, 4]},
    amber: {name: 'Amber', tone: [255, 176, 0], background: [14, 8, 0]},
    white: {name: 'White', tone: [232, 240, 232], background: [8, 9, 9]},
};

const hex = (rgb: RGB) => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

const brightness = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// phosphor accepts a preset name or any "#rrggbb" colour. A colour too dark to
// read on a black screen is lightened.
function phosphor(colour: string): Phosphor {
    if (Object.hasOwn(presets, colour)) return presets[colour];
    const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(colour);
    if (!match) return presets.green;
    let tone = match.slice(1).map(v => parseInt(v, 16)) as RGB;
    const minimum = 90;
    const current = brightness(tone);
    if (current < minimum) {
        const towardWhite = (minimum - current) / (255 - current);
        tone = tone.map(v => v + (255 - v) * towardWhite) as RGB;
    }
    return {tone, background: tone.map(v => v * 0.04) as RGB};
}

// theme builds an xterm.js theme. A phosphor screen has one colour, so the
// sixteen ANSI colours become brightness levels of it.
export function theme(colour: string) {
    const {tone, background} = phosphor(colour);
    // level 0 is the background, 1 the full phosphor colour.
    const level = (amount: number) => hex(tone.map((v, i) => background[i] + (v - background[i]) * amount) as RGB);
    return {
        foreground: level(0.9),
        background: level(0),
        cursor: level(1),
        cursorAccent: level(0),
        selectionBackground: level(1) + '55',
        black: level(0.25),
        red: level(0.65),
        green: level(0.8),
        yellow: level(1),
        blue: level(0.55),
        magenta: level(0.7),
        cyan: level(0.85),
        white: level(0.9),
        brightBlack: level(0.5),
        brightRed: level(0.8),
        brightGreen: level(0.95),
        brightYellow: level(1),
        brightBlue: level(0.7),
        brightMagenta: level(0.85),
        brightCyan: level(1),
        brightWhite: level(1),
    };
}

// applyColour colours an element and everything in it.
export function applyColour(element: HTMLElement, colour: string) {
    const {background, foreground} = theme(colour);
    element.style.setProperty('--screen', background);
    element.style.setProperty('--phosphor', foreground);
}

// swatch is the full colour as "#rrggbb", for the colour picker.
export const swatch = (colour: string) => theme(colour).cursor;
