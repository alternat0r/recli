// Recli's own drop-down lists and colour picker, in the colour of their pane.
// The system's versions cannot be styled.

import {isHex, toHex, toHsl, type Hsl} from './color';

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
}

export function button(className = '', text = '') {
    const element = make('button', className, text);
    element.type = 'button';
    return element;
}

// textField frames a text box, with a picture of what goes in it and anything
// that belongs at the other end.
export function textField(input: HTMLInputElement, mark: 'tag' | 'lock' | 'colour' | 'search', ...after: HTMLElement[]) {
    const field = make('div', 'field');
    field.append(make('span', `mark ${mark}`), input, ...after);
    // A click anywhere in the frame is a click on the box, and does not leave it.
    field.addEventListener('mousedown', event => {
        if (event.target === input) return;
        event.preventDefault();
        input.focus();
    });
    return field;
}

// counter shows how much of a box's limit is used. Call show after setting the
// value from code.
export function counter(input: HTMLInputElement) {
    const element = make('span', 'count');
    const show = () => element.textContent = `${input.value.length}/${input.maxLength}`;
    input.addEventListener('input', show);
    show();
    return {element, show};
}

// revealButton shows and hides what is typed in a password box.
export function revealButton(input: HTMLInputElement) {
    const element = button('reveal');
    element.tabIndex = -1; // Tab goes from box to box
    const show = () => {
        const hidden = input.type === 'password';
        element.title = hidden ? 'Show password' : 'Hide password';
        element.setAttribute('aria-label', element.title);
        element.classList.toggle('on', !hidden);
    };
    element.addEventListener('click', () => {
        input.type = input.type === 'password' ? 'text' : 'password';
        show();
    });
    show();
    return element;
}

const toastTimers = new WeakMap<Element, number>();

// toast says something for a moment at the bottom of the window, in the colours
// of the element it is about. It does not take the keyboard or the mouse.
export function toast(message: string, about: HTMLElement) {
    const page = about.ownerDocument; // a pane may be in a window of its own
    let element = page.getElementById('toast');
    if (!element) {
        element = make('div');
        element.id = 'toast';
        element.setAttribute('role', 'status');
        page.body.append(element);
    }
    const colours = getComputedStyle(about);
    for (const name of ['--screen', '--phosphor']) element.style.setProperty(name, colours.getPropertyValue(name));
    element.textContent = message;
    element.classList.add('shown');
    clearTimeout(toastTimers.get(element));
    const shown = element;
    toastTimers.set(shown, window.setTimeout(() => shown.classList.remove('shown'), 1500));
}

let open: {close(refocus?: boolean): void} | undefined;

export const closePopover = () => open?.close();

// popover floats content next to the control that opened it. Only one is open at
// a time; clicking elsewhere, Escape or Tab closes it.
function popover(anchor: HTMLElement, content: HTMLElement, closed?: () => void) {
    closePopover();
    const box = make('div', 'popover');
    box.append(content);
    // It lives on the page body, so it copies the colours of where it was opened.
    const colours = getComputedStyle(anchor);
    for (const name of ['--screen', '--phosphor']) box.style.setProperty(name, colours.getPropertyValue(name));
    const page = anchor.ownerDocument;
    const view = page.defaultView!;
    page.body.append(box);

    const at = anchor.getBoundingClientRect();
    const below = at.bottom + 3;
    const top = below + box.offsetHeight > view.innerHeight ? Math.max(4, at.top - box.offsetHeight - 3) : below;
    box.style.left = `${Math.max(4, Math.min(at.left, view.innerWidth - box.offsetWidth - 4))}px`;
    box.style.top = `${top}px`;
    anchor.setAttribute('aria-expanded', 'true');

    const outside = (event: Event) => {
        const target = event.target as Node;
        if (!box.contains(target) && !anchor.contains(target)) close();
    };
    const resized = () => close();
    const close = (refocus = false) => {
        if (open !== handle) return;
        open = undefined;
        view.removeEventListener('pointerdown', outside, true);
        view.removeEventListener('resize', resized);
        box.remove();
        anchor.setAttribute('aria-expanded', 'false');
        if (refocus) anchor.focus();
        closed?.();
    };
    box.addEventListener('keydown', event => {
        if (event.key !== 'Escape' && event.key !== 'Tab') return;
        event.preventDefault();
        event.stopPropagation();
        close(true);
    });
    view.addEventListener('pointerdown', outside, true);
    view.addEventListener('resize', resized);
    const handle = {close};
    open = handle;
    return handle;
}

export interface Choice {
    value: string;
    label: string;
    icon?: HTMLElement;
    checked?: boolean;
    separated?: boolean; // a line is drawn above it
    font?: string;
}

// menu makes a button open a list. The choices are read each time it opens.
export function menu(trigger: HTMLButtonElement, choices: () => Choice[], choose: (value: string) => void) {
    trigger.setAttribute('aria-haspopup', 'listbox');
    const show = () => {
        if (trigger.getAttribute('aria-expanded') === 'true') {
            closePopover();
            return;
        }
        const list = make('div', 'menu');
        list.setAttribute('role', 'listbox');
        const items = choices().map(choice => {
            const item = button(choice.separated ? 'separated' : '');
            item.setAttribute('role', 'option');
            item.setAttribute('aria-selected', String(!!choice.checked));
            const label = make('span', 'text', choice.label);
            if (choice.font) label.style.fontFamily = `"${choice.font}", monospace`;
            item.append(choice.icon ?? make('span', 'icon'), label, make('span', 'tick', choice.checked ? '✓' : ''));
            item.addEventListener('click', () => {
                handle.close(true);
                choose(choice.value);
            });
            list.append(item);
            return item;
        });
        const handle = popover(trigger, list);
        list.addEventListener('keydown', event => {
            const at = items.indexOf(list.ownerDocument.activeElement as HTMLButtonElement);
            const next = {ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1}[event.key];
            if (next === undefined) return;
            event.preventDefault();
            items[(next + items.length) % items.length].focus();
        });
        (items.find(item => item.getAttribute('aria-selected') === 'true') ?? items[0])?.focus();
    };
    trigger.addEventListener('click', show);
    trigger.addEventListener('keydown', event => {
        if (event.key !== 'ArrowDown') return;
        event.preventDefault();
        show();
    });
}

// selectField is a drop-down for forms: it shows the current choice.
export function selectField(choices: Omit<Choice, 'checked'>[], initial: string, changed: (value: string) => void) {
    const element = button('select');
    let value = initial;
    const label = make('span', 'text');
    const show = () => {
        const choice = choices.find(c => c.value === value);
        label.textContent = choice?.label ?? value;
        label.style.fontFamily = choice?.font ? `"${choice.font}", monospace` : '';
    };
    element.append(label, make('span', 'caret'));
    menu(element, () => choices.map(c => ({...c, checked: c.value === value})), chosen => {
        value = chosen;
        show();
        changed(value);
    });
    show();
    return {
        element,
        set(next: string) {
            value = next;
            show();
        },
    };
}

const palette = [
    '#33ff66', '#ffb000', '#e8f0e8', '#33d6ff', '#4d7cff', '#b56cff', '#ff55c8', '#ff5555',
    '#ff8833', '#ffee33', '#aaff33', '#33ffcc', '#abf7ab', '#ffc0cb', '#c0c0c0', '#808080',
];

// colorField is a swatch that opens the picker. preview runs on every change,
// commit once with the final colour when the picker closes.
export function colorField(initial: string, preview: (colour: string) => void, commit: (colour: string) => void) {
    const element = button('swatch');
    let value = initial;
    const show = () => element.style.setProperty('--swatch', value);
    show();

    element.addEventListener('click', () => {
        if (element.getAttribute('aria-expanded') === 'true') {
            closePopover();
            return;
        }
        const before = value;
        const content = make('div', 'picker');
        const hex = make('input', 'hex');
        Object.assign(hex, {type: 'text', maxLength: 7, spellcheck: false, ariaLabel: 'Colour code'});
        let hsl: Hsl = toHsl(value);

        const slider = (name: string, key: keyof Hsl, max: number) => {
            const line = make('label', '', '');
            const input = make('input', key);
            Object.assign(input, {type: 'range', min: '0', max: String(max)});
            input.addEventListener('input', () => {
                hsl = {...hsl, [key]: Number(input.value)};
                use(toHex(hsl), input);
            });
            line.append(make('span', '', name), input);
            content.append(line);
            return {input, key};
        };
        // use takes a new colour and brings the other controls into step.
        const use = (colour: string, source?: HTMLElement) => {
            value = colour;
            if (source === hex || !source) hsl = toHsl(colour);
            if (source !== hex) hex.value = colour;
            for (const {input, key} of sliders) if (input !== source) input.value = String(hsl[key]);
            content.style.setProperty('--hue', String(hsl.h));
            content.style.setProperty('--picked', colour);
            show();
            preview(colour);
        };

        const grid = make('div', 'palette');
        for (const colour of palette) {
            const cell = button('swatch');
            cell.style.setProperty('--swatch', colour);
            cell.title = colour;
            cell.setAttribute('aria-label', colour);
            cell.addEventListener('click', () => {
                use(colour);
                handle.close(true);
            });
            grid.append(cell);
        }
        content.append(grid);
        const sliders = [slider('Hue', 'h', 360), slider('Strength', 's', 100), slider('Light', 'l', 100)];
        hex.addEventListener('input', () => {
            if (isHex(hex.value)) use(hex.value.toLowerCase(), hex);
        });
        hex.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                handle.close(true);
            }
        });
        content.append(textField(hex, 'colour'));
        use(value);
        const handle = popover(element, content, () => {
            if (value !== before) commit(value);
        });
        hex.focus();
        hex.select();
    });

    return {
        element,
        set(next: string) {
            value = next;
            show();
        },
    };
}
