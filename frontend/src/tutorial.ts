// A short tour for someone new: a card for each thing, with the part of the
// window it talks about lit up.

import {button, make} from './ui';

interface Step {
    title: string;
    text: string[];
    target?: string; // what to light up
}

function steps(keys: Record<string, string>): Step[] {
    // A key the user has turned off is left out of the sentence.
    const key = (action: string, lead = ' (', end = ')') => (keys[action] ? `${lead}${keys[action]}${end}` : '');
    return [
        {
            title: 'Welcome to Recli',
            text: ['A terminal with split panes, labels and a retro screen.', 'This tour takes less than a minute.'],
        },
        {
            title: 'Split the window',
            text: [
                `The buttons at the top of a pane split it to the right${key('splitRight')} or downwards${key('splitDown')}.`,
                `Drag the line between two panes to resize them. Move between them with the mouse${key('focusLeft', ', or keys such as ', '')}.`,
            ],
            target: '.pane header .tool',
        },
        {
            title: 'Label your panes',
            text: [
                `Double-click the top of a pane to name it${key('rename')}. A pane can have three labels.`,
                'Drag a label left or right to move it, and right-click it to change how it looks.',
            ],
            target: '.pane header',
        },
        {
            title: 'Make a pane your own',
            text: [
                'The icon at the left changes the shell, or opens one as administrator.',
                `The buttons at the right change its colour, fill the window with it${key('zoom')}, or move it to a window of its own.`,
            ],
            target: '.pane header .shell, .pane header .tool',
        },
        {
            title: 'History and settings',
            text: [
                `The clock shows what you ran before${key('history')}.`,
                'The gear holds the settings: fonts, colours, wallpaper, a status bar, the shooting effect and keys.',
            ],
            target: '#titlebar .clock, #titlebar .gear',
        },
        {
            title: 'That is all',
            text: [
                'When you come back, Recli offers your panes and labels again.',
                'To see this tour again, open Settings and choose Show tutorial.',
            ],
        },
    ];
}

export function tutorial(keys: Record<string, string>, closed: () => void) {
    const all = steps(keys);
    let at = 0;
    let lit: Element[] = [];

    const overlay = make('div', 'settings tour');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Tutorial');
    const box = make('div', 'box');
    const title = make('h1');
    const body = make('div', 'body');
    body.setAttribute('role', 'status');
    const count = make('span', 'count');
    const skip = button('plain', 'Skip');
    const back = button('plain', 'Back');
    const next = button('primary');
    const footer = make('div', 'footer');
    footer.append(count, skip, back, next);
    box.append(title, body, footer);
    overlay.append(box);

    const light = (selector?: string) => {
        for (const element of lit) element.classList.remove('tour-target');
        lit = selector ? Array.from(document.querySelectorAll(selector)) : [];
        for (const element of lit) element.classList.add('tour-target');
    };
    const show = () => {
        const step = all[at];
        title.textContent = step.title;
        body.replaceChildren(...step.text.map(line => make('p', '', line)));
        count.textContent = `${at + 1} of ${all.length}`;
        back.hidden = at === 0;
        const last = at === all.length - 1;
        skip.hidden = last;
        next.textContent = last ? 'Start using Recli' : 'Next';
        light(step.target);
    };
    const close = () => {
        light();
        overlay.remove();
        closed();
    };

    skip.addEventListener('click', close);
    back.addEventListener('click', () => {
        at--;
        show();
        next.focus();
    });
    next.addEventListener('click', () => {
        if (at === all.length - 1) return close();
        at++;
        show();
    });
    overlay.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
        } else if (event.key === 'Tab') {
            // Keep the keyboard on the card.
            const buttons = [skip, back, next].filter(element => !element.hidden);
            const to = buttons.indexOf(document.activeElement as HTMLButtonElement) + (event.shiftKey ? -1 : 1);
            event.preventDefault();
            buttons[(to + buttons.length) % buttons.length].focus();
        }
    });

    show();
    document.body.append(overlay);
    next.focus();
}
