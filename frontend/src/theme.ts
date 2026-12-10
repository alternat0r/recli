// The retro look: phosphor colours and the terminal theme made from them.

export type Colour = 'green' | 'amber' | 'white';

export interface Look {
    colour: Colour; // phosphor colour
    effect: boolean; // glow, scanlines and vignette
}

type RGB = [number, number, number];

const phosphors: Record<Colour, {tone: RGB; background: RGB}> = {
    green: {tone: [51, 255, 102], background: [2, 12, 4]},
    amber: {tone: [255, 176, 0], background: [14, 8, 0]},
    white: {tone: [232, 240, 232], background: [8, 9, 9]},
};

export const colourNames: Record<Colour, string> = {green: 'Green', amber: 'Amber', white: 'White'};

const hex = (rgb: RGB) => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

// theme builds an xterm.js theme. A phosphor screen has one colour, so the
// sixteen ANSI colours become brightness levels of it.
export function theme(colour: Colour) {
    const {tone, background} = phosphors[colour];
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

export function loadLook(): Look {
    const colour = localStorage.getItem('colour');
    return {
        colour: colour === 'amber' || colour === 'white' ? colour : 'green',
        effect: localStorage.getItem('effect') !== 'off',
    };
}

export function saveLook(look: Look) {
    localStorage.setItem('colour', look.colour);
    localStorage.setItem('effect', look.effect ? 'on' : 'off');
}

// applyToPage colours everything outside the terminals.
export function applyToPage(look: Look) {
    const {background, foreground} = theme(look.colour);
    const style = document.documentElement.style;
    style.setProperty('--screen', background);
    style.setProperty('--phosphor', foreground);
    document.body.classList.toggle('retro', look.effect);
}
