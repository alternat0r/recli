// A pane in a window of its own. The new window is only another surface for this
// page to draw on: the pane's element moves there with its terminal, while the
// shell and the code stay where they are, so nothing running is disturbed.

import terminalStyles from '@xterm/xterm/css/xterm.css?inline';
import {PopoutControl, PopoutMaximised, PopoutTitle} from '../wailsjs/go/app/App';
import iconUrl from './assets/icon.png';
import styles from './style.css?inline';
import {tip, watchTips} from './tooltip';
import {button, make} from './ui';
import {resizeGrip} from './titlebar';

export interface Popout {
    window: Window;
    laidOut: Promise<void>; // it has its size
    close(): void; // closes it without calling returned
}

const BAR = 32; // the height of the title bar, as in the style sheet

// titleBar is the main window's, for a window with one pane: closing it merges
// the pane back.
function titleBar(id: number, title: string, merge: () => void) {
    const bar = make('div');
    bar.id = 'titlebar';
    const control = (kind: string, name: string, act: () => void) => {
        const element = button(kind);
        tip(element, name);
        element.addEventListener('mousedown', event => event.preventDefault());
        element.addEventListener('click', act);
        return element;
    };
    const send = (action: string) => PopoutControl(id, action).catch(console.error);
    const maximise = control('maximise', 'Maximise', () => send('maximise'));
    bar.append(make('span', 'logo'), make('span', 'title', title),
        control('minimise', 'Minimise', () => send('minimise')), maximise,
        control('close', 'Close and merge back', merge));
    // Windows does the moving, as for any title bar.
    bar.addEventListener('mousedown', event => {
        if (event.button !== 0 || (event.target as Element).closest('button')) return;
        event.preventDefault();
        send(event.detail === 2 ? 'maximise' : 'drag');
    });
    const resized = () => PopoutMaximised(id).then(full => {
        maximise.classList.toggle('maximised', full);
        tip(maximise, full ? 'Restore' : 'Maximise');
        grip.hidden = full;
    }).catch(console.error);
    const grip = resizeGrip(() => send('size'));
    return {bar, grip, resized};
}

// popOut moves element into a new window. keydown sees that window's keys, and
// returned is called if the user closes it. null means no window could open.
export function popOut(element: HTMLElement, options: {
    id: number;
    own: boolean; // Recli makes the window, so the page draws its title bar
    title: string;
    width: number;
    height: number;
    keydown(event: KeyboardEvent): void;
    resized(): void;
    returned(): void;
}): Popout | null {
    const {id, own} = options;
    const width = Math.round(options.width);
    const height = Math.round(options.height) + (own ? BAR : 0);
    // The address tells the Go side which pane's window this is, and its size.
    const view = window.open(own ? `about:blank#recli-${id}-${width}x${height}` : '', '', `width=${width},height=${height}`);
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
    if (own) {
        element.style.top = `${BAR}px`;
        element.style.height = `calc(100% - ${BAR}px)`;
        const {bar, grip, resized} = titleBar(id, options.title, options.returned);
        page.body.prepend(bar);
        page.body.append(grip);
        view.addEventListener('resize', resized);
        PopoutTitle(id, options.title).catch(console.error);
    }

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
            if (!finish()) return;
            if (own) PopoutControl(id, 'close').catch(console.error);
            else view.close();
        },
    };
}
