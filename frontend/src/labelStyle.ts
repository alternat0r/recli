// How one pane's label looks. No DOM code, so it can be tested alone.

// The ways a label can move. A still label has nothing to animate.
export const animations = ['none', 'blink', 'marquee', 'pulse', 'flicker'] as const;
export type Animation = (typeof animations)[number];

export interface LabelStyle {
    font: string;
    background: string; // "#rrggbb", or "" for none
    animation: Animation;
    speed: number; // cycles a second: flashes, pulses or passes of the marquee
}

export const fonts = [
    'VT323', 'Cascadia Mono', 'Consolas', 'Courier New', 'Lucida Console', 'Segoe UI', 'Impact', 'Comic Sans MS',
];

// More than three flashes a second can trigger seizures, so that is the limit.
export const MIN_SPEED = 0.5;
export const MAX_SPEED = 3;

export type Position = 'left' | 'center' | 'right';

// A pane has room for this many labels.
export const MAX_LABELS = 3;
export const MAX_LENGTH = 40;

export interface Label extends LabelStyle {
    text: string; // "" means this label is not shown
    position: Position;
    at?: number; // where it was dragged to, from 0 to 1; see labelDrag
}

// emptyLabels gives a pane's labels before anything is typed: the first where
// the settings say, the others in the places left over.
export function emptyLabels(first: Position): Label[] {
    const places = [first, ...(['left', 'right', 'center'] as const).filter(place => place !== first)];
    return places.slice(0, MAX_LABELS).map(position => ({...plainLabel(), text: '', position}));
}

export const plainLabel = (): LabelStyle => ({font: 'VT323', background: '', animation: 'none', speed: 1});

// cycleSeconds is how long one turn of the animation takes. A marquee moves a
// whole line across the label, so it needs longer than a flash.
export function cycleSeconds(animation: Animation, speed: number): number {
    return animation === 'marquee' ? 4 / speed : 1 / speed;
}

// textOn picks black or white, whichever reads better on the background.
export function textOn(background: string): string {
    const [r, g, b] = [1, 3, 5].map(i => {
        const v = parseInt(background.slice(i, i + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // The point where black and white give the same contrast.
    return luminance > 0.179 ? '#000000' : '#ffffff';
}
