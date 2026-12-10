// One pane: a title bar, an optional label and a terminal with its own shell.

import {Terminal} from '@xterm/xterm';
import {FitAddon} from '@xterm/addon-fit';

import {Close, Describe, RecordCommand, Resize, Start, Write} from '../wailsjs/go/main/App';
import {ClipboardSetText} from '../wailsjs/runtime/runtime';
import {labelPanel, type Position} from './labelPanel';
import {plainLabel, textOn} from './labelStyle';
import type {SavedPane} from './session';
import {applyColour, presets, swatch, theme} from './theme';
import {button, closePopover, colorField, counter, make, menu, textField, toast} from './ui';

export type Shell = 'powershell' | 'cmd';

// Set once at start: whether this window runs as administrator.
export const host = {admin: false};
const shellNames: Record<Shell, string> = {powershell: 'PowerShell', cmd: 'Command Prompt'};
export type {Position};
export type Action = 'splitRight' | 'splitDown' | 'zoom' | 'close';

const buttons: [Action, string, string][] = [
    ['splitRight', '◫', 'Split right'],
    ['splitDown', '⊟', 'Split down'],
    ['zoom', '⛶', 'Zoom'],
    ['close', '✕', 'Close pane'],
];

// What a pane needs from the settings.
export interface PaneSettings {
    font: string;
    fontSize: number;
    keys: Record<string, string>;
    confirmClose: boolean;
    copyOnSelect: boolean;
}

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
    labelPosition(position: Position): void;
    toggleEffect(): void;
    toggleCRT(): void;
    openSettings(): void;
}

const keyHint = (keys: string | undefined) => (keys ? ` (${keys})` : '');

// Characters the chosen font lacks, such as box drawing in VT323, come from
// Cascadia Mono.
const fontStack = (font: string) => `"${font.replace(/["\\]/g, '')}", "Cascadia Mono", Consolas, monospace`;

function shellIcon(shell: string) {
    const icon = make('span', 'icon shell-icon');
    icon.dataset.shell = shell;
    return icon;
}

function dot(colour: string) {
    const icon = make('span', 'icon dot');
    icon.style.setProperty('--swatch', colour);
    return icon;
}

// Every started shell gets a new number, so late output from an old one is ignored.
let nextSession = 0;

export class Pane {
    readonly element = document.createElement('section');
    session = 0;
    running = false; // whether the shell is alive
    shell: Shell;
    colour: string;
    labelPosition: Position;

    // The label the user gave the pane. Empty means no label is shown.
    // Titles set by programs in the terminal are deliberately not used.
    private name = '';
    private folder = ''; // where the shell is, as it last said
    private token = ''; // what this shell's reports of commands must carry
    // A Command Prompt line that has been entered and not yet finished.
    private entered?: {command: string; at: number};
    private style = plainLabel();
    private panel?: ReturnType<typeof labelPanel>;
    private readonly events: PaneEvents;
    private readonly labelBar = document.createElement('div');
    private readonly label = document.createElement('span');
    private readonly header = make('header');
    private readonly picker = button('shell');
    private readonly tools = new Map<Action, [HTMLButtonElement, string]>();
    private readonly body = document.createElement('div');
    private readonly lookMenu = button('look');
    private readonly colourPicker: ReturnType<typeof colorField>;
    private effect = true;
    private readonly terminal: Terminal;
    private readonly fit = new FitAddon();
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
        this.labelPosition = look.labelPosition;
        this.terminal = new Terminal({
            fontFamily: fontStack(settings.font),
            fontSize: settings.fontSize,
            cursorBlink: true,
        });
        this.element.className = 'pane';
        this.body.className = 'terminal';

        // The shell is shown as an icon that opens the list.
        // In a normal window it also offers administrator windows.
        menu(this.picker, () => [
            ...Object.entries(shellNames).map(([value, label]) => ({
                value, label, icon: shellIcon(value), checked: value === this.shell,
            })),
            ...(host.admin ? [] : Object.entries(shellNames).map(([value, label], i) => ({
                value: `admin:${value}`, label: `${label} as administrator…`,
                icon: make('span', 'icon shield'), separated: i === 0,
            }))),
        ], value => {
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
            if (!(event.target as Element).closest('button')) this.rename();
        });

        this.lookMenu.title = 'Colour, label, effects and settings';
        this.lookMenu.setAttribute('aria-label', this.lookMenu.title);
        menu(this.lookMenu, () => [
            ...Object.entries(presets).map(([value, preset]) => ({
                value, label: preset.name, icon: dot(swatch(value)), checked: value === this.colour,
            })),
            {value: 'label', label: 'Label…', separated: true},
            {value: 'effect', label: 'Retro effect', checked: this.effect},
            {value: 'crt', label: 'CRT screen', checked: document.body.classList.contains('crt')},
            {value: 'settings', label: 'Settings…', separated: true},
        ], value => {
            if (value === 'label') {
                this.editLabel();
                return;
            }
            if (value === 'settings') {
                events.openSettings();
                return;
            }
            if (value === 'effect') events.toggleEffect();
            else if (value === 'crt') events.toggleCRT();
            else {
                this.setColour(value);
                events.colour(value);
            }
            this.focus();
        });

        this.colourPicker = colorField(swatch(this.colour), colour => this.setColour(colour), colour => {
            events.colour(colour);
            this.focus();
        });
        this.colourPicker.element.title = 'Pick any colour for this pane';
        this.colourPicker.element.setAttribute('aria-label', this.colourPicker.element.title);
        header.append(this.picker);
        if (host.admin) {
            const badge = make('span', 'badge');
            badge.title = 'Running as administrator';
            badge.append(make('span', 'icon shield'), 'Administrator');
            header.append(badge);
        }
        header.append(this.colourPicker.element, this.lookMenu);
        for (const [action, glyph, title] of buttons) {
            const tool = button('tool', glyph);
            tool.addEventListener('click', () => events.action(action));
            this.tools.set(action, [tool, title]);
            header.append(tool);
        }
        this.showHints();

        this.labelBar.className = 'label-bar';
        this.label.className = 'label';
        this.label.title = 'Double-click to rename, right-click to change its style';
        this.label.addEventListener('dblclick', () => this.rename());
        this.label.addEventListener('contextmenu', event => {
            event.preventDefault();
            this.editLabel();
        });
        this.labelBar.append(this.label);
        this.showLabel();

        this.element.append(header, this.labelBar, this.body);
        this.setColour(this.colour);
    }

    // open draws the terminal and starts the shell. The element must be on the page.
    open() {
        this.terminal.loadAddon(this.fit);
        this.terminal.open(this.body);
        this.refit();
        this.terminal.parser.registerOscHandler(9, data => this.folderReport(data));
        this.terminal.parser.registerOscHandler(7777, data => this.commandReport(data));
        this.terminal.onData(data => {
            if (data === '\r' && this.shell === 'cmd' && this.running) this.noteEntered();
            const session = this.session;
            this.send(() => Write(session, data));
        });
        this.terminal.onResize(({cols, rows}) => {
            const session = this.session;
            this.send(() => Resize(session, cols, rows));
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
        this.terminal.reset();
        this.running = true;
        this.token = crypto.randomUUID();
        const launch = {
            id: session, pane: this.id, label: this.name, shell: this.shell,
            folder: this.folder, token: this.token, cols, rows,
        };
        this.send(() => Start(launch).catch(error => {
            this.running = false;
            this.terminal.write(`Could not start the shell: ${error}\r\n`);
        }));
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
                const hadFocus = overlay.contains(document.activeElement);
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
                    const at = choices.indexOf(document.activeElement as HTMLButtonElement);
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

    focus() {
        if (this.prompt) this.prompt.button.focus();
        else if (this.panel) this.panel.focus();
        else this.terminal.focus();
    }

    // editLabel opens the panel for the label's text and style.
    editLabel() {
        if (this.prompt || this.panel || !this.label.isConnected) return;
        const values = {...this.style, text: this.name, position: this.labelPosition};
        this.panel = labelPanel(values, swatch(this.colour), ({text, position, ...style}) => {
            const moved = position !== this.labelPosition;
            this.name = text;
            this.labelPosition = position;
            this.style = style;
            this.showLabel();
            this.describe();
            if (moved) this.events.labelPosition(position);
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
        this.terminal.options.theme = theme(colour);
        applyColour(this.element, colour);
        this.showLook();
    }

    // setEffect keeps the menu's tick right. The effect covers the whole window.
    setEffect(effect: boolean) {
        this.effect = effect;
    }

    setLabelPosition(position: Position) {
        this.labelPosition = position;
        this.showLabel();
    }

    // applySettings takes up changed settings without restarting the shell.
    applySettings() {
        this.terminal.options.fontFamily = fontStack(this.settings.font);
        this.terminal.options.fontSize = this.settings.fontSize;
        this.showHints();
        this.refit();
    }

    private showHints() {
        const {keys} = this.settings;
        this.header.title = 'Double-click to label this pane' + keyHint(keys.rename);
        for (const [action, [tool, title]] of this.tools) tool.title = title + keyHint(keys[action]);
    }

    // state is what is kept about the pane for the next start.
    state(): SavedPane {
        const {shell, colour, labelPosition, name, style, folder} = this;
        return {shell, colour, labelPosition, name, style: {...style}, folder};
    }

    // restore takes on a saved label and folder. Call before open.
    restore(saved: SavedPane) {
        this.name = saved.name;
        this.style = {...saved.style};
        this.folder = saved.folder;
        this.showLabel();
    }

    private describe() {
        const session = this.session;
        if (session) this.send(() => Describe(session, this.name, this.folder));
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

    // PowerShell reports each command that has finished.
    private commandReport(data: string): boolean {
        const [token, encoded] = data.split(';');
        if (token !== this.token || !encoded) return true;
        try {
            const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
            const report = JSON.parse(new TextDecoder().decode(bytes));
            const session = this.session;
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

    // rename puts a text box where the label goes. Enter or clicking away keeps
    // the text, Escape drops it, and an empty box removes the label.
    rename() {
        if (!this.label.isConnected || this.panel) return; // already being edited
        const input = document.createElement('input');
        input.value = this.name;
        input.placeholder = 'Label';
        input.maxLength = 40;
        input.spellcheck = false;
        input.setAttribute('aria-label', 'Label');
        const field = textField(input, 'tag', counter(input).element);
        this.label.replaceWith(field);
        this.labelBar.hidden = false;
        input.select();

        let done = false;
        const finish = (keep: boolean) => {
            if (done) return;
            done = true;
            if (keep) {
                this.name = input.value.trim();
                this.describe();
            }
            field.replaceWith(this.label);
            this.showLabel();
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
        this.terminal.write(data);
    }

    dispose() {
        this.prompt?.dismiss();
        closePopover();
        this.stop();
        this.observer.disconnect();
        this.terminal.dispose();
        this.element.remove();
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
        this.picker.title = `${shellNames[this.shell]}. Click to change the shell.`;
        this.picker.setAttribute('aria-label', this.picker.title);
    }

    private showLabel() {
        this.label.textContent = this.name;
        this.labelBar.hidden = !this.name;
        this.labelBar.dataset.position = this.labelPosition;

        const {font, background, blink, speed} = this.style;
        Object.assign(this.label.style, {
            fontFamily: `"${font}", "Cascadia Mono", monospace`,
            background,
            color: background && textOn(background),
            borderColor: background,
            animationDuration: `${1 / speed}s`,
        });
        this.label.classList.toggle('filled', background !== '');
        this.label.classList.toggle('blink', blink);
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

    refit() {
        // A pane hidden by zoom has no size to fit.
        if (this.body.offsetParent) this.fit.fit();
    }

    private setUpCopy() {
        const copy = () => {
            ClipboardSetText(this.terminal.getSelection()).catch(console.error);
            this.terminal.clearSelection();
        };
        // Ctrl+C copies when text is selected, and otherwise interrupts as usual.
        // Ctrl+Shift+C only copies.
        this.terminal.attachCustomKeyEventHandler(event => {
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
            window.addEventListener('mouseup', () => setTimeout(() => {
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
        // Right-click on a selection copies it.
        this.body.addEventListener('contextmenu', event => {
            if (!this.terminal.hasSelection()) return;
            event.preventDefault();
            copy();
        });
    }
}
