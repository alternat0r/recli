// Layouts saved under a name: how the window is split, with each pane's shell,
// colour, labels and folder. No DOM code, so it can be tested alone.

import {parse as parseSession, type SavedNode} from './session.ts';

export const MAX_LAYOUTS = 20;
export const MAX_NAME = 40;

export interface Layout {
    name: string;
    layout: SavedNode;
}

// parse reads the saved layouts, leaving out any that cannot be used.
export function parse(content: string): Layout[] {
    let kept: unknown;
    try {
        kept = JSON.parse(content);
    } catch {
        return [];
    }
    if (!Array.isArray(kept)) return [];
    const layouts: Layout[] = [];
    for (const entry of kept.slice(0, MAX_LAYOUTS)) {
        const name = typeof entry?.name === 'string' ? entry.name.trim().slice(0, MAX_NAME) : '';
        const layout = name ? parseSession(JSON.stringify(entry.layout ?? null)) : undefined;
        if (layout) layouts.push({name, layout});
    }
    return layouts;
}

// put adds a layout, or replaces the one of the same name, in order of name. It
// returns undefined when there is no room for another.
export function put(layouts: Layout[], name: string, layout: SavedNode): Layout[] | undefined {
    const others = without(layouts, name);
    if (others.length >= MAX_LAYOUTS) return undefined;
    return [...others, {name, layout}].sort((a, b) => a.name.localeCompare(b.name));
}

export const without = (layouts: Layout[], name: string) =>
    layouts.filter(kept => kept.name.toLowerCase() !== name.toLowerCase());
