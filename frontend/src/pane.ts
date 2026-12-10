// One pane: a title bar and a terminal connected to its own shell.

import {Terminal} from '@xterm/xterm';
import {FitAddon} from '@xterm/addon-fit';

import {Close, Resize, Start, Write} from '../wailsjs/go/main/App';
import {ClipboardSetText} from '../wailsjs/runtime/runtime';
import {colourNames, theme, type Colour, type Look} from './theme';

export type Shell = 'powershell' | 'cmd';
const shellNames: Record<Shell, string> = {powershell: 'PowerShell', cmd: 'Command Prompt'};
export type LookChange = {colour: Colour} | {toggleEffect: true};
export type Action = 'split-right' | 'split-down' | 'zoom' | 'close';

const buttons: [Action, string, string][] = [
    ['split-right', '◫', 'Split right (Alt+Shift+Plus)'],
    ['split-down', '⊟', 'Split down (Alt+Shift+Minus)'],
    ['zoom', '⛶', 'Zoom (Alt+Shift+Z)'],
    ['close', '✕', 'Close pane (Ctrl+Shift+W)'],
];

// Every started shell gets a new number, so late output from an old one is ignored.
let nextSession = 0;

export class Pane {
    readonly element = document.createElement('section');
    session = 0;
    shell: Shell;

    // The name the user gave the pane. Empty means the label follows the shell.
    // Titles set by programs in the terminal are deliberately not used.
    private name = '';
    private readonly label = document.createElement('span');
    private readonly picker = document.createElement('select');
    private readonly body = document.createElement('div');
    private readonly lookMenu = document.createElement('select');
    private readonly terminal = new Terminal({
        // VT323 has no box-drawing characters; those come from Cascadia Mono.
        fontFamily: 'VT323, "Cascadia Mono", Consolas, monospace',
        fontSize: 20,
        cursorBlink: true,
    });
    private readonly fit = new FitAddon();
    private readonly observer = new ResizeObserver(() => this.refit());
    // Calls to Go run concurrently, so chain them to keep keystrokes in order.
    private pending: Promise<unknown> = Promise.resolve();

    readonly id: number;

    constructor(
        id: number,
        shell: Shell,
        onAction: (action: Action) => void,
        onShell: (shell: Shell) => void,
        onLook: (change: LookChange) => void,
    ) {
        this.id = id;
        this.shell = shell;
        this.element.className = 'pane';
        this.body.className = 'terminal';

        this.picker.title = 'Changing the shell ends the one running in this pane';
        for (const [value, text] of Object.entries(shellNames)) this.picker.add(new Option(text, value));
        this.picker.value = shell;
        this.picker.addEventListener('change', () => {
            this.shell = this.picker.value as Shell;
            onShell(this.shell);
            this.showLabel();
            this.start();
            this.focus();
        });

        const header = document.createElement('header');
        this.label.className = 'label';
        this.label.title = 'Double-click or press F2 to rename';
        this.label.addEventListener('dblclick', () => this.rename());
        this.showLabel();
        // Clicking the bar itself puts the keyboard back in this pane's terminal.
        header.addEventListener('mousedown', event => {
            if ((event.target as Element).closest('select, button, input')) return;
            event.preventDefault();
            this.focus();
        });
        header.append(this.label, this.picker);

        this.lookMenu.className = 'look';
        this.lookMenu.title = 'Colour and retro effect, for all panes';
        this.lookMenu.addEventListener('change', () => {
            const value = this.lookMenu.value;
            onLook(value === 'effect' ? {toggleEffect: true} : {colour: value as Colour});
            this.focus();
        });
        header.append(this.lookMenu);
        for (const [action, glyph, title] of buttons) {
            const button = document.createElement('button');
            button.textContent = glyph;
            button.title = title;
            button.dataset.action = action;
            button.addEventListener('click', () => onAction(action));
            header.append(button);
        }
        this.element.append(header, this.body);
    }

    // open draws the terminal and starts the shell. The element must be on the page.
    open() {
        this.terminal.loadAddon(this.fit);
        this.terminal.open(this.body);
        this.refit();
        this.terminal.onData(data => {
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

    // setLook recolours the terminal and keeps this pane's menu in step.
    setLook(look: Look) {
        this.terminal.options.theme = theme(look.colour);
        this.lookMenu.replaceChildren(
            ...Object.entries(colourNames).map(([value, name]) => new Option(name, value)),
            new Option(look.effect ? 'Turn retro effect off' : 'Turn retro effect on', 'effect'),
        );
        this.lookMenu.value = look.colour;
    }

    focus() {
        this.terminal.focus();
    }

    // rename swaps the label for a text box. Enter or clicking away keeps the
    // new name, Escape drops it, and an empty name restores the shell name.
    rename() {
        if (!this.label.isConnected) return; // already renaming
        const input = document.createElement('input');
        const before = this.label.textContent!;
        input.value = before;
        input.maxLength = 40;
        input.spellcheck = false;
        this.label.replaceWith(input);
        input.select();

        let done = false;
        const finish = (keep: boolean) => {
            if (done) return;
            done = true;
            // Accepting the name unchanged must not stop it following the shell.
            if (keep && input.value !== before) this.name = input.value.trim();
            this.showLabel();
            input.replaceWith(this.label);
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
        this.stop();
        this.observer.disconnect();
        this.terminal.dispose();
        this.element.remove();
    }

    private showLabel() {
        this.label.textContent = this.name || shellNames[this.shell];
    }

    private start() {
        this.stop();
        const session = this.session = ++nextSession;
        const {cols, rows} = this.terminal;
        this.terminal.reset();
        this.send(() => Start(session, this.shell, cols, rows).catch(error => {
            this.terminal.write(`Could not start the shell: ${error}\r\n`);
        }));
    }

    private stop() {
        const session = this.session;
        if (session) this.send(() => Close(session));
    }

    private send(call: () => Promise<unknown>) {
        this.pending = this.pending.then(call).catch(console.error);
    }

    private refit() {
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
        // Right-click on a selection copies it.
        this.body.addEventListener('contextmenu', event => {
            if (!this.terminal.hasSelection()) return;
            event.preventDefault();
            copy();
        });
    }
}
