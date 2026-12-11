// The history screen: what ran, where and when.

import {tip} from './tooltip';
import {forget} from './suggest';
import {ClearHistory, History} from '../wailsjs/go/app/App';
import {ClipboardSetText} from '../wailsjs/runtime/runtime';
import {button, closePopover, make, textField, toast} from './ui';
import type {history} from '../wailsjs/go/models';

const SHOWN = 500; // rows drawn at once; searching reaches the rest

const shellNames: Record<string, string> = {powershell: 'PowerShell', cmd: 'Command Prompt', gitbash: 'Git Bash', wsl: 'WSL'};

const events: Record<string, string> = {
    opened: 'Terminal opened',
    closed: 'Terminal closed',
    exited: 'Shell ended',
    ended: 'Closed with Recli',
};

function duration(seconds = 0): string {
    if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
    if (seconds < 60) return `${seconds.toFixed(1)} s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ${Math.floor(seconds % 60)}s`;
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function when(time: string): string {
    const date = new Date(time);
    const two = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ` +
        `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

const who = (r: history.Record) => r.label || `Pane ${r.pane}`;

export function historyDialog(options: {recording: boolean; closed(): void}) {
    closePopover();
    let records: history.Record[] = [];

    const overlay = make('div', 'settings history');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'History');
    const box = make('div', 'box');
    const search = make('input');
    Object.assign(search, {type: 'text', placeholder: 'Search commands, labels and folders', spellcheck: false});
    search.setAttribute('aria-label', 'Search');
    const only = make('input');
    only.type = 'checkbox';
    only.setAttribute('aria-label', 'Commands only');
    const filter = make('label', 'only');
    filter.append(only, make('span', '', 'Commands only'));
    const bar = make('div', 'row');
    bar.append(textField(search, 'search'), filter);
    const list = make('div', 'content entries');
    const message = make('p', 'message');
    message.setAttribute('role', 'status');
    const footer = make('div', 'footer');
    const clear = button('plain', 'Clear history');
    const done = button('primary', 'Close');
    footer.append(clear, done);
    box.append(make('h1', '', 'History'), bar, list, message, footer);
    overlay.append(box);

    const entry = (r: history.Record) => {
        const command = r.kind === 'command';
        const row = command ? button('entry') : make('div', 'entry event');
        const icon = make('span', 'icon shell-icon');
        icon.dataset.shell = r.shell;
        tip(icon, shellNames[r.shell] ?? r.shell);
        const head = make('div', 'head');
        head.append(make('span', 'when', when(r.time)), icon, make('span', 'who', who(r)));
        if (r.admin) head.append(make('span', 'tag', 'administrator'));
        if (r.failed) head.append(make('span', 'tag failed', r.exitCode ? `failed (${r.exitCode})` : 'failed'));
        const details = [r.folder, r.seconds ? `${command ? 'took' : 'open for'} ${duration(r.seconds)}` : ''];
        row.append(head, make('div', 'what', command ? r.command : events[r.kind] ?? r.kind),
            make('div', 'details', details.filter(Boolean).join('  ·  ')));
        if (command) {
            tip(row, 'Click to copy this command');
            row.addEventListener('click', async () => {
                if (await ClipboardSetText(r.command!)) toast('Command copied', overlay);
            });
        }
        return row;
    };

    const show = () => {
        const wanted = search.value.trim().toLowerCase();
        const found = records.filter(r => (!only.checked || r.kind === 'command') &&
            (!wanted || [r.command, who(r), r.folder].some(v => v?.toLowerCase().includes(wanted))));
        list.replaceChildren(...found.slice(0, SHOWN).map(entry));
        list.scrollTop = 0;
        if (!found.length) {
            list.append(make('p', 'empty', records.length ? 'Nothing matches.' : 'Nothing has been recorded yet.'));
        }
        const more = found.length > SHOWN ? `, the newest ${SHOWN} shown` : '';
        message.textContent = `${found.length} entries${more}.` + (options.recording ? '' : ' Recording is off.');
    };

    const close = () => {
        overlay.remove();
        options.closed();
    };
    search.addEventListener('input', show);
    only.addEventListener('change', show);
    done.addEventListener('click', close);
    // The second press does it, so one slip does not lose the history.
    clear.addEventListener('click', async () => {
        if (clear.textContent === 'Clear history') {
            clear.textContent = 'Press again to clear';
            return;
        }
        try {
            await ClearHistory();
            forget(); // nor is anything suggested from it
            records = [];
            show();
        } catch (error) {
            message.textContent = `Not cleared: ${error}`;
        }
        clear.textContent = 'Clear history';
    });
    clear.addEventListener('blur', () => clear.textContent = 'Clear history');
    overlay.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
        } else if (event.key === 'Tab') {
            // Keep the keyboard inside the dialog.
            const all = Array.from(box.querySelectorAll<HTMLElement>('button, input'));
            const next = all.indexOf(document.activeElement as HTMLElement) + (event.shiftKey ? -1 : 1);
            event.preventDefault();
            all[(next + all.length) % all.length].focus();
        }
    });

    document.body.append(overlay);
    search.focus();
    History().then(read => {
        records = read;
        show();
    }).catch(error => message.textContent = `The history could not be read: ${error}`);
}
