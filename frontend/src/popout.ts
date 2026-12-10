// A pane in a window of its own. The new window is only another surface for this
// page to draw on: the pane's element moves there with its terminal, while the
// shell and the code stay where they are, so nothing running is disturbed.

import terminalStyles from '@xterm/xterm/css/xterm.css?inline';
import iconUrl from './assets/icon.png';
import styles from './style.css?inline';
import {watchTips} from './tooltip';

export interface Popout {
    window: Window;
    laidOut: Promise<void>; // it has its size
    close(): void; // closes it without calling returned
}

// popOut moves element into a new window. keydown sees that window's keys, and
// returned is called if the user closes it. null means no window could open.
export function popOut(element: HTMLElement, options: {
    title: string;
    width: number;
    height: number;
    keydown(event: KeyboardEvent): void;
    resized(): void;
    returned(): void;
}): Popout | null {
    const view = window.open('', '', `width=${Math.round(options.width)},height=${Math.round(options.height)}`);
    if (!view) return null;
    const page = view.document;
    page.title = options.title;
    // The new window cannot ask the application for files, so it is handed the
    // styles as text, with the font written into them.
    const style = page.createElement('style');
    style.textContent = `${terminalStyles}\n${styles}`;
    const icon = page.createElement('link');
    Object.assign(icon, {rel: 'icon', href: iconUrl});
    page.head.append(icon, style);

    // The effects and the default colour are marked on this page; copy them over.
    const dress = () => {
        page.body.className = `${document.body.className} popout`;
        page.documentElement.style.cssText = document.documentElement.style.cssText;
    };
    dress();
    const watcher = new MutationObserver(dress);
    watcher.observe(document.body, {attributeFilter: ['class']});
    watcher.observe(document.documentElement, {attributeFilter: ['style']});

    page.body.append(element);
    watchTips(page);

    let over = false;
    const finish = () => {
        if (over) return false;
        over = true;
        clearInterval(check);
        watcher.disconnect();
        return true;
    };
    const closedByUser = () => {
        if (finish()) options.returned();
    };
    view.addEventListener('keydown', options.keydown, true);
    view.addEventListener('resize', options.resized);
    view.addEventListener('pagehide', closedByUser);
    // In case the window goes without saying so.
    const check = setInterval(() => view.closed && closedByUser(), 500);

    return {
        window: view,
        laidOut: new Promise(done => {
            // A window being opened has little or no size for a few frames.
            let frames = 0;
            const wait = () => {
                if (view.closed || (view.innerWidth >= 300 && view.innerHeight >= 200 && ++frames > 2)) done();
                else view.requestAnimationFrame(wait);
            };
            view.requestAnimationFrame(wait);
        }),
        close() {
            if (finish()) view.close();
        },
    };
}
