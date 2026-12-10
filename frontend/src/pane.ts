// One pane: a title bar, an optional label and a terminal with its own shell.

import {Terminal} from '@xterm/xterm';
import {FitAddon} from '@xterm/addon-fit';

import {Close, Resize, Start, Write} from '../wailsjs/go/main/App';
import {ClipboardSetText} from '../wailsjs/runtime/runtime';
import {labelPanel, type Position} from './labelPanel';
import {plainLabel, textOn} from './labelStyle';
import {applyColour, presets, swatch, theme} from './theme';

export type Shell = 'powershell' | 'cmd';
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
    colour(colour: string): void;
    labelPosition(position: Position): void;
    toggleEffect(): void;
    editSettings(): void;
}

const keyHint = (keys: string | undefined) => (keys ? ` (${keys})` : '');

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
    private style = plainLabel();
    private panel?: ReturnType<typeof labelPanel>;
    private readonly events: PaneEvents;
    private readonly labelBar = document.createElement('div');
    private readonly label = document.createElement('span');
    private readonly shellIcon = document.createElement('span');
    private readonly picker = document.createElement('select');
    private readonly body = document.createElement('div');
    private readonly lookMenu = document.createElement('select');
    private readonly colourPicker = document.createElement('input');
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
            // Characters the chosen font lacks, such as box drawing in VT323,
            // come from Cascadia Mono.
            fontFamily: `"${settings.font.replace(/["\\]/g, '')}", "Cascadia Mono", Consolas, monospace`,
            fontSize: settings.fontSize,
            cursorBlink: true,
        });
        this.element.className = 'pane';
        this.body.className = 'terminal';

        // The shell is shown as an icon, with an invisible list over it.
        this.shellIcon.className = 'shell';
        for (const [value, text] of Object.entries(shellNames)) this.picker.add(new Option(text, value));
        this.picker.value = this.shell;
        this.picker.addEventListener('change', () => this.changeShell(events));
        this.shellIcon.append(this.picker);
        this.showShell();

        const header = document.createElement('header');
        header.title = 'Double-click to label this pane' + keyHint(settings.keys.rename);
        // Clicking the bar itself puts the keyboard back in this pane's terminal.
        header.addEventListener('mousedown', event => {
            if ((event.target as Element).closest('select, button, input')) return;
            event.preventDefault();
            this.focus();
        });
        header.addEventListener('dblclick', event => {
            if (!(event.target as Element).closest('select, button, input')) this.rename();
        });
        header.append(this.shellIcon);

        this.lookMenu.className = 'look';
        this.lookMenu.title = 'Label, colour, retro effect and settings';
        this.lookMenu.addEventListener('change', () => {
            const value = this.lookMenu.value;
            this.showLook(); // put the menu back on the current colour
            if (value === 'label') {
                this.editLabel();
                return;
            }
            if (value === 'effect') events.toggleEffect();
            else if (value === 'settings') events.editSettings();
            else {
                this.setColour(value);
                events.colour(value);
            }
            this.focus();
        });

        this.colourPicker.type = 'color';
        this.colourPicker.title = 'Pick any colour for this pane';
        // "input" previews while picking; "change" is the final choice.
        this.colourPicker.addEventListener('input', () => this.setColour(this.colourPicker.value));
        this.colourPicker.addEventListener('change', () => {
            events.colour(this.colour);
            this.focus();
        });
        header.append(this.colourPicker, this.lookMenu);
        for (const [action, glyph, title] of buttons) {
            const button = document.createElement('button');
            button.textContent = glyph;
            button.title = title + keyHint(settings.keys[action]);
            button.addEventListener('click', () => events.action(action));
            header.append(button);
        }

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

    // start launches the shell, replacing one that is running.
    start() {
        this.prompt?.dismiss();
        this.closePanel();
        this.stop();
        const session = this.session = ++nextSession;
        const {cols, rows} = this.terminal;
        this.terminal.reset();
        this.running = true;
        this.send(() => Start(session, this.shell, cols, rows).catch(error => {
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
            // Never take the keyboard from another pane the user is typing in.
            if (this.element.classList.contains('focused')) choices[safe].focus();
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
            if (moved) this.events.labelPosition(position);
        }, () => {
            this.closePanel();
            this.focus();
        });
        this.element.append(this.panel.element);
        this.panel.focus();
    }

    private closePanel() {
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

    // setEffect updates the menu text. The effect itself covers the whole window.
    setEffect(effect: boolean) {
        this.effect = effect;
        this.showLook();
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
        this.label.replaceWith(input);
        this.labelBar.hidden = false;
        input.select();

        let done = false;
        const finish = (keep: boolean) => {
            if (done) return;
            done = true;
            if (keep) this.name = input.value.trim();
            input.replaceWith(this.label);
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
        this.stop();
        this.observer.disconnect();
        this.terminal.dispose();
        this.element.remove();
    }

    private async changeShell(events: PaneEvents) {
        const chosen = this.picker.value as Shell;
        if (this.settings.confirmClose && this.running) {
            this.picker.value = this.shell; // unchanged until confirmed
            const answer = await this.ask(
                `Switch to ${shellNames[chosen]}? What is running in this pane will end.`,
                ['Switch', 'Cancel'], 1);
            if (answer !== 'Switch') return;
            this.picker.value = chosen;
        }
        this.shell = chosen;
        this.showShell();
        events.shell(chosen);
        this.start();
        this.focus();
    }

    private showShell() {
        this.shellIcon.dataset.shell = this.shell;
        this.picker.title = `${shellNames[this.shell]}. Click to change the shell.`;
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
        const options = Object.entries(presets).map(([value, preset]) => new Option(preset.name, value));
        if (!Object.hasOwn(presets, this.colour)) options.push(new Option('Custom', this.colour));
        options.push(
            new Option('Label…', 'label'),
            new Option(this.effect ? 'Turn retro effect off' : 'Turn retro effect on', 'effect'),
            new Option('Edit settings…', 'settings'),
        );
        this.lookMenu.replaceChildren(...options);
        this.lookMenu.value = this.colour;
        this.colourPicker.value = swatch(this.colour);
    }

    private stop() {
        const session = this.session;
        this.running = false;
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
        // Highlighting text copies it. Wait for the button to come up, even outside
        // the pane, and then for the terminal to finish the selection.
        this.body.addEventListener('mousedown', event => {
            if (!this.settings.copyOnSelect || event.button !== 0) return;
            window.addEventListener('mouseup', () => setTimeout(() => {
                // The highlight stays, to show what was copied.
                const text = this.terminal.getSelection();
                if (text) ClipboardSetText(text).catch(console.error);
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
