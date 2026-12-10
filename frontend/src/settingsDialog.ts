// The settings screen. Nothing changes until Save.

import {format} from './keys';
import {editPassword} from './password';
import {presets, swatch} from './theme';
import {button, closePopover, colorField, make, selectField} from './ui';
import {AutoStart, HasClosePassword, SetAutoStart} from '../wailsjs/go/main/App';
import type {settings} from '../wailsjs/go/models';

type Settings = settings.Settings;

const terminalFonts = ['VT323', 'Cascadia Mono', 'Cascadia Code', 'Consolas', 'Courier New', 'Lucida Console'];

const actions: [string, string][] = [
    ['splitRight', 'Split right'],
    ['splitDown', 'Split down'],
    ['focusLeft', 'Focus left'],
    ['focusRight', 'Focus right'],
    ['focusUp', 'Focus up'],
    ['focusDown', 'Focus down'],
    ['rename', 'Rename label'],
    ['zoom', 'Zoom pane'],
    ['popout', 'Move to new window / merge'],
    ['close', 'Close pane'],
    ['fullscreen', 'Full screen'],
    ['history', 'History'],
];

export function settingsDialog(options: {
    current: Settings;
    problem: string; // what is wrong with the file, if anything
    defaults(): Promise<Settings>;
    save(next: Settings): Promise<void>;
    closed(): void;
}) {
    let draft: Settings = structuredClone(options.current);
    // Starting with Windows is kept by Windows, not in the settings file.
    let startAtSignIn = false;
    let startedAtSignIn = false;

    const overlay = make('div', 'settings');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Settings');
    const box = make('div', 'box');
    const content = make('div', 'content');
    const message = make('p', 'message');
    message.setAttribute('role', 'status');
    if (options.problem) message.textContent = `${options.problem}. Saving replaces the file.`;
    const footer = make('div', 'footer');
    const reset = button('plain', 'Reset to defaults');
    const cancel = button('plain', 'Cancel');
    const save = button('primary', 'Save');
    footer.append(reset, cancel, save);
    box.append(make('h1', '', 'Settings'), content, message, footer);
    overlay.append(box);

    const close = () => {
        closePopover();
        overlay.remove();
        options.closed();
    };

    const section = (title: string) => content.append(make('h2', '', title));
    const row = (name: string, ...controls: HTMLElement[]) => {
        const line = make('div', 'row');
        line.append(make('span', 'name', name), ...controls);
        content.append(line);
    };
    const toggle = (name: string, key: 'confirmClose' | 'copyOnSelect' | 'effect' | 'crt' | 'history' | 'restoreSession' | 'banner') => {
        const input = make('input');
        input.type = 'checkbox';
        input.checked = draft[key];
        input.setAttribute('aria-label', name);
        input.addEventListener('change', () => draft[key] = input.checked);
        row(name, input);
    };

    // The password is saved as soon as it is entered, not by Save.
    const passwordRow = () => {
        const set = button('plain', 'Set password…');
        const remove = button('plain', 'Remove…');
        const show = async () => {
            const has = await HasClosePassword();
            set.textContent = has ? 'Change…' : 'Set password…';
            remove.hidden = !has;
        };
        const edit = async (removing: boolean) => {
            const done = await editPassword(removing);
            await show();
            if (done) message.textContent = done;
            (remove.hidden ? set : removing ? remove : set).focus();
        };
        set.addEventListener('click', () => edit(false));
        remove.addEventListener('click', () => edit(true));
        remove.hidden = true;
        row('Close password', set, remove);
        show();
    };

    // A key button shows its binding; pressing it records the next key press.
    const keyRows = () => {
        const buttons = new Map<string, HTMLButtonElement>();
        const show = () => {
            for (const [action, element] of buttons) element.textContent = draft.keys[action] || 'Off';
        };
        for (const [action, name] of actions) {
            const element = button('key');
            let recording = false;
            const stop = () => {
                recording = false;
                element.classList.remove('recording');
                show();
            };
            element.addEventListener('click', () => {
                recording = true;
                element.classList.add('recording');
                element.textContent = 'Press keys…';
                message.textContent = 'Press the new keys. Backspace turns it off, Escape cancels.';
            });
            element.addEventListener('blur', stop);
            element.addEventListener('keydown', event => {
                if (!recording) return;
                // Tab still moves on, which cancels the recording.
                if (event.key === 'Tab' && !event.ctrlKey && !event.altKey) return;
                event.preventDefault();
                event.stopPropagation();
                const bare = !event.ctrlKey && !event.altKey && !event.shiftKey;
                if (bare && event.key === 'Escape') {
                    message.textContent = '';
                    stop();
                    return;
                }
                const binding = bare && event.key === 'Backspace' ? '' : format(event);
                if (binding === undefined) {
                    if (!['Control', 'Alt', 'Shift'].includes(event.key)) {
                        message.textContent = 'Use Ctrl or Alt with that key, or an F key.';
                    }
                    return;
                }
                message.textContent = '';
                // One key press can only do one thing.
                for (const [other, title] of actions) {
                    if (binding && other !== action && draft.keys[other]?.toLowerCase() === binding.toLowerCase()) {
                        draft.keys[other] = '';
                        message.textContent = `${title} had ${binding}, so it is now off.`;
                    }
                }
                draft.keys[action] = binding;
                stop();
            });
            buttons.set(action, element);
            row(name, element);
        }
        show();
    };

    const render = () => {
        content.replaceChildren();

        section('General');
        row('Shell at start', selectField(
            [{value: 'powershell', label: 'PowerShell'}, {value: 'cmd', label: 'Command Prompt'}],
            draft.shell, value => draft.shell = value).element);
        const start = make('input');
        start.type = 'checkbox';
        start.checked = startAtSignIn;
        start.setAttribute('aria-label', 'Start with Windows');
        start.addEventListener('change', () => startAtSignIn = start.checked);
        row('Start with Windows', start);
        toggle('Ask before closing', 'confirmClose');
        passwordRow();
        toggle('Copy highlighted text', 'copyOnSelect');
        toggle('Keep command history', 'history');
        toggle('Offer to restore session', 'restoreSession');
        toggle('Banner in new terminals', 'banner');

        section('Appearance');
        const fonts = terminalFonts.includes(draft.font) ? terminalFonts : [...terminalFonts, draft.font];
        row('Font', selectField(
            fonts.map(name => ({value: name, label: name, font: name})),
            draft.font, value => draft.font = value).element);
        const size = make('input');
        Object.assign(size, {type: 'range', min: '8', max: '72', value: String(draft.fontSize), ariaLabel: 'Font size'});
        const shown = make('output', '', String(draft.fontSize));
        size.addEventListener('input', () => {
            draft.fontSize = Number(size.value);
            shown.textContent = size.value;
        });
        row('Font size', size, shown);

        const colours = [
            ...Object.entries(presets).map(([value, preset]) => ({value, label: preset.name})),
            {value: 'custom', label: 'Custom'},
        ];
        const named = () => (Object.hasOwn(presets, draft.colour) ? draft.colour : 'custom');
        const list = selectField(colours, named(), value => {
            draft.colour = value === 'custom' ? swatch(draft.colour) : value;
            picker.set(swatch(draft.colour));
        });
        const picker = colorField(swatch(draft.colour), value => {
            draft.colour = value;
            list.set('custom');
        }, () => {});
        row('Colour', list.element, picker.element);
        toggle('Retro effect', 'effect');
        toggle('CRT screen', 'crt');
        row('Label position', selectField(
            [{value: 'left', label: 'Top left'}, {value: 'center', label: 'Top centre'}, {value: 'right', label: 'Top right'}],
            draft.labelPosition, value => draft.labelPosition = value).element);

        section('Keys');
        keyRows();
    };

    reset.addEventListener('click', async () => {
        draft = await options.defaults();
        message.textContent = 'Defaults shown. Save to keep them.';
        render();
    });
    cancel.addEventListener('click', close);
    save.addEventListener('click', async () => {
        try {
            await options.save(draft);
            if (startAtSignIn !== startedAtSignIn) await SetAutoStart(startAtSignIn);
            close();
        } catch (error) {
            message.textContent = `Not saved: ${error}`;
        }
    });
    overlay.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
        } else if (event.key === 'Tab') {
            // Keep the keyboard inside the dialog.
            const all = Array.from(box.querySelectorAll<HTMLElement>('button:not([hidden]), input'));
            const next = all.indexOf(document.activeElement as HTMLElement) + (event.shiftKey ? -1 : 1);
            event.preventDefault();
            all[(next + all.length) % all.length].focus();
        }
    });

    render();
    document.body.append(overlay);
    save.focus();
    AutoStart().then(on => {
        startAtSignIn = startedAtSignIn = on;
        render();
    }).catch(error => message.textContent = String(error));
}
