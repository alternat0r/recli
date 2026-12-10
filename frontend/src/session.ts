// The layout kept for the next start. No DOM code, so it can be tested alone.
// What is read back comes from a file, so nothing in it is taken on trust.

import {isHex} from './color.ts';
import {fonts, MAX_SPEED, MIN_SPEED, plainLabel, type LabelStyle} from './labelStyle.ts';
import type {Node} from './layout.ts';

const MAX_PANES = 16;

export interface SavedPane {
    shell: 'powershell' | 'cmd';
    colour: string;
    labelPosition: 'left' | 'center' | 'right';
    name: string; // the label's text
    style: LabelStyle;
    folder: string;
}

export type SavedNode =
    | {pane: SavedPane}
    | {direction: 'row' | 'column'; ratio: number; first: SavedNode; second: SavedNode};

export function save(node: Node, state: (pane: number) => SavedPane): SavedNode {
    if ('pane' in node) return {pane: state(node.pane)};
    const {direction, ratio} = node;
    return {direction, ratio, first: save(node.first, state), second: save(node.second, state)};
}

// restore builds the layout again. create makes a pane and gives its number.
export function restore(saved: SavedNode, create: (pane: SavedPane) => number): Node {
    if ('pane' in saved) return {pane: create(saved.pane)};
    const first = restore(saved.first, create);
    return {direction: saved.direction, ratio: saved.ratio, first, second: restore(saved.second, create)};
}

export function saved(node: SavedNode): SavedPane[] {
    return 'pane' in node ? [node.pane] : [...saved(node.first), ...saved(node.second)];
}

type Raw = Record<string, unknown>;
const record = (value: unknown): Raw => (typeof value === 'object' && value ? value as Raw : {});
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');
const oneOf = <T extends string>(value: unknown, allowed: readonly T[], otherwise: T) =>
    (allowed.includes(value as T) ? value as T : otherwise);
const between = (value: unknown, low: number, high: number, otherwise: number) =>
    (typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : otherwise);

function pane(raw: Raw): SavedPane {
    const style = record(raw.style);
    const colour = text(raw.colour, 7);
    const background = text(style.background, 7);
    return {
        shell: oneOf(raw.shell, ['powershell', 'cmd'], 'powershell'),
        colour: ['green', 'amber', 'white'].includes(colour) || isHex(colour) ? colour : 'green',
        labelPosition: oneOf(raw.labelPosition, ['left', 'center', 'right'], 'center'),
        name: text(raw.name, 40),
        style: {
            font: oneOf(style.font, fonts, plainLabel().font),
            background: isHex(background) ? background : '',
            blink: style.blink === true,
            speed: between(style.speed, MIN_SPEED, MAX_SPEED, 1),
        },
        folder: text(raw.folder, 1000),
    };
}

// parse reads a saved session. undefined means there is nothing usable.
export function parse(content: string): SavedNode | undefined {
    let panes = 0;
    const node = (value: unknown, depth: number): SavedNode | undefined => {
        const raw = record(value);
        if (depth > MAX_PANES) return undefined;
        if (raw.pane) return ++panes > MAX_PANES ? undefined : {pane: pane(record(raw.pane))};
        const first = raw.first ? node(raw.first, depth + 1) : undefined;
        const second = raw.second ? node(raw.second, depth + 1) : undefined;
        if (!first || !second) return undefined;
        return {direction: oneOf(raw.direction, ['row', 'column'], 'row'), ratio: between(raw.ratio, 0.05, 0.95, 0.5), first, second};
    };
    try {
        return node(JSON.parse(content), 0);
    } catch {
        return undefined;
    }
}

// worthRestoring is false for a session that a fresh start would give anyway.
export function worthRestoring(node: SavedNode, fresh: {shell: string; colour: string; folder: string}): boolean {
    if (!('pane' in node)) return true;
    const {shell, colour, name, folder} = node.pane;
    return name !== '' || shell !== fresh.shell || colour !== fresh.colour ||
        (folder !== '' && folder.toLowerCase() !== fresh.folder.toLowerCase());
}
