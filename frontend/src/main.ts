// The window: arranges the panes and handles focus, zoom and shortcut keys.

import '@xterm/xterm/css/xterm.css';
import './style.css';

import {EventsOn, Quit} from '../wailsjs/runtime/runtime';
import {arrange, heir, neighbour, remove, split, type Node, type Rect, type Side, type Split} from './layout';
import {Pane, type Action, type LookChange, type Shell} from './pane';
import {applyToPage, loadLook, saveLook} from './theme';

const MIN_WIDTH = 220;
const MIN_HEIGHT = 100;

const workspace = document.getElementById('workspace')!;
const panes = new Map<number, Pane>();
const dividers = new Map<Split, HTMLElement>();
let root: Node;
let focused = 0;
let zoomed = 0; // pane filling the window, or 0
let nextPane = 0;
let rects = new Map<number, Rect>();
let look = loadLook();

function changeLook(change: LookChange) {
    look = 'colour' in change ? {...look, colour: change.colour} : {...look, effect: !look.effect};
    saveLook(look);
    applyToPage(look);
    for (const pane of panes.values()) pane.setLook(look);
}

function createPane(shell: Shell): Pane {
    const id = ++nextPane;
    const pane = new Pane(
        id,
        shell,
        action => run(action, id),
        chosen => localStorage.setItem('shell', chosen),
        changeLook,
    );
    pane.setLook(look);
    pane.element.addEventListener('focusin', () => setFocus(id));
    pane.element.addEventListener('mousedown', () => setFocus(id));
    panes.set(id, pane);
    workspace.append(pane.element);
    return pane;
}

function position(element: HTMLElement, rect: Rect) {
    Object.assign(element.style, {
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
    });
}

function render() {
    const area = {x: 0, y: 0, width: workspace.clientWidth, height: workspace.clientHeight};
    const layout = arrange(root, area);
    rects = layout.rects;

    for (const [id, pane] of panes) {
        pane.element.hidden = zoomed !== 0 && zoomed !== id;
        pane.element.classList.toggle('focused', id === focused);
        position(pane.element, zoomed === id ? area : rects.get(id)!);
    }

    // Reuse divider elements, so one being dragged is not replaced.
    const stale = new Set(dividers.keys());
    for (const {split: node, rect, area} of layout.dividers) {
        stale.delete(node);
        const element = dividers.get(node) ?? createDivider(node);
        element.dataset.area = JSON.stringify(area);
        element.hidden = zoomed !== 0;
        position(element, rect);
    }
    for (const node of stale) {
        dividers.get(node)!.remove();
        dividers.delete(node);
    }
}

function createDivider(node: Split): HTMLElement {
    const element = document.createElement('div');
    element.className = `divider ${node.direction}`;
    element.addEventListener('pointerdown', event => {
        element.setPointerCapture(event.pointerId);
        event.preventDefault();
    });
    element.addEventListener('pointermove', event => {
        if (!element.hasPointerCapture(event.pointerId)) return;
        const area: Rect = JSON.parse(element.dataset.area!);
        const bounds = workspace.getBoundingClientRect();
        const row = node.direction === 'row';
        const size = row ? area.width : area.height;
        const offset = row ? event.clientX - bounds.left - area.x : event.clientY - bounds.top - area.y;
        const edge = Math.min(0.5, (row ? MIN_WIDTH : MIN_HEIGHT) / size);
        node.ratio = Math.min(1 - edge, Math.max(edge, offset / size));
        render();
    });
    dividers.set(node, element);
    workspace.append(element);
    return element;
}

function setFocus(id: number) {
    if (id === focused || !panes.has(id)) return;
    focused = id;
    render();
}

function focusPane(id: number) {
    setFocus(id);
    panes.get(id)?.focus();
}

function splitPane(id: number, direction: 'row' | 'column') {
    zoomed = 0;
    render();
    const rect = rects.get(id)!;
    const row = direction === 'row';
    // Refuse when the halves would be too small to use.
    if ((row ? rect.width / 2 : rect.height / 2) < (row ? MIN_WIDTH : MIN_HEIGHT)) return;
    const pane = createPane(panes.get(id)!.shell);
    root = split(root, id, direction, pane.id);
    focused = pane.id;
    render();
    pane.open();
    pane.focus();
}

function closePane(id: number) {
    const pane = panes.get(id);
    if (!pane) return;
    const next = id === focused ? heir(root, id) : focused;
    const rest = remove(root, id);
    pane.dispose();
    panes.delete(id);
    // Closing the last pane closes the window.
    if (!rest) {
        Quit();
        return;
    }
    root = rest;
    if (zoomed === id) zoomed = 0;
    focused = next!;
    render();
    panes.get(focused)!.focus();
}

function run(action: Action, id: number) {
    switch (action) {
        case 'split-right':
            splitPane(id, 'row');
            break;
        case 'split-down':
            splitPane(id, 'column');
            break;
        case 'zoom':
            zoomed = zoomed === id || panes.size === 1 ? 0 : id;
            focused = id;
            render();
            panes.get(id)!.focus();
            break;
        case 'close':
            closePane(id);
            break;
    }
}

function move(side: Side) {
    const next = neighbour(rects, focused, side);
    if (next === undefined) return;
    zoomed = 0;
    focusPane(next);
}

function shortcut(event: KeyboardEvent): (() => void) | undefined {
    const {code, altKey, ctrlKey, shiftKey} = event;
    // While a label is being typed, keys belong to the text box.
    if (event.target instanceof HTMLInputElement) return undefined;
    if (code === 'F2' && !altKey && !ctrlKey && !shiftKey) return () => panes.get(focused)?.rename();
    if (ctrlKey && shiftKey && !altKey && code === 'KeyW') return () => run('close', focused);
    // Ctrl+Alt is AltGr on many keyboards, so leave it alone.
    if (!altKey || ctrlKey) return undefined;
    if (shiftKey) {
        // Plain Alt+Z is taken by the NVIDIA overlay on many machines.
        if (code === 'KeyZ') return () => run('zoom', focused);
        if (code === 'Equal' || code === 'NumpadAdd') return () => run('split-right', focused);
        if (code === 'Minus' || code === 'NumpadSubtract') return () => run('split-down', focused);
        return undefined;
    }
    if (code === 'ArrowLeft') return () => move('left');
    if (code === 'ArrowRight') return () => move('right');
    if (code === 'ArrowUp') return () => move('up');
    if (code === 'ArrowDown') return () => move('down');
    return undefined;
}

// Capture phase: shortcuts must not also reach the shell.
window.addEventListener('keydown', event => {
    const action = shortcut(event);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action();
}, true);

const paneRunning = (session: number) => [...panes.values()].find(pane => pane.session === session);

// Listen before starting any shell, so no early output is lost.
EventsOn('output', (session: number, data: string) => {
    paneRunning(session)?.write(Uint8Array.from(atob(data), c => c.charCodeAt(0)));
});
EventsOn('exit', (session: number) => {
    const pane = paneRunning(session);
    if (pane) closePane(pane.id);
});

applyToPage(look);
// The terminal measures its character cells once, so the font must be ready.
await document.fonts.load('20px VT323').catch(console.error);

// The last shell chosen is used again at the next launch.
const first = createPane(localStorage.getItem('shell') === 'cmd' ? 'cmd' : 'powershell');
root = {pane: first.id};
focused = first.id;
render();
first.open();
first.focus();
new ResizeObserver(render).observe(workspace);
