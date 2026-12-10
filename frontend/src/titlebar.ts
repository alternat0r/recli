// Recli's own title bar, in place of the Windows one: the icon and name, then
// settings, minimise, maximise and close. Dragging it moves the window.

import {Quit, WindowIsMaximised, WindowMinimise, WindowToggleMaximise} from '../wailsjs/runtime/runtime';
import {button, make} from './ui';

export function titleBar(title: string, openHistory: () => void, openSettings: () => void) {
    const bar = make('div');
    bar.id = 'titlebar';

    const control = (kind: string, name: string, act: () => void) => {
        const element = button(kind);
        element.title = name;
        element.setAttribute('aria-label', name);
        // The keyboard stays where it was, usually in a terminal.
        element.addEventListener('mousedown', event => event.preventDefault());
        element.addEventListener('click', act);
        return element;
    };
    const clock = control('clock', 'History', openHistory);
    const gear = control('gear', 'Settings', openSettings);
    const minimise = control('minimise', 'Minimise', WindowMinimise);
    const maximise = control('maximise', 'Maximise', WindowToggleMaximise);
    // Quit asks first, just as the Windows close button did.
    const close = control('close', 'Close', Quit);

    bar.append(make('span', 'logo'), make('span', 'title', title), clock, gear, minimise, maximise, close);
    bar.addEventListener('mousedown', event => event.preventDefault());
    bar.addEventListener('dblclick', event => {
        if (!(event.target as Element).closest('button')) WindowToggleMaximise();
    });

    // Maximising can also happen by dragging or by keys, so look at each resize.
    const show = async () => {
        const full = await WindowIsMaximised();
        maximise.classList.toggle('maximised', full);
        maximise.title = full ? 'Restore' : 'Maximise';
        maximise.setAttribute('aria-label', maximise.title);
    };
    window.addEventListener('resize', show);
    show();

    document.body.prepend(bar);
}
