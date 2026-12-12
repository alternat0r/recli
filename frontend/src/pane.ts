// One pane: a title bar, an optional label and a terminal with its own shell.

import {tip} from './tooltip';
import {Terminal} from '@xterm/xterm';
import {Animator, type Mode, isReply} from './animate';
import {Colorizer} from './colorize';
import {room} from './cramped';
import {bang} from './gunfire';
import {Gunner} from './shoot';
import {StatusBar} from './status';
import {isCharacter} from './statusText';
import {readReport} from './report';
import {aiPanel} from './aiPanel';
import {ai} from '../wailsjs/go/models';
import {completion, instructions, invocation, recent, shade} from './assistant';
import {pieces} from './paths';
import {remember, rest, typedOn} from './suggest';
import {FitAddon} from '@xterm/addon-fit';
import {SearchAddon} from '@xterm/addon-search';
import {FindBar} from './findBar';

import {AskAIInShell, BeginAI, StopAI, InstallShell, Shells, FindPaths, OpenPath, Close, Describe, RecordCommand, Resize, Start, Write} from '../wailsjs/go/app/App';
import {BrowserOpenURL, ClipboardGetText, ClipboardSetText} from '../wailsjs/runtime/runtime';
import {labelPanel, type Position} from './labelPanel';
import {cycleSeconds, emptyLabels, MAX_LENGTH, textOn} from './labelStyle';
import {arrange, nearest, places, preset, snap} from './labelDrag';
import {findLinks, pasteWarning} from './paste';
import type {SavedPane} from './session';
import {applyColour, presets, swatch, terminalTheme} from './theme';
import type {settings as models} from '../wailsjs/go/models';
import {button, closePopover, colorField, counter, make, menu, textField, toast} from './ui';

export type Shell = 'powershell' | 'cmd' | 'gitbash' | 'wsl';

// Set once at start: whether this window runs as administrator, and which
// shells this computer has.
export const host = {admin: false, windowsBuild: 0, shells: ['powershell', 'cmd'] as Shell[],
    // What an administrator has allowed the AI in this window, if it is one.
    adminAI: {allowed: false, url: '', model: '', screen: false}};

// An administrator window goes by what was allowed there, not by the settings.
export const aiOn = (settings: PaneSettings) => host.admin ? host.adminAI.allowed : settings.aiEnabled;
const aiScreen = (settings: PaneSettings) => host.admin ? host.adminAI.screen : settings.aiScreen;
// The shells that are not part of Windows.
const installable: Shell[] = ['gitbash', 'wsl'];
export const shellNames: Record<Shell, string> = {powershell: 'PowerShell', cmd: 'Command Prompt', gitbash: 'Git Bash', wsl: 'WSL'};
export type {Position};
export type Action = 'splitRight' | 'splitDown' | 'zoom' | 'popout' | 'close';

const buttons: [Action, string, string][] = [
    ['splitRight', '◫', 'Split right'],
    ['splitDown', '⊟', 'Split down'],
    ['zoom', '⛶', 'Zoom'],
    ['popout', '⧉', 'Move to a new window'],
    ['close', '✕', 'Close pane'],
];

// A pane reads the settings as they are at the moment, so changes apply at once.
export type PaneSettings = models.Settings;

// How a new pane starts out.
export interface PaneLook {
    shell: Shell;
    colour: string;
    labelPosition: Position;
}

// What a pane asks of the window.
export interface PaneEvents {
    action(action: Action): void;
    shell(shell: Shell): void;
    openAsAdministrator(shell: Shell): void;
    colour(colour: string): void;
    typed(): void; // a character was typed in this pane
    input(data: string): void; // something was sent to this pane's shell
    broadcasting(): boolean;
    toggleBroadcast(): void;
    labelPosition(position: Position): void;
    toggleEffect(): void;
    toggleCRT(): void;
    openSettings(): void;
}

// Characters the chosen font lacks, such as box drawing in VT323, come from
// Cascadia Mono.
const LABEL_GAP = 6; // pixels between labels, as in the style sheet
const fontStack = (font: string) => `"${font.replace(/["\\]/g, '')}", "Cascadia Mono", Consolas, monospace`;

function shellIcon(shell: string) {
    const icon = make('span', 'icon shell-icon');
    icon.dataset.shell = shell;
    return icon;
}

// A short beep, made here so that there is no sound file to keep.
let audio: AudioContext | undefined;
function beep() {
    audio ??= new AudioContext();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 660;
    volume.gain.value = 0.08;
    tone.connect(volume).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.12);
}

// Addresses open only with Ctrl, as a plain click is for selecting text.
function openLink(event: MouseEvent, url: string) {
    if (event.ctrlKey && /^https?:\/\//i.test(url)) BrowserOpenURL(url);
}

function dot(colour: string) {
    const icon = make('span', 'icon dot');
    icon.style.setProperty('--swatch', colour);
    return icon;
}

// Every started shell gets a new number, so late output from an old one is ignored.
let nextSession = 0;
// Answers shown in terminals are numbered apart from those in panels.
let nextAnswer = 1_000_000;

export class Pane {
    readonly element = document.createElement('section');
    session = 0;
    running = false; // whether the shell is alive
    shell: Shell;
    colour: string;

    // The labels the user gave the pane; those without text are not shown.
    // Titles set by programs in the terminal are deliberately not used.
    private labels: ReturnType<typeof emptyLabels>;
    private editing = false; // a label's text box is open
    popped = false; // whether the pane is in a window of its own
    private held = false; // moving to a window that has no size yet
    private readonly animator: Animator;
    private readonly colorizer: Colorizer;
    // The faded rest of a command, and the text it would add.
    private readonly ghost = make('div', 'ghost');
    private offered = '';
    private unseen = false; // keys were sent that the screen does not show yet
    private zoom = 0; // added to this pane's font size, until it closes
    private readonly unzoom = button('unzoom'); // shown while zoom is not 0
    private readonly slots = new Map<Position, HTMLElement>();
    private folder = ''; // where the shell is, as it last said
    private token = ''; // what this shell's reports of commands must carry
    // A Command Prompt line that has been entered and not yet finished.
    private entered?: {command: string; at: number};
    private panel?: ReturnType<typeof labelPanel>;
    private assistant?: ReturnType<typeof aiPanel>;
    private conversation: ai.Message[] = []; // what has been said in the terminal
    private macro = ''; // the AI's name as Command Prompt was given it
    private answering = 0; // the id of the answer being printed, or 0
    private started?: () => void; // called when the shell says it is printing
    private readonly events: PaneEvents;
    private readonly labelBar = document.createElement('div');
    private readonly header = make('header');
    private readonly picker = button('shell');
    private readonly tools = new Map<Action, [HTMLButtonElement, string]>();
    private readonly body = document.createElement('div');
    private readonly gunner = new Gunner(this.body);
    private readonly searcher = new SearchAddon();
    private finder?: FindBar;
    readonly status = new StatusBar();
    typed = 0; // characters, for the status bar
    private readonly lookMenu = button('look');
    private readonly colourPicker: ReturnType<typeof colorField>;
    private effect = true;
    private readonly terminal: Terminal;
    private readonly fit = new FitAddon();
    private used = false; // something has been typed or pasted since the start
    private lettering = 0; // columns the banner needs, or 0
    private restart?: ReturnType<typeof setTimeout>;
    private readonly observer = new ResizeObserver(() => this.refit());
    // Calls to Go run concurrently, so chain them to keep keystrokes in order.
    private pending: Promise<unknown> = Promise.resolve();
    private prompt?: {button: HTMLButtonElement; dismiss(): void};

    readonly id: number;
    private readonly settings: PaneSettings;

    constructor(id: number, look: PaneLook, settings: PaneSettings, events: PaneEvents) {
        this.id = id;
        this.settings = settings;
        this.events = events;
        this.shell = look.shell;
        this.colour = look.colour;
        this.labels = emptyLabels(look.labelPosition);
        this.terminal = new Terminal(this.terminalOptions());
        this.animator = new Animator({
            write: (data, done) => this.terminal.write(data, done),
            cursorX: () => this.terminal.buffer.active.cursorX,
            cols: () => this.terminal.cols,
            fullScreen: () => this.terminal.buffer.active.type === 'alternate',
        }, () => this.outputEffect());
        this.colorizer = new Colorizer(this.terminal, () => this.settings.colorOutput);
        this.terminal.onRender(() => this.colorizer.update());
        this.ghost.hidden = true;
        this.terminal.onRender(() => this.offer());
        this.element.className = 'pane';
        this.body.className = 'terminal';

        // The shell is shown as an icon that opens the list.
        // In a normal window it also offers administrator windows.
        menu(this.picker, () => [
            ...host.shells.map(value => ({
                value, label: shellNames[value], icon: shellIcon(value), checked: value === this.shell,
            })),
            ...(host.admin ? [] : host.shells.map((value, i) => ({
                value: `admin:${value}`, label: `${shellNames[value]} as administrator…`,
                icon: make('span', 'icon shield'), separated: i === 0,
            }))),
            // Offered only here, and not to an administrator window.
            ...(host.admin ? [] : installable.filter(value => !host.shells.includes(value)).map((value, i) => ({
                value: `install:${value}`, label: `Install ${shellNames[value]}…`, icon: shellIcon(value),
                separated: i === 0,
            }))),
        ], value => {
            if (value.startsWith('install:')) {
                this.install(value.slice(8) as Shell, events).catch(console.error);
                return;
            }
            const [admin, shell] = value.startsWith('admin:') ? [true, value.slice(6)] : [false, value];
            if (!admin) {
                this.changeShell(shell as Shell, events);
                return;
            }
            events.openAsAdministrator(shell as Shell);
            this.focus();
        });
        this.showShell();

        const header = this.header;
        // Clicking the bar itself puts the keyboard back in this pane's terminal.
        header.addEventListener('mousedown', event => {
            if ((event.target as Element).closest('button')) return;
            event.preventDefault();
            this.focus();
        });
        header.addEventListener('dblclick', event => {
            // A new label while there is room, and otherwise the first.
            const free = this.labels.findIndex(label => !label.text);
            if (!(event.target as Element).closest('button')) this.rename(Math.max(0, free));
        });

        tip(this.lookMenu, 'Colour, label, effects and settings');
        menu(this.lookMenu, () => [
            ...Object.entries(presets).map(([value, preset]) => ({
                value, label: preset.name, icon: dot(swatch(value)), checked: value === this.colour,
            })),
            {value: 'label', label: 'Label…', separated: true},
            {value: 'find', label: 'Find…'},
            ...(this.popped ? [] : [{value: 'broadcast', label: 'Type into all terminals', checked: events.broadcasting()}]),
            {value: 'effect', label: 'Retro effect', checked: this.effect},
            {value: 'crt', label: 'CRT screen', checked: document.body.classList.contains('crt')},
            // Settings open in the main window, so are offered only there.
            ...(this.popped ? [] : [{value: 'settings', label: 'Settings…', separated: true}]),
        ], value => {
            if (value === 'label') {
                this.editLabel();
                return;
            }
            if (value === 'broadcast') {
                events.toggleBroadcast();
                this.focus();
                return;
            }
            if (value === 'find') {
                this.find();
                return;
            }
            if (value === 'settings') {
                events.openSettings();
                return;
            }
            if (value === 'effect') events.toggleEffect();
            else if (value === 'crt') events.toggleCRT();
            else {
                this.chooseColour(value);
            }
            this.focus();
        });

        this.colourPicker = colorField(swatch(this.colour), colour => this.setColour(colour), colour => {
            events.colour(colour);
            this.focus();
        });
        tip(this.colourPicker.element, 'Pick any colour for this pane');
        header.append(this.picker);
        if (host.admin) {
            const badge = make('span', 'badge');
            tip(badge, 'Running as administrator');
            // A narrow pane keeps the shield and drops the word.
            badge.append(make('span', 'icon shield'), make('span', 'word', 'Administrator'));
            header.append(badge);
        }
        header.append(this.colourPicker.element, this.lookMenu);
        for (const [action, glyph, title] of buttons) {
            const tool = button('tool', glyph);
            tool.dataset.action = action;
            tool.addEventListener('click', () => events.action(action));
            this.tools.set(action, [tool, title]);
            header.append(tool);
        }
        this.showHints();

        this.labelBar.className = 'label-bar';
        for (const place of ['left', 'center', 'right'] as const) {
            const slot = make('div', `slot ${place}`);
            this.slots.set(place, slot);
            this.labelBar.append(slot);
        }
        this.showLabels();

        this.unzoom.addEventListener('click', () => {
            this.zoomText(0);
            this.focus();
        });
        this.showZoom();
        this.element.append(header, this.labelBar, this.body, this.unzoom, this.status.element);
        this.setColour(this.colour);
    }

    // open draws the terminal and starts the shell. The element must be on the page.
    open() {
        this.terminal.loadAddon(this.fit);
        this.terminal.loadAddon(this.searcher);
        this.terminal.open(this.body);
        this.refit();
        this.setUpLinks();
        this.setUpPaths();
        this.setUpInput();
        this.terminal.parser.registerOscHandler(9, data => this.folderReport(data));
        this.terminal.parser.registerOscHandler(7777, data => this.commandReport(data));
        this.terminal.onKey(({key, domEvent}) => {
            this.shoot(key);
            if (!isCharacter(domEvent)) return;
            this.typed++;
            this.events.typed();
        });
        this.terminal.onData(data => {
            if (!isReply(data)) this.used = true;
            this.animator.typed(data);
            this.unseen = true;
            // While an answer is printing, these stop it and are not the shell's.
            if (this.answering && (data === '\x03' || data === '\x1b')) {
                StopAI(this.answering).catch(console.error);
                this.answering = 0;
                return;
            }
            if (data === '\r' && this.mayBeForAI()) {
                this.enterForAI();
                return;
            }
            if (data === '\r' && this.shell === 'cmd' && this.running) this.noteEntered();
            const session = this.session;
            this.send(() => Write(session, data));
            this.events.input(data);
        });
        this.terminal.onResize(({cols, rows}) => {
            this.animator.flush(); // stand-ins would be left where lines moved
            const session = this.session;
            this.send(() => Resize(session, cols, rows));
            this.keepLetteringWhole();
        });
        this.setUpCopy();
        this.observer.observe(this.body);
        this.start();
    }

    // start launches the shell, replacing one that is running.
    start() {
        this.prompt?.dismiss();
        this.closePanel();
        this.stop();
        const session = this.session = ++nextSession;
        const {cols, rows} = this.terminal;
        this.animator.clear();
        this.terminal.reset();
        this.running = true;
        this.conversation = [];
        this.macro = this.settings.aiName;
        this.token = crypto.randomUUID();
        this.used = false;
        this.lettering = 0;
        const launch = {
            id: session, pane: this.id, label: this.labelText(), shell: this.shell,
            folder: this.folder || this.settings.startFolder, token: this.token, cols, rows,
        };
        this.send(() => Start(launch).then(width => {
            if (this.session !== session) return;
            this.lettering = width;
            this.keepLetteringWhole(); // it may have been made narrower meanwhile
        }).catch(error => {
            this.running = false;
            this.terminal.write(`Could not start the shell: ${error}\r\n`);
        }));
    }

    // A pane made too narrow for its banner's lettering would show it broken up.
    // One nothing has been typed in loses nothing by starting again without it.
    private keepLetteringWhole() {
        clearTimeout(this.restart);
        const narrow = () => this.running && !this.used && this.terminal.cols < this.lettering;
        // Not until the size has settled, as a divider being dragged does not.
        if (narrow()) this.restart = setTimeout(() => narrow() && this.start(), 400);
    }

    // ask shows a question over this pane. It resolves with the answer, or null
    // if the question was dropped. safe is the answer that has the keyboard first.
    ask(question: string, answers: string[], safe: number): Promise<string | null> {
        this.prompt?.dismiss();
        this.closePanel();
        return new Promise(resolve => {
            const overlay = document.createElement('div');
            overlay.className = 'prompt';
            overlay.setAttribute('role', 'alertdialog');
            const box = document.createElement('div');
            const text = document.createElement('p');
            text.textContent = question;
            box.append(text);
            overlay.append(box);

            const finish = (answer: string | null) => {
                const hadFocus = overlay.contains(this.element.ownerDocument.activeElement);
                this.prompt = undefined;
                overlay.remove();
                if (hadFocus) this.terminal.focus();
                resolve(answer);
            };
            const choices = answers.map(answer => {
                const button = document.createElement('button');
                button.textContent = answer;
                button.addEventListener('click', () => finish(answer));
                box.append(button);
                return button;
            });
            overlay.addEventListener('keydown', event => {
                const step = {ArrowLeft: -1, ArrowRight: 1, Tab: event.shiftKey ? -1 : 1}[event.key];
                if (event.key === 'Escape') finish(null);
                else if (step) {
                    const at = choices.indexOf(this.element.ownerDocument.activeElement as HTMLButtonElement);
                    choices[(at + step + choices.length) % choices.length].focus();
                } else return;
                event.preventDefault();
            });

            this.prompt = {button: choices[safe], dismiss: () => finish(null)};
            this.element.append(overlay);
            // Never take the keyboard from another pane, or from the settings.
            if (this.element.classList.contains('focused') && !document.querySelector('.settings')) {
                choices[safe].focus();
            }
        });
    }

    // notice writes a line of Recli's own into the terminal.
    notice(text: string) {
        this.animator.flush();
        this.terminal.write(`\r\n${text}\r\n`);
    }

    focus() {
        if (this.prompt) this.prompt.button.focus();
        else if (this.panel) this.panel.focus();
        else if (this.assistant) this.assistant.focus();
        else this.terminal.focus();
    }

    // labelPosition is where the first label goes, which new panes copy.
    get labelPosition(): Position {
        return this.labels[0].position;
    }

    // editLabel opens the panel for one label's text and style.
    editLabel(at = 0) {
        if (this.prompt || this.panel || this.editing) return;
        const which = {at, of: this.labels.length, choose: (next: number) => {
            this.closePanel();
            this.editLabel(next);
        }};
        this.panel = labelPanel(this.labels[at], which, swatch(this.colour), values => {
            const moved = at === 0 && values.position !== this.labelPosition;
            // The panel does not slide labels: choosing a position there ends that.
            const {at: _, ...chosen} = values;
            const before = this.labels[at];
            this.labels[at] = chosen.position === before.position ? {...chosen, at: before.at} : chosen;
            this.showLabels();
            this.describe();
            if (moved) this.events.labelPosition(values.position);
        }, () => {
            this.closePanel();
            this.focus();
        });
        this.element.append(this.panel.element);
        this.panel.focus();
    }

    private closePanel() {
        if (this.panel) closePopover();
        this.panel?.element.remove();
        this.panel = undefined;
    }

    // setColour recolours this pane only: terminal, label and title bar.
    setColour(colour: string) {
        this.colour = colour;
        const shades = terminalTheme(colour, this.settings.scheme, this.settings.colorOutput);
        // Over a wallpaper the terminal has no background of its own: the pane's
        // lets the picture through.
        this.terminal.options.theme = this.settings.wallpaper === 'none'
            ? shades : {...shades, background: `${shades.background}00`};
        if (!this.settings.colorOutput) this.colorizer.clear();
        applyColour(this.element, colour);
        // A named scheme brings its own screen colour.
        if (this.settings.scheme !== 'phosphor') this.element.style.setProperty('--screen', shades.background);
        this.showLook();
    }

    // setPopped changes the title bar to suit a window of its own, where there
    // is nothing to split or zoom.
    setPopped(popped: boolean) {
        this.popped = popped;
        this.element.classList.toggle('popped', popped);
        const [tool] = this.tools.get('popout')!;
        tool.textContent = popped ? '↩' : '⧉';
        this.tools.set('popout', [tool, popped ? 'Merge back into the main window' : 'Move to a new window']);
        this.showHints();
    }

    // hold keeps the terminal's size while it moves. A window still opening is
    // tiny, and shrinking to fit it would throw away what is on the screen.
    hold() {
        this.held = true;
    }

    // attach tells the terminal which window it is now in, so that it draws and
    // listens there.
    attach() {
        this.terminal.open(this.body);
        this.held = false;
        this.refit();
        this.terminal.refresh(0, this.terminal.rows - 1);
    }

    // setEffect keeps the menu's tick right. The effect covers the whole window.
    setEffect(effect: boolean) {
        this.effect = effect;
    }

    setLabelPosition(position: Position) {
        // Labels not yet used move out of its way.
        const spare = emptyLabels(position);
        this.labels = this.labels.map((label, i) =>
            (i === 0 ? {...label, position, at: undefined} : label.text ? label : spare[i]));
        this.showLabels();
    }

    // applySettings takes up changed settings without restarting the shell.
    // currentFolder is where the shell last said it was.
    get currentFolder(): string {
        return this.folder;
    }

    applySettings() {
        Object.assign(this.terminal.options, this.terminalOptions());
        this.setColour(this.colour);
        this.showZoom();
        this.showHints();
        this.refit();
    }

    private terminalOptions() {
        const s = this.settings;
        return {
            allowProposedApi: true, // for the colouring
            // Windows' console redraws its own screen after a resize. Told so, the
            // terminal rearranges its lines in a way that loses fewer of them.
            windowsPty: {backend: 'conpty' as const, buildNumber: host.windowsBuild},
            allowTransparency: true, // for the wallpaper
            fontFamily: fontStack(s.font),
            fontSize: Math.min(96, Math.max(6, s.fontSize + this.zoom)),
            fontWeight: s.fontWeight as 400,
            fontWeightBold: Math.min(900, s.fontWeight + 300) as 700,
            lineHeight: s.lineHeight,
            letterSpacing: s.letterSpacing,
            cursorStyle: s.cursorStyle as 'block',
            cursorBlink: s.cursorBlink,
            scrollback: s.scrollback,
            scrollOnUserInput: s.scrollOnInput,
            wordSeparator: s.wordSeparators,
            drawBoldTextInBrightColors: s.brightBold,
            minimumContrastRatio: s.highContrast ? 4.5 : 1,
            // Links that programs mark as such open the same way as addresses.
            linkHandler: {activate: openLink},
        };
    }

    // chooseColour sets the colour of this pane, and of new ones.
    chooseColour(colour: string) {
        this.setColour(colour);
        this.events.colour(colour);
    }

    // zoomText makes this pane's text bigger or smaller; 0 puts it back.
    zoomText(step: number) {
        this.zoom = step === 0 ? 0 : this.terminalOptions().fontSize + step - this.settings.fontSize;
        this.terminal.options.fontSize = this.terminalOptions().fontSize;
        this.showZoom();
        this.refit();
    }

    // showZoom offers the way back while the text is bigger or smaller than set.
    private showZoom() {
        this.unzoom.hidden = this.zoom === 0;
        const percent = Math.round(100 * (this.settings.fontSize + this.zoom) / this.settings.fontSize);
        this.unzoom.textContent = `${percent}% ↺`;
    }

    // Files and folders open with Ctrl as addresses do. Only those that are
    // really there are marked.
    private setUpPaths() {
        this.terminal.registerLinkProvider({
            provideLinks: (row, found) => {
                const line = this.settings.openLinks && this.terminal.buffer.active.getLine(row - 1)?.translateToString(true);
                const wanted = line ? pieces(line) : [];
                if (!wanted.length) {
                    found(undefined);
                    return;
                }
                const folder = this.folder;
                FindPaths(folder, wanted.map(piece => piece.text)).then(names => {
                    let end = 0; // one piece may lie inside another
                    found(wanted.flatMap(({at}, i) => {
                        const text = names[i];
                        if (!text || at < end) return [];
                        end = at + text.length;
                        return [{
                            text,
                            range: {start: {x: at + 1, y: row}, end: {x: at + text.length, y: row}},
                            activate: (event: MouseEvent) => {
                                if (event.ctrlKey) OpenPath(folder, text).catch(error => toast(`Not opened: ${error}`, this.element));
                            },
                        }];
                    }));
                }).catch(() => found(undefined));
            },
        });
    }

    private setUpLinks() {
        this.terminal.registerLinkProvider({
            provideLinks: (row, found) => {
                const line = this.settings.openLinks && this.terminal.buffer.active.getLine(row - 1)?.translateToString(true);
                found(line ? findLinks(line).map(({at, url}) => ({
                    text: url,
                    range: {start: {x: at + 1, y: row}, end: {x: at + url.length, y: row}},
                    activate: openLink,
                })) : undefined);
            },
        });
    }

    // paste sends text to the shell, asking first when it could do harm.
    private async paste(text: string) {
        if (!text) return;
        const question = pasteWarning(text, this.settings);
        if (question && await this.ask(question, ['Paste', 'Cancel'], 1) !== 'Paste') return;
        this.terminal.paste(text);
        this.focus();
    }

    private setUpInput() {
        // Ahead of the terminal, so that it does not also paste.
        this.body.addEventListener('paste', event => {
            event.preventDefault();
            event.stopPropagation();
            this.paste(event.clipboardData?.getData('text/plain') ?? '').catch(console.error);
        }, true);
        this.body.addEventListener('wheel', event => {
            if (!event.ctrlKey) return;
            event.preventDefault();
            event.stopPropagation();
            this.zoomText(event.deltaY < 0 ? 1 : -1);
        }, {capture: true, passive: false});
        this.terminal.onBell(() => {
            const {bell} = this.settings;
            if (bell === 'sound' || bell === 'both') beep();
            if (bell === 'visual' || bell === 'both') {
                this.element.classList.add('bell');
                setTimeout(() => this.element.classList.remove('bell'), 150);
            }
        });
        this.element.addEventListener('mouseenter', event => {
            if (!this.settings.focusFollowsMouse || event.buttons !== 0) return;
            // Only from a terminal, never out of a text box, list or dialog.
            const page = this.element.ownerDocument;
            const active = page.activeElement;
            if (active === page.body || active?.classList.contains('xterm-helper-textarea')) this.focus();
        });
    }

    private showHints() {
        const {keys} = this.settings;
        tip(this.header, 'Double-click to label this pane', keys.rename);
        for (const [action, [tool, title]] of this.tools) tip(tool, title, keys[action]);
        tip(this.unzoom, 'Reset text size', keys.fontReset);
    }

    // state is what is kept about the pane for the next start.
    state(): SavedPane {
        const {shell, colour, labelPosition, folder} = this;
        return {shell, colour, labelPosition, labels: this.labels.map(label => ({...label})), folder};
    }

    // startIn names the folder for the first shell. Call before open.
    startIn(folder: string) {
        this.folder = folder;
    }

    // restore takes on a saved label and folder. Call before open.
    restore(saved: SavedPane) {
        this.labels = saved.labels.map(label => ({...label}));
        this.folder = saved.folder;
        this.showLabels();
    }

    private describe() {
        const session = this.session;
        if (session) this.send(() => Describe(session, this.labelText(), this.folder));
    }

    // Both shells say which folder they are in before each prompt, as "9;<path>".
    private folderReport(data: string): boolean {
        if (!data.startsWith('9;')) return false;
        this.finishEntered();
        const folder = data.slice(2).replace(/^"|"$/g, '');
        if (folder !== this.folder) {
            this.folder = folder;
            this.describe();
        }
        return true;
    }

    // PowerShell and Bash report each command that has finished. PowerShell sends
    // it all as one coded record, Bash as "b", the exit code and the coded line.
    private commandReport(data: string): boolean {
        const [token, ...parts] = data.split(';');
        if (token !== this.token || !parts[0]) return true;
        if (parts[0] === 'ai') {
            this.started?.();
            return true;
        }
        try {
            const report = readReport(parts);
            const session = this.session;
            remember(this.shell, report.command);
            this.send(() => RecordCommand(session, {...report, folder: this.folder}));
        } catch (error) {
            console.error(error);
        }
        return true;
    }

    // Command Prompt reports no commands, so the line is read off the screen: it
    // is one if it starts with the prompt, "folder>".
    private noteEntered() {
        const buffer = this.terminal.buffer.active;
        let row = buffer.baseY + buffer.cursorY;
        while (row > 0 && buffer.getLine(row)?.isWrapped) row--;
        let line = '';
        do {
            line += buffer.getLine(row)?.translateToString(false) ?? '';
        } while (buffer.getLine(++row)?.isWrapped);
        const prompt = `${this.folder}>`;
        const command = line.trimEnd().slice(prompt.length);
        if (!this.folder || !line.startsWith(prompt) || !command.trim()) return;
        this.entered = {command, at: Date.now()};
        remember(this.shell, command);
    }

    // finishEntered records the Command Prompt line, once the prompt is back or
    // the shell is gone.
    private finishEntered() {
        const entered = this.entered;
        if (!entered) return;
        this.entered = undefined;
        const session = this.session;
        const record = {
            command: entered.command, folder: this.folder, started: new Date(entered.at).toISOString(),
            seconds: (Date.now() - entered.at) / 1000, failed: false, exitCode: 0,
        };
        this.send(() => RecordCommand(session, record));
    }

    // A line that starts with the AI's name is not the shell's to run. Only one
    // at a shell's own prompt is read, so programs in the shell get theirs.
    private mayBeForAI() {
        // Where it is off for an administrator, asking still says why.
        return this.running && (this.settings.aiEnabled || aiOn(this.settings)) &&
            typedOn(this.shell, this.terminal.buffer.active).startsWith('@');
    }

    // enterForAI holds Enter back until the screen shows all that was typed, and
    // then gives the line to the AI or, if it is not for it, to the shell.
    private enterForAI() {
        const session = this.session;
        this.send(async () => {
            await new Promise(done => setTimeout(done, 150));
            if (session !== this.session) return;
            const typed = typedOn(this.shell, this.terminal.buffer.active);
            const question = invocation(this.settings.aiName, typed);
            if (question === undefined) {
                if (this.shell === 'cmd') this.noteEntered();
                await Write(session, '\r');
                this.events.input('\r');
                return;
            }
            // The key that empties the line: Ctrl+U for Bash, Escape for the rest.
            const clear = this.shell === 'gitbash' || this.shell === 'wsl' ? '\x15' : '\x1b';
            this.events.input(clear); // panes typed into together only drop the line
            // Command Prompt knows the name it started with, and no other.
            const known = this.shell !== 'cmd' || this.macro.toLowerCase() === this.settings.aiName.toLowerCase();
            if (question && known && await this.printAnswer(session, question)) return;
            await Write(session, clear);
            this.askAI(question);
        });
    }

    // printAnswer has the shell print the answer under the question. false if
    // the shell does not take it up, as one started inside another would not.
    private async printAnswer(session: number, question: string): Promise<boolean> {
        const context = this.aiContext();
        // Command Prompt is given the name alone, which is a macro there, so that
        // the question is never read as commands. The line is then drawn again.
        const line = this.shell === 'cmd' ? this.cursorLine() : '';
        try {
            await BeginAI(session);
        } catch {
            return false;
        }
        const taken = new Promise<boolean>(done => {
            this.started = () => done(true);
            setTimeout(() => done(false), this.shell === 'cmd' ? 5000 : 2000); // a program to start
        });
        if (this.shell !== 'cmd') {
            await Write(session, '\x1b[24;7~'); // Ctrl+Alt+F12, which the PowerShell and Bash hooks bind
        } else if (!await this.enterName(session)) {
            this.started = undefined;
            return false;
        }
        const started = await taken;
        this.started = undefined;
        if (!started) return false;

        const id = this.answering = ++nextAnswer;
        const {background, foreground} = this.terminal.options.theme!;
        const asked = new ai.Message({role: 'user', content: question});
        const messages = [new ai.Message({role: 'system', content: context.instructions}), ...this.conversation, asked];
        // Not awaited: keys typed meanwhile must still be sent in their turn.
        AskAIInShell(id, session, shade(background!, foreground!), line, messages).then(said => {
            if (said && session === this.session) {
                this.conversation = [...this.conversation, asked, new ai.Message({role: 'assistant', content: said})].slice(-12);
            }
        }).catch(console.error).finally(() => {
            if (this.answering === id) this.answering = 0;
        });
        return true;
    }

    // enterName replaces the line in Command Prompt with the AI's name and enters
    // it. Enter is pressed only once the screen shows that nothing else is left,
    // so that no part of a question can ever be run.
    private async enterName(session: number): Promise<boolean> {
        const shows = async (text: string) => {
            for (let tries = 0; tries < 50 && session === this.session; tries++) {
                await new Promise(done => setTimeout(done, 20));
                if (typedOn(this.shell, this.terminal.buffer.active) === text) return true;
            }
            return false;
        };
        await Write(session, '\x1b'); // by itself, or it is read as Alt with the next key
        if (!await shows('')) return false;
        await Write(session, `@${this.macro}`);
        if (!await shows(`@${this.macro}`)) return false;
        await Write(session, '\r');
        return true;
    }

    // cursorLine is the whole line the cursor is on, prompt and all.
    private cursorLine(): string {
        const buffer = this.terminal.buffer.active;
        let row = buffer.baseY + buffer.cursorY;
        let text = buffer.getLine(row)?.translateToString(true) ?? '';
        while (row > 0 && buffer.getLine(row)?.isWrapped) text = (buffer.getLine(--row)?.translateToString(false) ?? '') + text;
        return text;
    }

    // askAI opens the AI's panel, and asks it the question if there is one.
    askAI(question = '') {
        if (this.prompt || this.panel) return;
        if (!this.assistant) {
            this.assistant = aiPanel({
                name: this.settings.aiName,
                context: () => this.aiContext(),
                close: () => {
                    this.assistant = undefined;
                    this.focus();
                },
            });
            this.element.append(this.assistant.element);
        }
        this.assistant.focus();
        if (question) this.assistant.send(question).catch(console.error);
    }

    // aiContext is what goes with a question: the end of the terminal's text only
    // if the user has allowed that.
    private aiContext() {
        const name = this.settings.aiName;
        if (!aiScreen(this.settings)) {
            return {
                instructions: instructions(name, shellNames[this.shell]),
                note: 'Sent your words only. To let it see errors, turn on Settings → AI → Send screen text.',
            };
        }
        const buffer = this.terminal.buffer.active;
        const lines: string[] = [];
        for (let row = 0; row < buffer.length; row++) {
            const line = buffer.getLine(row);
            const text = line?.translateToString(false) ?? '';
            if (line?.isWrapped && lines.length) lines[lines.length - 1] += text;
            else lines.push(text);
        }
        const text = recent(lines);
        return {
            instructions: instructions(name, shellNames[this.shell], {folder: this.folder, text}),
            note: `Sent with the folder and the last ${text ? text.split('\n').length : 0} lines of this terminal.`,
        };
    }

    // shoot fires at the cursor, if the typing effect asks for it.
    private shoot(key: string) {
        if (this.settings.typingEffect !== 'shooting') return;
        const screen = this.terminal.element?.querySelector<HTMLElement>('.xterm-screen');
        if (!screen) return;
        const buffer = this.terminal.buffer.active;
        const cell = screen.getBoundingClientRect();
        const body = this.body.getBoundingClientRect();
        const x = cell.left - body.left + (buffer.cursorX + 0.5) * cell.width / this.terminal.cols;
        const y = cell.top - body.top + (buffer.cursorY + 0.5) * cell.height / this.terminal.rows;
        const heavy = key === '\r';
        this.gunner.fire(x, y, this.terminal.options.fontSize! / 18, heavy);
        if (this.settings.typingSound) bang(this.settings.typingVolume, heavy);
    }

    // offer shows after the cursor the rest of the AI's name, or else the rest of
    // a command from the history.
    private offer() {
        this.unseen = false;
        const buffer = this.terminal.buffer.active;
        const screen = this.terminal.element?.querySelector<HTMLElement>('.xterm-screen');
        const row = buffer.baseY + buffer.cursorY - buffer.viewportY;
        const typed = this.running && screen && row < this.terminal.rows ? typedOn(this.shell, buffer) : '';
        this.offered = (aiOn(this.settings) && completion(this.settings.aiName, typed)) ||
            (this.settings.suggestions ? rest(this.shell, typed) : '');
        this.ghost.hidden = !this.offered;
        if (!this.offered || !screen) return;

        if (this.ghost.parentElement !== screen) screen.append(this.ghost);
        const width = screen.clientWidth / this.terminal.cols;
        const height = screen.clientHeight / this.terminal.rows;
        const style = this.ghost.style;
        style.left = `${buffer.cursorX * width}px`;
        style.top = `${row * height}px`;
        style.height = style.lineHeight = `${height}px`;
        style.fontFamily = this.terminal.options.fontFamily!;
        style.fontSize = `${this.terminal.options.fontSize}px`;
        // One box a character, so each sits in a cell as the terminal's text does.
        this.ghost.replaceChildren(...Array.from(this.offered).slice(0, this.terminal.cols - buffer.cursorX).map(c => {
            const cell = make('span', '', c);
            cell.style.width = `${width}px`;
            return cell;
        }));
    }

    // takes is true for a key that accepts what is offered: Tab, or Right or End,
    // which have nothing else to do at the end of a line. The shell has Tab the
    // rest of the time.
    private takes(event: KeyboardEvent): boolean {
        const plain = !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
        return plain && !this.unseen && this.offered !== '' && ['Tab', 'ArrowRight', 'End'].includes(event.key);
    }

    // rename puts a text box where a label goes. Enter or clicking away keeps
    // the text, Escape drops it, and an empty box removes the label.
    rename(at = 0) {
        if (this.editing || this.panel) return;
        this.editing = true;
        const label = this.labels[at];
        const input = document.createElement('input');
        input.value = label.text;
        input.placeholder = `Label ${at + 1}`;
        input.maxLength = MAX_LENGTH;
        input.spellcheck = false;
        input.setAttribute('aria-label', `Label ${at + 1}`);
        const field = textField(input, 'tag', counter(input).element);
        this.showLabels(at);
        this.slots.get(label.position)!.append(field);
        input.select();

        let done = false;
        const finish = (keep: boolean) => {
            if (done) return;
            done = true;
            this.editing = false;
            if (keep) {
                this.labels[at] = {...this.labels[at], text: input.value.trim()};
                this.describe();
            }
            field.remove();
            this.showLabels();
        };
        input.addEventListener('keydown', event => {
            if (event.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
            event.preventDefault();
            finish(event.key === 'Enter');
            this.focus();
        });
        input.addEventListener('blur', () => finish(true));
    }

    write(data: Uint8Array) {
        this.animator.push(data);
    }

    // Timers all but stop in a window that is not showing, so nothing is
    // animated there.
    private outputEffect(): Mode {
        const hidden = this.element.ownerDocument.visibilityState === 'hidden';
        return hidden ? 'off' : this.settings.outputEffect as Mode;
    }

    dispose() {
        this.prompt?.dismiss();
        this.assistant?.close();
        closePopover();
        this.stop();
        clearTimeout(this.restart);
        this.observer.disconnect();
        this.animator.clear();
        this.gunner.stop();
        this.terminal.dispose();
        this.element.remove();
    }

    // install offers to put in a shell this computer lacks, or switches to it if
    // it has been installed since Recli started.
    private async install(chosen: Shell, events: PaneEvents) {
        host.shells = await Shells() as Shell[];
        if (host.shells.includes(chosen)) {
            await this.changeShell(chosen, events);
            return;
        }
        const answer = await this.ask(chosen === 'wsl'
            ? 'WSL has no Linux installed. Install Ubuntu? Windows may ask you to agree and to restart.'
            : 'Git Bash is not installed. Install Git for Windows? Windows may ask you to agree.',
        ['Install', 'Cancel'], 1);
        if (answer === 'Install') {
            try {
                toast(await InstallShell(chosen) === 'page'
                    ? 'Opened the download page'
                    : 'Installing in the new window. Then choose it here again.', this.element);
            } catch (error) {
                toast(String(error), this.element);
            }
        }
        this.focus();
    }

    private async changeShell(chosen: Shell, events: PaneEvents) {
        if (chosen === this.shell) {
            this.focus();
            return;
        }
        if (this.settings.confirmClose && this.running) {
            const answer = await this.ask(
                `Switch to ${shellNames[chosen]}? What is running in this pane will end.`,
                ['Switch', 'Cancel'], 1);
            if (answer !== 'Switch') return;
        }
        this.shell = chosen;
        this.showShell();
        events.shell(chosen);
        this.start();
        this.focus();
    }

    private showShell() {
        this.picker.dataset.shell = this.shell;
        tip(this.picker, `${shellNames[this.shell]}. Click to change the shell.`);
    }

    // title names the pane's window.
    title() {
        return this.labelText() || shellNames[this.shell];
    }

    private labelText() {
        return this.labels.map(label => label.text).filter(Boolean).join(' · ');
    }

    // showLabels draws the labels, leaving out one that is being renamed. They
    // sit in three slots until one has been dragged; then each is placed by gaps
    // that share out the spare width.
    private showLabels(renaming = -1) {
        this.labelBar.querySelectorAll('.label, .gap').forEach(element => element.remove());
        const free = renaming < 0 && this.labels.some(label => label.text && label.at !== undefined);
        this.labelBar.classList.toggle('free', free);
        const drawn: {element: HTMLElement; place: number}[] = [];
        let shown = renaming >= 0 ? 1 : 0;
        this.labels.forEach((label, at) => {
            if (!label.text || at === renaming) return;
            shown++;
            const {font, background, animation, speed} = label;
            const element = make('span', 'label');
            // A marquee scrolls its text, so the text sits in a box of its own.
            if (animation === 'marquee') {
                const rolling = make('span', 'rolling', label.text);
                rolling.style.animationDuration = `${cycleSeconds(animation, speed)}s`;
                element.append(rolling);
            } else {
                element.textContent = label.text;
            }
            element.dataset.label = String(at);
            tip(element, 'Drag to move, double-click to rename, right-click to change its style');
            element.addEventListener('mousedown', event => event.preventDefault()); // the keyboard stays put
            element.addEventListener('pointerdown', event => this.drag(event, at));
            element.addEventListener('dblclick', () => this.rename(at));
            element.addEventListener('contextmenu', event => {
                event.preventDefault();
                this.editLabel(at);
            });
            Object.assign(element.style, {
                fontFamily: `"${font}", "Cascadia Mono", monospace`,
                background,
                color: background && textOn(background),
                borderColor: background,
                animationDuration: `${cycleSeconds(animation, speed)}s`,
            });
            element.classList.toggle('filled', background !== '');
            if (animation !== 'none') element.classList.add(animation);
            if (free) drawn.push({element, place: label.at ?? preset[label.position]});
            else this.slots.get(label.position)!.append(element);
        });
        this.labelBar.hidden = shown === 0;
        // One label has the whole width; several share it.
        this.labelBar.classList.toggle('single', shown === 1 && !free);
        if (!free) return;
        let last = 0;
        const gap = (share: number, between: boolean) => {
            const element = make('span', between ? 'gap between' : 'gap');
            element.style.flexGrow = String(Math.max(0, share) * 1000);
            this.labelBar.append(element);
        };
        drawn.sort((a, b) => a.place - b.place).forEach(({element, place}, i) => {
            gap(place - last, i > 0);
            this.labelBar.append(element);
            last = place;
        });
        gap(1 - last, false);
    }

    // drag slides a label along the bar while the button is held.
    private drag(down: PointerEvent, dragged: number) {
        if (down.button !== 0) return;
        const view = this.element.ownerDocument.defaultView!; // a pane may be in a window of its own
        const bar = this.labelBar.getBoundingClientRect();
        const style = view.getComputedStyle(this.labelBar);
        const origin = bar.left + parseFloat(style.paddingLeft);
        const room = bar.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const shown = Array.from(this.labelBar.querySelectorAll<HTMLElement>('.label'));
        const which = shown.map(element => Number(element.dataset.label));
        const boxes = shown.map(element => element.getBoundingClientRect());
        const widths = boxes.map(box => box.width);
        const start = boxes.map(box => box.left - origin);
        const own = which.indexOf(dragged);
        let moved = false;

        const move = (event: PointerEvent) => {
            const by = event.clientX - down.clientX;
            if (!moved && Math.abs(by) < 4) return; // a click, not a drag
            moved = true;
            const wanted = [...start];
            wanted[own] = snap(start[own] + by, widths[own], room);
            const lefts = arrange(widths, wanted, room, LABEL_GAP, {index: own, rightwards: by > 0});
            places(widths, lefts, room, LABEL_GAP).forEach((place, i) => {
                const position = nearest((lefts[i] + widths[i] / 2) / room);
                this.labels[which[i]] = {...this.labels[which[i]], at: place, position};
            });
            this.showLabels();
        };
        const up = () => {
            view.removeEventListener('pointermove', move);
            view.removeEventListener('pointerup', up);
            view.removeEventListener('pointercancel', up);
        };
        view.addEventListener('pointermove', move);
        view.addEventListener('pointerup', up);
        view.addEventListener('pointercancel', up);
    }

    private showLook() {
        this.colourPicker.set(swatch(this.colour));
    }

    private stop() {
        const session = this.session;
        this.running = false;
        this.finishEntered();
        if (session) this.send(() => Close(session));
    }

    private send(call: () => Promise<unknown>) {
        this.pending = this.pending.then(call).catch(console.error);
    }

    // receive sends the shell what was typed in another terminal. One that is
    // asking something, or has no shell, takes nothing.
    receive(data: string) {
        if (!this.running || this.prompt) return;
        this.used = true;
        const session = this.session;
        this.send(() => Write(session, data));
    }

    // find opens the box for looking through the terminal and its scrollback.
    find() {
        if (!this.finder) {
            this.finder = new FindBar(this.searcher, () => {
                this.finder = undefined;
                this.focus();
            });
            this.body.append(this.finder.element);
        }
        this.finder.open(this.terminal.getSelection());
    }

    // roomFor gives the columns and rows a new pane like this one would have in
    // this many pixels. It has no labels, and the set text size.
    roomFor(width: number, height: number) {
        const screen = this.body.querySelector<HTMLElement>('.xterm-screen')!;
        const scale = this.settings.fontSize / this.terminal.options.fontSize!;
        return room({width, height}, {
            width: this.element.offsetWidth - this.body.offsetWidth + (this.settings.scrollbar ? 14 : 0),
            height: this.element.offsetHeight - this.body.offsetHeight - this.labelBar.offsetHeight,
        }, {
            width: screen.offsetWidth / this.terminal.cols * scale,
            height: screen.offsetHeight / this.terminal.rows * scale,
        });
    }

    refit() {
        // A pane hidden by zoom has no size to fit.
        if (this.body.offsetParent && !this.held) this.fit.fit();
    }

    private setUpCopy() {
        const copy = () => {
            ClipboardSetText(this.terminal.getSelection()).catch(console.error);
            this.terminal.clearSelection();
        };
        // Ctrl+C copies when text is selected, and otherwise interrupts as usual.
        // Ctrl+Shift+C only copies.
        this.terminal.attachCustomKeyEventHandler(event => {
            if (this.takes(event)) {
                event.preventDefault();
                if (event.type === 'keydown') this.terminal.input(this.offered);
                return false;
            }
            // Left to the browser, Ctrl+V pastes here, where it can be checked.
            // Sent to the shell, the shell would read the clipboard for itself.
            if (event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'v') return false;
            if (event.type !== 'keydown' || !event.ctrlKey || event.altKey || event.key.toLowerCase() !== 'c') return true;
            if (this.terminal.hasSelection()) copy();
            else if (!event.shiftKey) return true;
            event.preventDefault();
            return false;
        });
        // Highlighting text copies it. Wait for the button to come up, even outside
        // the pane, and then for the terminal to finish the selection.
        this.body.addEventListener('mousedown', event => {
            if (!this.settings.copyOnSelect || event.button !== 0) return;
            this.element.ownerDocument.defaultView!.addEventListener('mouseup', () => setTimeout(() => {
                // The highlight stays, to show what was copied.
                const text = this.terminal.getSelection();
                if (!text) return;
                ClipboardSetText(text).then(copied => {
                    if (!copied) return;
                    // The size as UTF-8, so a letter outside English may count for more than one.
                    const bytes = new TextEncoder().encode(text).length;
                    toast(`Copied ${bytes} ${bytes === 1 ? 'byte' : 'bytes'} to clipboard`, this.element);
                }).catch(console.error);
            }), {once: true, capture: true});
        });
        // Right-click copies a selection, and otherwise pastes.
        this.body.addEventListener('contextmenu', event => {
            event.preventDefault();
            if (this.terminal.hasSelection()) copy();
            else if (this.settings.rightClickPaste) {
                ClipboardGetText().then(text => this.paste(text)).catch(console.error);
            }
        });
    }
}
