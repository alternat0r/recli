// The command palette: one box to find and run any action.

import {search, type Command} from './paletteSearch';
import {button, closePopover, make, textField} from './ui';

export function commandPalette(commands: Command[], closed: () => void) {
    closePopover();
    const overlay = make('div', 'settings palette');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Command palette');
    const box = make('div', 'box');
    const input = make('input');
    Object.assign(input, {type: 'text', placeholder: 'Type a command', spellcheck: false});
    input.setAttribute('aria-label', 'Command');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', 'palette-list');
    const list = make('div', 'content');
    list.id = 'palette-list';
    list.setAttribute('role', 'listbox');
    box.append(textField(input, 'search'), list);
    overlay.append(box);

    let found: Command[] = [];
    let rows: HTMLButtonElement[] = [];
    let at = 0;
    const close = () => {
        overlay.remove();
        closed();
    };
    // Closed first, so that the command finds the window as it was.
    const run = (command: Command) => {
        close();
        command.run();
    };
    const choose = (next: number) => {
        rows[at]?.setAttribute('aria-selected', 'false');
        at = (next + rows.length) % rows.length;
        const row = rows[at];
        if (!row) return;
        row.setAttribute('aria-selected', 'true');
        row.scrollIntoView({block: 'nearest'});
        input.setAttribute('aria-activedescendant', row.id);
    };
    const show = () => {
        found = search(commands, input.value);
        rows = found.map((command, i) => {
            const row = button('command');
            row.id = `command-${i}`;
            row.tabIndex = -1; // the arrows move, and the keyboard stays in the box
            row.setAttribute('role', 'option');
            row.append(make('span', 'name', command.name), make('span', 'keys', command.keys ?? ''));
            row.addEventListener('click', () => run(command));
            return row;
        });
        list.replaceChildren(...rows);
        if (!rows.length) list.append(make('p', 'empty', 'Nothing matches.'));
        at = 0;
        choose(0);
    };

    input.addEventListener('input', show);
    overlay.addEventListener('keydown', event => {
        const step = {ArrowDown: 1, ArrowUp: -1}[event.key];
        if (step && rows.length) choose(at + step);
        else if (event.key === 'Enter' && found[at]) run(found[at]);
        else if (event.key === 'Escape') close();
        else if (event.key !== 'Tab') return; // typing
        event.preventDefault();
    });
    // A click on the shade closes it.
    overlay.addEventListener('mousedown', event => {
        if (event.target === overlay) close();
    });

    document.body.append(overlay);
    show();
    input.focus();
}
