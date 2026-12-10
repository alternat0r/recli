// Recli's own hover messages, in place of the browser's plain ones.

const DELAY = 400; // before the first one shows
const GAP = 6;

// tip gives an element its hover message. keys is the shortcut that does the
// same, shown beside the message.
export function tip(element: HTMLElement, message: string, keys = '') {
    element.dataset.tip = message;
    element.dataset.keys = keys;
    // Screen readers get the same words: as the name of a control that shows
    // only a symbol, and otherwise as its description.
    const words = keys ? `${message} (${keys})` : message;
    const named = element.tagName === 'BUTTON' && !/[a-z0-9]/i.test(element.textContent ?? '');
    element.setAttribute(named ? 'aria-label' : 'aria-description', words);
}

interface Box {
    left: number;
    top: number;
    width: number;
    height: number;
}

// place puts a message of the given size below what it is about, or above when
// there is no room, and always inside the window.
export function place(about: Box, size: {width: number; height: number}, view: {width: number; height: number}) {
    const below = about.top + about.height + GAP;
    const top = below + size.height <= view.height ? below : Math.max(0, about.top - size.height - GAP);
    const centred = about.left + about.width / 2 - size.width / 2;
    const left = Math.max(4, Math.min(centred, view.width - size.width - 4));
    return {left: Math.round(left), top: Math.round(top)};
}

// watchTips shows the messages of everything on a page.
export function watchTips(page: Document) {
    const view = page.defaultView!;
    const box = page.createElement('div');
    box.className = 'tooltip';
    box.setAttribute('aria-hidden', 'true'); // said already, by the element itself
    let about: HTMLElement | null = null;
    let timer = 0;
    let pointer = {x: 0, y: 0};

    const hide = () => {
        view.clearTimeout(timer);
        box.remove();
    };
    const show = () => {
        const element = about;
        if (!element?.isConnected || !element.dataset.tip) return;
        box.textContent = element.dataset.tip;
        if (element.dataset.keys) {
            const keys = page.createElement('kbd');
            keys.textContent = element.dataset.keys;
            box.append(keys);
        }
        // In the colours of whatever it belongs to, so a pane's match the pane.
        const style = view.getComputedStyle(element);
        for (const name of ['--phosphor', '--screen']) box.style.setProperty(name, style.getPropertyValue(name));
        page.body.append(box);
        // A wide thing, such as a title bar, is answered where the pointer is.
        let at: Box = element.getBoundingClientRect();
        if (at.width > 200) at = {left: pointer.x, top: pointer.y, width: 0, height: 14};
        const {left, top} = place(at, {width: box.offsetWidth, height: box.offsetHeight},
            {width: view.innerWidth, height: view.innerHeight});
        box.style.left = `${left}px`;
        box.style.top = `${top}px`;
    };
    const turnTo = (element: HTMLElement | null) => {
        if (element === about) return;
        hide();
        about = element;
        if (element) timer = view.setTimeout(show, DELAY);
    };
    const owner = (target: EventTarget | null) => (target as Element | null)?.closest?.<HTMLElement>('[data-tip]') ?? null;

    page.addEventListener('pointerover', event => turnTo(owner(event.target)));
    page.addEventListener('pointermove', event => pointer = {x: event.clientX, y: event.clientY});
    page.documentElement.addEventListener('pointerleave', () => turnTo(null));
    // Anything the user does takes the message away until the pointer moves on.
    for (const name of ['pointerdown', 'keydown', 'wheel'] as const) page.addEventListener(name, hide, true);
    view.addEventListener('blur', () => turnTo(null));
    // Keyboard users get the message too, when Tab brings them to a control.
    page.addEventListener('keyup', event => {
        if (event.key !== 'Tab') return;
        const element = owner(page.activeElement);
        if (!element) return;
        about = element;
        show();
    });
}
