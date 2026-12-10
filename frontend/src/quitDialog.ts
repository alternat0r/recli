// "Close Recli?", shown when the window's X is pressed.

import {button, closePopover, make} from './ui';

export function confirmQuit(quit: () => void) {
    if (document.querySelector('.quit')) return; // already asking
    closePopover();
    const before = document.activeElement as HTMLElement | null;

    const overlay = make('div', 'settings quit');
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Close Recli?');
    const cancel = button('plain', 'Cancel');
    const close = button('primary', 'Close Recli');
    const footer = make('div', 'footer');
    footer.append(close, cancel);
    const box = make('div', 'box');
    box.append(make('h1', '', 'Close Recli?'), make('p', '', 'Everything running in its panes will end.'), footer);
    overlay.append(box);

    const dismiss = () => {
        overlay.remove();
        before?.focus();
    };
    cancel.addEventListener('click', dismiss);
    close.addEventListener('click', quit);
    overlay.addEventListener('keydown', event => {
        if (event.key === 'Escape') dismiss();
        else if (['Tab', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
            (document.activeElement === cancel ? close : cancel).focus();
        } else return;
        event.preventDefault();
    });
    // A click on the shade must not move the keyboard out of the question.
    overlay.addEventListener('mousedown', event => {
        if (!(event.target as Element).closest('button')) event.preventDefault();
    });

    document.body.append(overlay);
    cancel.focus();
}
