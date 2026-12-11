// Typing into several terminals at once: what goes to the others. No DOM code, so
// it can be tested alone.

import {isReply} from './animate.ts';

// shared gives what the other terminals should receive of data from one, or ''.
// A terminal's answers to its own shell and what the mouse did stay with it, and
// so do the marks around a paste, which a shell must have asked for.
export function shared(data: string): string {
    if (isReply(data) || /^\x1b\[(<[\d;]*[Mm]|M[\s\S]{3})/.test(data)) return '';
    return data.replace(/\x1b\[20[01]~/g, '');
}

// others lists the terminals that receive what is typed in one. Only those that
// can be seen, so that nothing is typed where it would go unnoticed.
export function others(from: number, panes: number[], popped: (pane: number) => boolean, zoomed: number): number[] {
    if (zoomed !== 0 || popped(from)) return [];
    return panes.filter(pane => pane !== from && !popped(pane));
}
