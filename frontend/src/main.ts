// The window: arranges the panes and handles focus, zoom and shortcut keys.

import '@xterm/xterm/css/xterm.css';
import './style.css';

import {AdminAI, EnablePopouts, CheckForUpdate, CancelUpdate, CountTyped, ExportSettings, ImportSettings, LoadLayouts, SaveLayouts, Statistics, SystemStats, TutorialSeen, Wallpaper, History, InstallUpdate, UpdatesAvailable, Version,
    CloseAsked, DefaultSettings, HasClosePassword, LoadSession, Preferences, RememberColour, RememberCRT, RememberEffect, RememberLabelPosition, RememberShell,
    SaveSession, SaveSettings, StartAsAdministrator,
} from '../wailsjs/go/app/App';
import {WindowSetAlwaysOnTop, EventsOn, WindowFullscreen, WindowIsFullscreen, WindowUnfullscreen} from '../wailsjs/runtime/runtime';
import {arrange, heir, neighbour, panes as layoutPanes, remove, resize, split, type Node, type Rect, type Side, type Split} from './layout';
import {matches, parse, type Chord} from './keys';
import {aiOn, host, Pane, type Action, type PaneLook, type Position, type Shell} from './pane';
import {actions, settingsDialog} from './settingsDialog';
import {commandPalette} from './palette';
import type {Command} from './paletteSearch';
import {applyColour, presets} from './theme';
import {historyDialog} from './historyDialog';
import {ask, confirmQuit, confirmRestart} from './password';
import {popOut, type Popout} from './popout';
import * as session from './session';
import * as layouts from './layouts';
import {others, shared} from './broadcast';
import {cramped} from './cramped';
import {StatusBar} from './status';
import {downloading, items, plainNotes} from './statusText';
import {tutorial} from './tutorial';
import {watchTips} from './tooltip';
import {remember} from './suggest';
import {button, toast} from './ui';
import {titleBar} from './titlebar';
import {closePopover, menu} from './ui';
import type {settings as models} from '../wailsjs/go/models';

const MIN_WIDTH = 220;
const MIN_HEIGHT = 100;
const STEP = 40; // pixels a key resizes a pane by

const workspace = document.getElementById('workspace')!;
const panes = new Map<number, Pane>();
const ownWindows = await EnablePopouts(); // panes move to windows without an address bar
const dividers = new Map<Split, HTMLElement>();
const popped = new Map<number, Popout>(); // panes in windows of their own, not in the layout
let root: Node;
let focused = 0;
let zoomed = 0; // pane filling the window, or 0
let nextPane = 0;
let rects = new Map<number, Rect>();

// What the status bars show.
let stats = {cpu: -1, gpu: -1, memoryFree: 0, memoryTotal: 0, uptime: 0};
let typedHere = 0; // since Recli started
let typedEver = 0;
const windowBar = new StatusBar();
windowBar.element.id = 'statusbar';
document.body.append(windowBar.element);

// Typing into all terminals. It is never on at the start.
let broadcasting = false;
const broadcastSign = button('broadcast-sign', 'Typing into all terminals · Stop');
broadcastSign.hidden = true;
broadcastSign.addEventListener('mousedown', event => event.preventDefault());
broadcastSign.addEventListener('click', () => toggleBroadcast());
document.body.append(broadcastSign);

watchTips(document);
// 0.27.0 kept the all-time count here; it is handed over once.
await CountTyped(Number(localStorage.getItem('recli.typed')) || 0);
localStorage.removeItem('recli.typed');
typedEver = (await Statistics()).typed;
const {settings, problem, admin, startShell, openFolder, home, windowsBuild, shells} = await Preferences();
host.admin = admin;
if (admin) host.adminAI = await AdminAI();
host.windowsBuild = windowsBuild;
host.shells = shells as Shell[];
const layoutsButton = button('layouts');
menu(layoutsButton, layoutChoices, value => chooseLayout(value).catch(report));
const offerUpdate = titleBar(admin ? 'Recli (Administrator)' : 'Recli', layoutsButton, () => openHistory(),
    () => openSettings().catch(report), () => installUpdate().catch(report),
    admin ? undefined : () => restartAsAdministrator());

const [version, updatable] = await Promise.all([Version(), UpdatesAvailable()]);
let newer: {version: string; notes: string} | undefined;

// findUpdate looks for a newer release and says what it found.
async function findUpdate(): Promise<string> {
    if (!updatable) return 'This build has no place to get updates from.';
    const found = await CheckForUpdate();
    newer = found.version ? found : undefined;
    offerUpdate(found.version);
    return found.version ? `Version ${found.version} is available: use the button in the title bar.` : 'Recli is up to date.';
}

async function installUpdate() {
    if (!newer || settingsOpen || document.querySelector('.quit')) return;
    const locked = await HasClosePassword();
    saveSession();
    await ask({
        title: `Install Recli ${newer.version}?`,
        text: `${plainNotes(newer.notes) ? `${plainNotes(newer.notes)}\n\n` : ''}Recli will close and what runs in its panes will end. ` +
            'The new version then takes its place.',
        action: 'Download and install',
        fields: locked ? ['Password'] : [],
        working: 'Downloading…',
        submit: async ([password = ''], progress) => {
            const stop = EventsOn('update-progress', (done: number, total: number) => progress(...downloading(done, total)));
            try {
                return await InstallUpdate(password) ? '' : 'Wrong password.';
            } finally {
                stop();
            }
        },
        abandon: () => CancelUpdate().catch(report),
    });
    panes.get(focused)?.focus();
}
let effect = settings.effect;

// Problems go in a bar, as shell output would wipe a message in the terminal.
const notice = document.getElementById('notice')!;
function report(message: unknown) {
    notice.textContent = `${message} (click to dismiss)`;
    notice.hidden = false;
}
notice.addEventListener('click', () => {
    notice.hidden = true;
    panes.get(focused)?.focus();
});

function toggleEffect() {
    effect = !effect;
    document.body.classList.toggle('retro', effect);
    for (const pane of panes.values()) pane.setEffect(effect);
    RememberEffect(effect).catch(report);
}

// Like the retro effect, the CRT screen covers the whole window.
function showCRT(on: boolean) {
    settings.crt = on;
    document.body.classList.toggle('crt', on);
    // Its margins change how many characters fit.
    for (const pane of panes.values()) pane.refit();
}

function toggleCRT() {
    showCRT(!settings.crt);
    RememberCRT(settings.crt).catch(report);
}

// The last shell, colour and label position chosen are used at the next launch.
// Settings that act on the window as a whole.
// showWallpaper puts the chosen picture behind the panes. The page is handed a
// short address for it, which windows of their own copy with the other styles.
let wallpaper = '';
async function showWallpaper() {
    let address = '';
    try {
        const data = await Wallpaper();
        if (data) address = URL.createObjectURL(await (await fetch(data)).blob());
    } catch (error) {
        report(error);
    }
    const root = document.documentElement.style;
    root.setProperty('--wallpaper', address ? `url("${address}")` : 'none');
    root.setProperty('--wallpaper-strength', `${settings.wallpaperOpacity}%`);
    document.body.classList.toggle('wallpaper', address !== '');
    if (wallpaper) URL.revokeObjectURL(wallpaper);
    wallpaper = address;
}

function showLook() {
    document.documentElement.style.setProperty('--padding', `${settings.padding}px`);
    document.body.classList.toggle('no-scrollbar', !settings.scrollbar);
}

function createPane(look: PaneLook): Pane {
    const id = ++nextPane;
    const pane = new Pane(id, look, settings, {
        action: action => run(action, id),
        input: data => broadcast(id, data),
        broadcasting: () => broadcasting,
        toggleBroadcast,
        typed: () => {
            typedHere++;
            typedEver++;
            CountTyped(1).catch(console.warn);
            showStatus();
        },
        shell: chosen => RememberShell(chosen).catch(report),
        openAsAdministrator: chosen => StartAsAdministrator(chosen).catch(report),
        colour: chosen => RememberColour(chosen).catch(report),
        labelPosition: chosen => RememberLabelPosition(chosen).catch(report),
        toggleEffect,
        toggleCRT,
        openSettings: () => openSettings().catch(report),
    });
    pane.setEffect(effect);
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

function toggleBroadcast() {
    broadcasting = !broadcasting;
    broadcastSign.hidden = !broadcasting;
    document.body.classList.toggle('broadcasting', broadcasting);
}

function broadcast(from: number, data: string) {
    const text = broadcasting ? shared(data) : '';
    if (!text) return;
    for (const id of others(from, [...panes.keys()], pane => popped.has(pane), zoomed)) panes.get(id)!.receive(text);
}

// The layouts saved under a name, as last read.
let saved: layouts.Layout[] = layouts.parse(await LoadLayouts());

function layoutChoices() {
    return [
        ...saved.map(({name}) => ({value: `open:${name}`, label: name})),
        {value: 'save', label: 'Save this layout…', separated: saved.length > 0},
        ...saved.map(({name}, i) => ({value: `delete:${name}`, label: `Delete “${name}”…`, separated: i === 0})),
    ];
}

async function chooseLayout(value: string) {
    if (settingsOpen || document.querySelector('.quit')) return;
    // Another window may have changed them.
    saved = layouts.parse(await LoadLayouts());
    if (value === 'save') {
        await saveLayout();
        return;
    }
    const name = value.slice(value.indexOf(':') + 1);
    const found = saved.find(kept => kept.name === name);
    if (!found) return;
    if (value.startsWith('delete:')) {
        const sure = await ask({
            title: 'Delete layout?', text: `“${name}” will be forgotten.`, action: 'Delete', fields: [], submit: async () => '',
        });
        if (!sure) return;
        saved = layouts.without(saved, name);
        await SaveLayouts(JSON.stringify(saved));
        return;
    }
    const count = session.saved(found.layout).length;
    const wanted = await ask({
        title: `Open “${name}”?`,
        text: `${count === 1 ? '1 pane' : `${count} panes`}, in place of the ones open now. ` +
            'What is running in those will end.',
        action: 'Open', fields: [], submit: async () => '',
    });
    if (wanted) openLayout(found.layout);
}

// currentLayout is how the window is split now, panes in other windows included.
function currentLayout(): session.SavedNode {
    let layout = session.save(root, id => panes.get(id)!.state());
    // Panes in other windows are restored into the main one.
    for (const id of popped.keys()) {
        layout = {direction: 'row', ratio: 0.5, first: layout, second: {pane: panes.get(id)!.state()}};
    }
    return layout;
}

async function saveLayout() {
    await ask({
        title: 'Save this layout', text: 'Its panes, labels, colours and folders. One of the same name is replaced.',
        action: 'Save', fields: ['Name'], plain: true,
        submit: async ([typed]) => {
            const name = typed.trim().slice(0, layouts.MAX_NAME);
            if (!name) return 'Give it a name.';
            const next = layouts.put(saved, name, currentLayout());
            if (!next) return `There is room for ${layouts.MAX_LAYOUTS}. Delete one first.`;
            await SaveLayouts(JSON.stringify(next));
            saved = next;
            return '';
        },
    });
}

// openLayout closes every pane and builds the saved ones in their place.
function openLayout(layout: session.SavedNode) {
    closePopover();
    for (const id of [...popped.keys()]) bringBack(id);
    for (const pane of panes.values()) pane.dispose();
    panes.clear();
    zoomed = 0;
    root = restorePanes(layout);
    focused = layoutPanes(root)[0];
    render();
    for (const id of layoutPanes(root)) panes.get(id)!.open();
    panes.get(focused)!.focus();
}

function restorePanes(layout: session.SavedNode): Node {
    return session.restore(layout, kept => {
        const pane = createPane(kept);
        pane.restore(kept);
        return pane.id;
    });
}

function showStatus() {
    const mode = settings.statusBar;
    const read = (typed: number, folder: string) => ({...stats, now: new Date(), typed, folder, version});
    document.body.classList.toggle('statusbar-on', mode === 'window');
    windowBar.show(settings.statusAlign, mode === 'window'
        ? items(settings, {...read(typedHere, panes.get(focused)?.currentFolder ?? ''), typedEver}) : undefined);
    for (const pane of panes.values()) {
        pane.status.show(settings.statusAlign, mode === 'pane' ? items(settings, read(pane.typed, pane.currentFolder)) : undefined);
    }
}

// Once a second for the clock; the computer is asked every other time.
let ticks = 0;
let asking = false;
async function tick() {
    if (settings.statusBar === 'off' || asking) return;
    const {statusCPU, statusGPU, statusMemory, statusUptime} = settings;
    if ((statusCPU || statusGPU || statusMemory || statusUptime) && ticks++ % 2 === 0) {
        asking = true;
        stats = await SystemStats(statusGPU).catch(() => stats);
        asking = false;
    }
    showStatus();
}

function render() {
    showStatus(); // before the panes are measured: a bar takes some of their room
    const area = {x: 0, y: 0, width: workspace.clientWidth, height: workspace.clientHeight};
    const layout = arrange(root, area);
    rects = layout.rects;

    for (const [id, pane] of panes) {
        if (popped.has(id)) continue; // it fills its own window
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
    if (id === focused || !panes.has(id) || popped.has(id)) return;
    focused = id;
    render();
}

function focusPane(id: number) {
    setFocus(id);
    panes.get(id)?.focus();
}

async function splitPane(id: number, direction: 'row' | 'column') {
    if (settingsOpen || document.querySelector('.quit')) return;
    zoomed = 0;
    render();
    const rect = rects.get(id)!;
    const row = direction === 'row';
    const source = panes.get(id)!;
    // Refuse when the halves would be too small to use.
    if ((row ? rect.width / 2 : rect.height / 2) < (row ? MIN_WIDTH : MIN_HEIGHT)) {
        toast('No room to split: the new terminal would be too small to type in', source.element);
        return;
    }
    // Ask when it would be possible, but cramped. The halves share a divider.
    const {cols, rows} = source.roomFor(row ? (rect.width - 4) / 2 : rect.width, row ? rect.height : (rect.height - 4) / 2);
    if (cramped(cols, rows)) {
        const wanted = await ask({
            title: 'Small terminal',
            text: `The new terminal would be only ${cols} columns by ${rows} rows, with little room to type.`,
            action: 'Split anyway', fields: [], ready: true, submit: async () => '',
        });
        if (!wanted || !panes.has(id) || popped.has(id)) return; // it may have closed meanwhile
    }
    const {shell, colour, labelPosition} = source;
    const pane = createPane({shell, colour, labelPosition});
    root = split(root, id, direction, pane.id);
    focused = pane.id;
    render();
    pane.open();
    pane.focus();
}

// sendOut moves a pane to a window of its own. Its shell carries on untouched.
function sendOut(id: number) {
    const pane = panes.get(id)!;
    if (panes.size - popped.size === 1) {
        toast('The only pane here cannot move out', pane.element);
        return;
    }
    zoomed = 0;
    render();
    const rect = rects.get(id)!;
    const next = id === focused ? heir(root, id)! : focused;
    Object.assign(pane.element.style, {left: '0', top: '0', width: '100%', height: '100%'});
    pane.hold();
    const popout = popOut(pane.element, {
        id,
        own: ownWindows,
        title: `Recli: ${pane.title()}`,
        width: Math.max(rect.width, 640),
        height: Math.max(rect.height, 400),
        keydown: event => popoutShortcut(id, event),
        resized: () => pane.refit(),
        returned: () => bringBack(id),
    });
    if (!popout) {
        pane.attach();
        render();
        report('A new window could not be opened');
        return;
    }
    popped.set(id, popout);
    root = remove(root, id)!;
    focused = next;
    render();
    pane.element.classList.add('focused');
    pane.setPopped(true);
    // The terminal measures its characters, so the font must be in first.
    popout.window.document.fonts.load(`${settings.fontSize}px "${settings.font}"`)
        .catch(console.error)
        .then(() => popout.laidOut)
        .then(() => {
            if (popped.get(id) !== popout) return;
            pane.attach();
            pane.focus();
        });
}

// bringBack merges a pane into the layout again, beside the focused one.
function bringBack(id: number) {
    const popout = popped.get(id);
    const pane = panes.get(id);
    if (!popout || !pane) return;
    popped.delete(id);
    closePopover();
    pane.setPopped(false);
    workspace.append(pane.element);
    popout.close();
    zoomed = 0;
    const beside = rects.get(focused)!; // from before this pane rejoins
    root = split(root, focused, beside.width / 2 >= MIN_WIDTH ? 'row' : 'column', id);
    focused = id;
    render();
    pane.attach();
    pane.focus();
}

// In a window of its own a pane has only these keys.
function popoutShortcut(id: number, event: KeyboardEvent) {
    // The terminal would take Alt+F4 for the shell; here it closes the window,
    // which merges the pane back.
    if (event.altKey && event.key === 'F4') {
        event.preventDefault();
        event.stopPropagation();
        bringBack(id);
        return;
    }
    const target = event.target as Element;
    if (target.closest('.popover, .panel, input[type="text"], input:not([type])')) return;
    const action = (['close', 'rename', 'popout', 'fontBigger', 'fontSmaller', 'fontReset', 'find'] as const).find(name => {
        const chord = parse(settings.keys[name] ?? '');
        return chord && matches(chord, event);
    });
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    const pane = panes.get(id);
    if (action === 'find') pane?.find();
    else if (action === 'rename') pane?.rename();
    else if (action === 'close' || action === 'popout') run(action, id);
    else pane?.zoomText({fontBigger: 1, fontSmaller: -1, fontReset: 0}[action]);
}

// closePane asks first when that would end a running shell.
async function closePane(id: number) {
    const pane = panes.get(id);
    if (!pane) return;
    // Closing the last pane closes the window; its password question is enough.
    const locked = panes.size === 1 && await HasClosePassword();
    if (settings.confirmClose && pane.running && !locked) {
        const answer = await pane.ask('Close this pane? What is running in it will end.', ['Close pane', 'Cancel'], 1);
        if (answer !== 'Close pane') return;
    }
    removePane(id);
}

async function shellExited(pane: Pane) {
    pane.running = false;
    // If the window may not be closed after all, the pane gets a new shell.
    const closeOrRestart = async () => {
        if (!await removePane(pane.id)) pane.start();
    };
    if (settings.closeOnExit === 'close') {
        await closeOrRestart();
        return;
    }
    if (settings.closeOnExit === 'keep') {
        // What the shell printed stays to be read.
        pane.notice('The shell has ended. Close this pane, or choose a shell from its icon to start again.');
        return;
    }
    // The question must be visible.
    if (zoomed !== 0 && zoomed !== pane.id) {
        zoomed = 0;
        render();
    }
    const answer = await pane.ask('The shell has ended.', ['Close pane', 'Restart shell'], 0);
    if (answer === 'Close pane') await closeOrRestart();
    else if (answer === 'Restart shell') pane.start();
}

// removePane returns false if the pane stays, because the window may not close.
async function removePane(id: number): Promise<boolean> {
    const popout = popped.get(id);
    if (popout) {
        popped.delete(id);
        panes.get(id)!.dispose();
        panes.delete(id);
        popout.close();
        return true;
    }
    // The main window keeps a pane for as long as there is one anywhere.
    if (panes.size - popped.size === 1 && popped.size > 0) bringBack(popped.keys().next().value!);
    // Closing the last pane closes the window.
    if (panes.size === 1 && panes.has(id)) return confirmQuit();
    const pane = panes.get(id);
    if (!pane) return true;
    const next = id === focused ? heir(root, id) : focused;
    const rest = remove(root, id);
    pane.dispose();
    panes.delete(id);
    root = rest!;
    if (zoomed === id) zoomed = 0;
    focused = next!;
    render();
    panes.get(focused)!.focus();
    return true;
}

function run(action: Action, id: number) {
    switch (action) {
        case 'splitRight':
            if (!popped.has(id)) splitPane(id, 'row').catch(report);
            break;
        case 'splitDown':
            if (!popped.has(id)) splitPane(id, 'column').catch(report);
            break;
        case 'popout':
            if (popped.has(id)) bringBack(id);
            else sendOut(id);
            break;
        case 'zoom':
            if (popped.has(id)) break;
            zoomed = zoomed === id || panes.size - popped.size === 1 ? 0 : id;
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

// grow changes the size of the focused pane by one step, as dragging does.
function grow(direction: 'row' | 'column', sign: number) {
    const pane = panes.get(focused);
    if (!pane || popped.has(focused) || zoomed !== 0) return;
    const area = {x: 0, y: 0, width: workspace.clientWidth, height: workspace.clientHeight};
    if (resize(root, focused, direction, sign * STEP, area, direction === 'row' ? MIN_WIDTH : MIN_HEIGHT)) {
        render();
    } else {
        toast(`No terminal ${direction === 'row' ? 'beside' : 'above or below'} this one`, pane.element);
    }
}

let settingsOpen = false;

// The layout is saved first, to be there at the next ordinary start.
function restartAsAdministrator() {
    if (settingsOpen || document.querySelector('.quit') || !panes.has(focused)) return;
    confirmRestart(panes.get(focused)!.shell, saveSession).catch(report);
}

// Everything that can be done, for the palette: what has a key, and what is
// otherwise reached through a menu.
function paletteCommands(): Command[] {
    const pane = panes.get(focused)!;
    const list: Command[] = actions.filter(([action]) => action !== 'palette')
        .map(([action, name]) => ({name, keys: settings.keys[action], run: commands[action]}));
    const add = (name: string, run: () => void) => list.push({name, run});
    add('Settings', () => openSettings().catch(report));
    add('Export settings and layouts…', () => exportSettings().then(said => said && toast(said, pane.element)).catch(report));
    add('Import settings and layouts…', () => importSettings().catch(report));
    for (const {name} of saved) add(`Open layout: ${name}`, () => chooseLayout(`open:${name}`).catch(report));
    add('Save this layout…', () => chooseLayout('save').catch(report));
    for (const [value, preset] of Object.entries(presets)) {
        add(`Colour: ${preset.name}`, () => {
            pane.chooseColour(value);
            pane.focus();
        });
    }
    add(`Retro effect: turn ${effect ? 'off' : 'on'}`, toggleEffect);
    add(`CRT screen: turn ${settings.crt ? 'off' : 'on'}`, toggleCRT);
    if (aiOn(settings)) add(`Ask ${settings.aiName}`, () => pane.askAI());
    if (!admin) {
        add('Open an administrator window', () => StartAsAdministrator(pane.shell).catch(report));
        add('Restart as administrator…', restartAsAdministrator);
    }
    if (newer) add(`Install Recli ${newer.version}`, () => installUpdate().catch(report));
    add('Show the tutorial', showTutorial);
    return list;
}

function openPalette() {
    if (settingsOpen || document.querySelector('.quit') || !panes.has(focused)) return;
    // Another window may have saved layouts since.
    LoadLayouts().then(kept => {
        if (settingsOpen) return;
        saved = layouts.parse(kept);
        settingsOpen = true;
        commandPalette(paletteCommands(), () => {
            settingsOpen = false;
            panes.get(focused)?.focus();
        });
    }).catch(report);
}

function openHistory() {
    if (settingsOpen || document.querySelector('.quit')) return;
    settingsOpen = true;
    historyDialog({
        recording: settings.history,
        closed: () => {
            settingsOpen = false;
            panes.get(focused)?.focus();
        },
    });
}

async function openSettings() {
    if (settingsOpen || document.querySelector('.quit')) return;
    settingsOpen = true;
    closePopover();
    // Read again, so edits made to the file by hand show up.
    const {settings: current, problem} = await Preferences();
    settingsDialog({
        current,
        statistics: Statistics,
        problem,
        defaults: DefaultSettings,
        version,
        tutorial: showTutorial,
        exportSettings,
        importSettings: () => importSettings().catch(report),
        checkForUpdate: () => findUpdate().catch(error => `Could not check: ${String(error).replace(/^Error: /, '')}`),
        save: async next => {
            await SaveSettings(next);
            await apply(next);
        },
        closed: () => {
            settingsOpen = false;
            panes.get(focused)?.focus();
        },
    });
}

async function exportSettings(): Promise<string> {
    try {
        const path = await ExportSettings();
        // What the screen shows may not have been saved yet.
        return path ? 'Exported the saved settings and layouts.' : '';
    } catch (error) {
        return `Not exported: ${error}`;
    }
}

// importSettings reads a backup and, once agreed to, puts it to use. Layouts are
// added to those kept, replacing any of the same name.
async function importSettings() {
    const read = await ImportSettings();
    if (!read) {
        panes.get(focused)?.focus();
        return;
    }
    const incoming = layouts.parse(read.layouts);
    const count = incoming.length === 1 ? '1 layout' : `${incoming.length} layouts`;
    const sure = await ask({
        title: 'Import settings?',
        text: `Your settings will be replaced${incoming.length ? ` and ${count} added` : ''}.` +
            (read.problem ? `\n\nLeft at their defaults: ${read.problem}` : ''),
        action: 'Import', fields: [], submit: async () => '',
    });
    if (sure) {
        await SaveSettings(read.settings);
        await apply(read.settings);
        saved = layouts.parse(await LoadLayouts());
        for (const {name, layout} of incoming) saved = layouts.put(saved, name, layout) ?? saved;
        await SaveLayouts(JSON.stringify(saved));
        toast('Settings imported', panes.get(focused)!.element);
    }
    panes.get(focused)?.focus();
}

function showTutorial() {
    if (settingsOpen || document.querySelector('.quit')) return;
    settingsOpen = true; // keys must not reach the panes behind it
    closePopover();
    tutorial(settings.keys, () => {
        settingsOpen = false;
        settings.tutorialSeen = true;
        TutorialSeen().catch(report);
        panes.get(focused)?.focus();
    });
}

// apply puts saved settings to work at once. Panes that had the old default
// colour or label position follow the new one; those the user changed keep theirs.
async function apply(next: models.Settings) {
    const {colour, labelPosition} = settings;
    Object.assign(settings, next);
    effect = next.effect;
    document.body.classList.toggle('retro', effect);
    showCRT(next.crt);
    showLook();
    await showWallpaper(); // after the settings are saved, which it reads
    WindowSetAlwaysOnTop(next.alwaysOnTop);
    applyColour(document.documentElement, next.colour);
    await document.fonts.load(`${next.fontSize}px "${next.font}"`).catch(console.error);
    for (const pane of panes.values()) {
        if (pane.colour === colour) pane.setColour(next.colour);
        if (pane.labelPosition === labelPosition) pane.setLabelPosition(next.labelPosition as Position);
        pane.setEffect(effect);
        pane.applySettings();
    }
    bindKeys();
    ticks = 0; // ask at once for what has just been turned on
    showStatus();
    // Turning the offer off also forgets what was kept for it.
    if (!next.restoreSession) {
        lastSession = '';
        await SaveSession('');
    }
}

// The layout is saved as it changes, so that it is there to offer again even
// after Recli was ended without warning. Not before the question at start has
// been answered, or the old one would be lost.
let keeping = false;
let lastSession = '';

function saveSession() {
    // A window opened on a folder leaves the saved session for the next usual one.
    if (!keeping || !settings.restoreSession || openFolder) return;
    const text = JSON.stringify(currentLayout());
    if (text === lastSession) return;
    lastSession = text;
    SaveSession(text).catch(console.error);
}

async function toggleFullscreen() {
    const full = !await WindowIsFullscreen();
    // Full screen has no title bar.
    document.body.classList.toggle('fullscreen', full);
    if (full) WindowFullscreen();
    else WindowUnfullscreen();
}

// What a key can be bound to, by the names used in the settings file.
const commands: Record<string, () => void> = {
    splitRight: () => run('splitRight', focused),
    splitDown: () => run('splitDown', focused),
    focusLeft: () => move('left'),
    focusRight: () => move('right'),
    focusUp: () => move('up'),
    focusDown: () => move('down'),
    wider: () => grow('row', 1),
    narrower: () => grow('row', -1),
    taller: () => grow('column', 1),
    shorter: () => grow('column', -1),
    rename: () => panes.get(focused)?.rename(),
    zoom: () => run('zoom', focused),
    popout: () => run('popout', focused),
    fontBigger: () => panes.get(focused)?.zoomText(1),
    fontSmaller: () => panes.get(focused)?.zoomText(-1),
    fontReset: () => panes.get(focused)?.zoomText(0),
    close: () => run('close', focused),
    fullscreen: () => toggleFullscreen().catch(report),
    history: openHistory,
    find: () => panes.get(focused)?.find(),
    broadcast: toggleBroadcast,
    palette: openPalette,
};

let bindings: [Chord, () => void][] = [];
let unusable: string[] = [];

function bindKeys() {
    bindings = [];
    unusable = [];
    for (const [name, keys] of Object.entries(settings.keys)) {
        if (keys === '') continue; // turned off
        const chord = parse(keys);
        if (chord && Object.hasOwn(commands, name)) bindings.push([chord, commands[name]]);
        else unusable.push(`${name}: "${keys}"`);
    }
}
bindKeys();

function shortcut(event: KeyboardEvent): (() => void) | undefined {
    // While a list, a label or the settings are in use, keys belong to them.
    const target = event.target as Element;
    if (settingsOpen || document.querySelector('.quit') || target.closest('.popover, .panel, input[type="text"], input:not([type])')) return undefined;
    return bindings.find(([chord]) => matches(chord, event))?.[1];
}

// Ctrl+A is for what is in a text box, or for the shell, which a terminal reads
// from a box of its own. Elsewhere it would select the whole window.
window.addEventListener('keydown', event => {
    if (event.ctrlKey && event.code === 'KeyA' && !(event.target as Element).closest('input, textarea')) {
        event.preventDefault();
    }
});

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
    if (pane) shellExited(pane);
});

// A pane's own window was closed from the taskbar or by keys.
EventsOn('popout-close', (id: number) => bringBack(id));

// The loading screen from index.html goes once the window's look is ready.
function dismissSplash() {
    const splash = document.getElementById('splash');
    if (!splash) return;
    splash.classList.add('gone');
    setTimeout(() => splash.remove(), 200);
}

// The window's X was pressed.
EventsOn('close-requested', () => {
    CloseAsked().catch(console.error);
    saveSession();
    confirmQuit().catch(report);
});

// Looking quietly: being offline, or nothing published yet, is not worth saying.
const lookQuietly = async () => {
    if (updatable && (await Preferences()).settings.checkUpdates) await findUpdate();
};
lookQuietly().catch(console.warn);
setInterval(() => lookQuietly().catch(console.warn), 24 * 60 * 60 * 1000);

// Commands from before, for the suggestions; the oldest go in first.
if (settings.history) {
    History().then(records => {
        for (const record of records.reverse()) {
            if (record.kind === 'command') remember(record.shell, record.command ?? '');
        }
    }).catch(console.warn);
}

showWallpaper().catch(console.error);

if (problem) report(problem);
else if (unusable.length) report(`Key bindings not understood in the settings file: ${unusable.join(', ')}`);

// The gaps between panes follow the default colour.
applyColour(document.documentElement, settings.colour);
document.body.classList.toggle('retro', effect);
showCRT(settings.crt);
showLook();
// Full screen has no title bar.
if (settings.launchMode === 'fullscreen') document.body.classList.add('fullscreen');
// The terminal measures its character cells once, so the font must be ready.
await document.fonts.load(`${settings.fontSize}px "${settings.font}"`).catch(console.error);
dismissSplash();

// freshLayout is one pane with the shell and colour chosen last.
function freshLayout(): Node {
    const first = createPane({
        shell: (startShell || settings.shell) as Shell,
        colour: settings.colour,
        labelPosition: settings.labelPosition as Position,
    });
    if (openFolder) first.startIn(openFolder);
    return {pane: first.id};
}

// previousLayout offers the saved session. Programs that were running are gone,
// so only the panes, their labels and their folders come back.
async function previousLayout(): Promise<Node | undefined> {
    // An administrator window has a saved session of its own.
    if (!settings.restoreSession || openFolder) return undefined;
    const saved = session.parse(await LoadSession());
    const fresh = {shell: settings.shell, colour: settings.colour, folder: settings.startFolder || home};
    if (!saved || !session.worthRestoring(saved, fresh)) return undefined;
    const count = session.saved(saved).length;
    const wanted = await ask({
        title: 'Restore last session?',
        text: `${count === 1 ? '1 pane' : `${count} panes`}, with labels and folders. ` +
            'Programs that were running are not started again.',
        action: 'Restore',
        refuse: 'Start fresh',
        ready: true,
        fields: [],
        submit: async () => '',
    });
    if (!wanted) return undefined;
    return restorePanes(saved);
}

root = await previousLayout() ?? freshLayout();
focused = layoutPanes(root)[0];
render();
for (const id of layoutPanes(root)) panes.get(id)!.open();
panes.get(focused)!.focus();
new ResizeObserver(render).observe(workspace);
keeping = true;
setInterval(() => tick().catch(console.warn), 1000);
setInterval(saveSession, 2000);
if (!settings.tutorialSeen) showTutorial();
