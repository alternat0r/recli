// Where labels go when they are slid along the top of a pane. No DOM code, so it
// can be tested alone.
//
// A label's place is how far along its room it is: 0 against the left, 1 against
// the right, 0.5 in the middle. Kept that way it holds when the pane is resized.

import type {Position} from './labelStyle.ts';

export const preset: Record<Position, number> = {left: 0, center: 0.5, right: 1};

// nearest names the part of the bar a place is in.
export const nearest = (at: number): Position => (at < 1 / 3 ? 'left' : at > 2 / 3 ? 'right' : 'center');

const SNAP = 8; // pixels from the left, middle or right that catch a label

export function snap(left: number, width: number, room: number): number {
    const free = Math.max(0, room - width);
    const near = [0, free / 2, free].find(place => Math.abs(left - place) <= SNAP);
    return near ?? Math.min(free, Math.max(0, left));
}

// arrange moves labels wanted at lefts apart and inside the room, in the order
// of their middles. The dragged one counts by its leading edge instead, so that
// it pushes a neighbour along and then passes it, even one against an edge.
export function arrange(widths: number[], lefts: number[], room: number, gap: number,
    dragged?: {index: number; rightwards: boolean}): number[] {
    const keys = lefts.map((left, i) => {
        if (i !== dragged?.index) return left + widths[i] / 2;
        return dragged.rightwards ? left + widths[i] : left;
    });
    const order = widths.map((_, i) => i).sort((a, b) => keys[a] - keys[b]);
    const placed = [...lefts];
    let edge = 0;
    for (const i of order) {
        placed[i] = Math.max(placed[i], edge);
        edge = placed[i] + widths[i] + gap;
    }
    edge = room;
    for (const i of [...order].reverse()) {
        placed[i] = Math.max(0, Math.min(placed[i], edge - widths[i]));
        edge = placed[i] - gap;
    }
    return placed;
}

// places turns arranged lefts into places: the share of the bar's spare width
// that lies to the left of each label.
export function places(widths: number[], lefts: number[], room: number, gap: number): number[] {
    const spare = room - widths.reduce((sum, w) => sum + w, 0) - gap * Math.max(0, widths.length - 1);
    const TIE = 1e-6;
    return lefts.map((left, i) => {
        const ahead = lefts.filter(other => other < left).length;
        const before = widths.reduce((sum, w, j) => (lefts[j] < left ? sum + w + gap : sum), 0);
        // With nothing spare they stay in order and fill the bar.
        const share = spare <= 0.5 ? preset[nearest((left + widths[i] / 2) / room)]
            : Math.min(1, Math.max(0, (left - before) / spare));
        // Labels against the same edge would share a place and lose their order,
        // which a hair's breadth for each one ahead keeps.
        return share * (1 - lefts.length * TIE) + ahead * TIE;
    });
}
