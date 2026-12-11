// A status bar: the one along the bottom of the window, or one of a pane's.

import type {Item} from './statusText';
import {tip} from './tooltip';
import {make} from './ui';

export class StatusBar {
    readonly element = make('div', 'statusbar');
    private shown = '';

    constructor() {
        this.element.hidden = true;
        // The keyboard stays where it was.
        this.element.addEventListener('mousedown', event => event.preventDefault());
    }

    // show puts the items in the bar, to the "left", "center" or "right";
    // without items the bar is taken away.
    show(align: string, items?: Item[]) {
        this.element.dataset.align = align;
        this.element.hidden = !items;
        // Items are replaced only when their number or kind changes, so that a
        // tooltip under the mouse is not pulled from under it.
        const kinds = items?.map(item => item.name).join(' ') ?? '';
        if (kinds !== this.shown) {
            this.shown = kinds;
            this.element.replaceChildren(...(items ?? []).map(item => make('span', `item ${item.name}`)));
        }
        items?.forEach((item, i) => {
            const element = this.element.children[i] as HTMLElement;
            if (element.textContent !== item.text) element.textContent = item.text;
            tip(element, item.title);
        });
    }
}
