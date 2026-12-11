// Recli's own title bar, in place of the Windows one: the icon and name, then
// settings, minimise, maximise and close. Dragging it moves the window.

import {tip} from './tooltip';
import {Quit, WindowIsMaximised, WindowMinimise, WindowToggleMaximise} from '../wailsjs/runtime/runtime';
import {button, make} from './ui';

// resizeGrip is the mark in the bottom right corner showing that the window can
// be resized, and a bigger place to take hold of it than its edge.
export function resizeGrip(resize: () => void): HTMLElement {
    const grip = make('div', 'grip');
    grip.setAttribute('aria-hidden', 'true');
    grip.addEventListener('mousedown', event => {
        if (event.button !== 0) return;
        event.preventDefault(); // the keyboard stays where it is
        event.stopPropagation();
        resize();
    });
    return grip;
}

// titleBar returns offer, which shows or, given '', hides the button for a
// newer version.
export function titleBar(title: string, layouts: HTMLButtonElement, openHistory: () => void, openSettings: () => void,
    update: () => void, elevate?: () => void) { // no elevate in an administrator window
    const bar = make('div');
    bar.id = 'titlebar';

    const control = (kind: string, name: string, act: () => void) => {
        const element = button(kind);
        tip(element, name);
        // The keyboard stays where it was, usually in a terminal.
        element.addEventListener('mousedown', event => event.preventDefault());
        element.addEventListener('click', act);
        return element;
    };
    const upgrade = control('upgrade', 'A newer Recli is available', update);
    upgrade.hidden = true;
    const clock = control('clock', 'History', openHistory);
    const gear = control('gear', 'Settings', openSettings);
    const minimise = control('minimise', 'Minimise', WindowMinimise);
    const maximise = control('maximise', 'Maximise', WindowToggleMaximise);
    // Quit asks first, just as the Windows close button did.
    const close = control('close', 'Close', Quit);

    tip(layouts, 'Saved layouts');
    layouts.addEventListener('mousedown', event => event.preventDefault());
    const shield = elevate ? [control('elevate', 'Restart as administrator', elevate)] : [];
    bar.append(make('span', 'logo'), make('span', 'title', title), upgrade, ...shield, layouts, clock, gear, minimise, maximise, close);
    bar.addEventListener('mousedown', event => event.preventDefault());
    bar.addEventListener('dblclick', event => {
        if (!(event.target as Element).closest('button')) WindowToggleMaximise();
    });

    // Wails starts a resize from the page with this message.
    const grip = resizeGrip(() => (window as unknown as {WailsInvoke(message: string): void}).WailsInvoke('resize:se-resize'));

    // Maximising can also happen by dragging or by keys, so look at each resize.
    const show = async () => {
        const full = await WindowIsMaximised();
        maximise.classList.toggle('maximised', full);
        tip(maximise, full ? 'Restore' : 'Maximise');
        grip.hidden = full;
    };
    window.addEventListener('resize', show);
    show();

    document.body.prepend(bar);
    document.body.append(grip);
    return (version: string) => {
        upgrade.hidden = !version;
        upgrade.textContent = `Update ${version}`;
    };
}
