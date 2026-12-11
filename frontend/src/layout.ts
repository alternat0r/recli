// The pane tree: where each pane sits. No DOM code, so it can be tested alone.

export type Direction = 'row' | 'column'; // row: side by side; column: stacked
export type Side = 'left' | 'right' | 'up' | 'down';

export interface Leaf {
    pane: number;
}

export interface Split {
    direction: Direction;
    ratio: number; // share of the space given to the first child
    first: Node;
    second: Node;
}

export type Node = Leaf | Split;

export interface Rect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface Divider {
    split: Split;
    rect: Rect; // the divider itself
    area: Rect; // the space the split covers
}

export const GAP = 4;

// split divides a pane in two, putting the new pane after it.
export function split(node: Node, pane: number, direction: Direction, added: number): Node {
    if ('pane' in node) {
        if (node.pane !== pane) return node;
        return {direction, ratio: 0.5, first: node, second: {pane: added}};
    }
    node.first = split(node.first, pane, direction, added);
    node.second = split(node.second, pane, direction, added);
    return node;
}

// remove drops a pane and gives its space to its neighbour. null means no panes are left.
export function remove(node: Node, pane: number): Node | null {
    if ('pane' in node) return node.pane === pane ? null : node;
    const first = remove(node.first, pane);
    const second = remove(node.second, pane);
    if (!first) return second;
    if (!second) return first;
    node.first = first;
    node.second = second;
    return node;
}

export function panes(node: Node): number[] {
    return 'pane' in node ? [node.pane] : [...panes(node.first), ...panes(node.second)];
}

// heir is the pane to focus when the given one is closed.
export function heir(node: Node, pane: number): number | undefined {
    if ('pane' in node) return undefined;
    if ('pane' in node.first && node.first.pane === pane) return panes(node.second)[0];
    if ('pane' in node.second && node.second.pane === pane) return panes(node.first).at(-1);
    return heir(node.first, pane) ?? heir(node.second, pane);
}

// arrange works out the position of every pane and divider.
export function arrange(root: Node, area: Rect) {
    const rects = new Map<number, Rect>();
    const dividers: Divider[] = [];
    const place = (node: Node, area: Rect) => {
        if ('pane' in node) {
            rects.set(node.pane, area);
            return;
        }
        const row = node.direction === 'row';
        const space = (row ? area.width : area.height) - GAP;
        const first = Math.round(space * node.ratio);
        const second = space - first;
        if (row) {
            place(node.first, {...area, width: first});
            dividers.push({split: node, area, rect: {...area, x: area.x + first, width: GAP}});
            place(node.second, {...area, x: area.x + first + GAP, width: second});
        } else {
            place(node.first, {...area, height: first});
            dividers.push({split: node, area, rect: {...area, y: area.y + first, height: GAP}});
            place(node.second, {...area, y: area.y + first + GAP, height: second});
        }
    };
    place(root, area);
    return {rects, dividers};
}

// resize grows a pane by so many pixels along a direction, or shrinks it for
// less than none, by moving the closest divider that can: neither side of it
// goes under min. False if the pane has nothing beside it that way.
export function resize(root: Node, pane: number, direction: Direction, pixels: number, area: Rect, min: number): boolean {
    let found: {node: Split; first: boolean} | undefined;
    // Later finds are closer to the pane.
    const look = (node: Node) => {
        if ('pane' in node) return;
        const first = panes(node.first).includes(pane);
        if (!first && !panes(node.second).includes(pane)) return;
        if (node.direction === direction) found = {node, first};
        look(first ? node.first : node.second);
    };
    look(root);
    if (!found) return false;
    const {node, first} = found;
    const covered = arrange(root, area).dividers.find(divider => divider.split === node)!.area;
    const size = direction === 'row' ? covered.width : covered.height;
    const edge = Math.min(0.5, min / (size - GAP));
    const step = (first ? pixels : -pixels) / (size - GAP);
    node.ratio = step > 0
        ? Math.max(node.ratio, Math.min(1 - edge, node.ratio + step))
        : Math.min(node.ratio, Math.max(edge, node.ratio + step));
    return true;
}

// neighbour finds the nearest pane on one side, preferring the longest shared edge.
export function neighbour(rects: Map<number, Rect>, from: number, side: Side): number | undefined {
    const a = rects.get(from);
    if (!a) return undefined;
    let best: {pane: number; distance: number; overlap: number} | undefined;
    for (const [pane, b] of rects) {
        if (pane === from) continue;
        const distance = {
            left: a.x - (b.x + b.width),
            right: b.x - (a.x + a.width),
            up: a.y - (b.y + b.height),
            down: b.y - (a.y + a.height),
        }[side];
        const overlap = side === 'left' || side === 'right'
            ? Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
            : Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        if (distance < 0 || overlap <= 0) continue;
        if (!best || distance < best.distance || (distance === best.distance && overlap > best.overlap)) {
            best = {pane, distance, overlap};
        }
    }
    return best?.pane;
}
