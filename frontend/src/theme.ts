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

const named = (name: string, colours: string) => {
    const [background, foreground, black, red, green, yellow, blue, magenta, cyan, white,
        brightBlack, brightRed, brightGreen, brightYellow, brightBlue, brightMagenta, brightCyan, brightWhite] =
        colours.split(' ').map(value => `#${value}`);
    return {
        name,
        colours: {
            background, foreground, cursor: foreground, cursorAccent: background, selectionBackground: `${foreground}55`,
            black, red, green, yellow, blue, magenta, cyan, white,
            brightBlack, brightRed, brightGreen, brightYellow, brightBlue, brightMagenta, brightCyan, brightWhite,
        },
    };
};

// Colour schemes as Windows Terminal has them: background, text, then the
// sixteen ANSI colours.
export const schemes: Record<string, ReturnType<typeof named>> = {
    campbell: named('Campbell', '0c0c0c cccccc 0c0c0c c50f1f 13a10e c19c00 0037da 881798 3a96dd cccccc 767676 e74856 16c60c f9f1a5 3b78ff b4009e 61d6d6 f2f2f2'),
    oneHalfDark: named('One Half Dark', '282c34 dcdfe4 282c34 e06c75 98c379 e5c07b 61afef c678dd 56b6c2 dcdfe4 5a6374 e06c75 98c379 e5c07b 61afef c678dd 56b6c2 dcdfe4'),
    solarizedDark: named('Solarized Dark', '002b36 839496 073642 dc322f 859900 b58900 268bd2 d33682 2aa198 eee8d5 586e75 cb4b16 586e75 657b83 839496 6c71c4 93a1a1 fdf6e3'),
    tangoDark: named('Tango Dark', '000000 d3d7cf 000000 cc0000 4e9a06 c4a000 3465a4 75507b 06989a d3d7cf 555753 ef2929 8ae234 fce94f 729fcf ad7fa8 34e2e2 eeeeec'),
    vintage: named('Vintage', '000000 c0c0c0 000000 800000 008000 808000 000080 800080 008080 c0c0c0 808080 ff0000 00ff00 ffff00 0000ff ff00ff 00ffff ffffff'),
};

// terminalTheme is what the terminal is drawn in: the chosen scheme, or else
// shades of the pane's own colour. With multi, the sixteen ANSI colours are real
// ones even then; the text and screen keep the pane's colour.
export function terminalTheme(colour: string, scheme: string, multi = false) {
    if (Object.hasOwn(schemes, scheme)) return schemes[scheme].colours;
    const shades = theme(colour);
    if (!multi) return shades;
    const {foreground, background, cursor, cursorAccent, selectionBackground} = shades;
    return {...schemes.campbell.colours, foreground, background, cursor, cursorAccent, selectionBackground,
        // Campbell's black and blue are hard to see on so dark a screen.
        black: '#4d4d4d', blue: '#3b78ff', red: '#e74856', brightBlue: '#5cb3ff'};
}

// applyColour colours an element and everything in it.
export function applyColour(element: HTMLElement, colour: string) {
    const {background, foreground} = theme(colour);
    element.style.setProperty('--screen', background);
    element.style.setProperty('--phosphor', foreground);
}

// swatch is the full colour as "#rrggbb", for the colour picker.
export const swatch = (colour: string) => theme(colour).cursor;
