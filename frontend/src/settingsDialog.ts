// The settings screen. Nothing changes until Apply or Save.

import {host, shellNames} from './pane';
import {format} from './keys';
import {editPassword} from './password';
import {presets, schemes, swatch} from './theme';
import {button, closePopover, colorField, make, selectField, textField} from './ui';
import {AdminAI, AllowAdminAI, ForbidAdminAI, AIModels, HasAIKey, SaveAIKey, AutoStart, ChooseFolder, ChooseImage, HasClosePassword, InExplorer, SetAutoStart, SetInExplorer} from '../wailsjs/go/app/App';
import type {settings} from '../wailsjs/go/models';
import {statistics, type Totals} from './statusText';

type Settings = settings.Settings;
type Key<T> = {[K in keyof Settings]: Settings[K] extends T ? K : never}[keyof Settings];

const sections = ['Startup', 'Interaction', 'Appearance', 'Terminal', 'Status bar', 'AI', 'Statistics', 'Keys'] as const;

const terminalFonts = ['VT323', 'Cascadia Mono', 'Cascadia Code', 'Consolas', 'Courier New', 'Lucida Console'];

export const actions: [string, string][] = [
    ['palette', 'Command palette'],
    ['splitRight', 'Split right'],
    ['splitDown', 'Split down'],
    ['focusLeft', 'Focus left'],
    ['focusRight', 'Focus right'],
    ['focusUp', 'Focus up'],
    ['focusDown', 'Focus down'],
    ['wider', 'Wider pane'],
    ['narrower', 'Narrower pane'],
    ['taller', 'Taller pane'],
    ['shorter', 'Shorter pane'],
    ['rename', 'Rename label'],
    ['zoom', 'Zoom pane'],
    ['popout', 'Move to new window / merge'],
    ['close', 'Close pane'],
    ['fullscreen', 'Full screen'],
    ['history', 'History'],
    ['find', 'Find in terminal'],
    ['broadcast', 'Type into all'],
    ['fontBigger', 'Bigger text'],
    ['fontSmaller', 'Smaller text'],
    ['fontReset', 'Normal text size'],
];

export function settingsDialog(options: {
    current: Settings;
    statistics: () => Promise<Totals>;
    problem: string; // what is wrong with the file, if anything
    defaults(): Promise<Settings>;
    save(next: Settings): Promise<void>;
    closed(): void;
    version: string;
    checkForUpdate(): Promise<string>; // says what was found
    tutorial(): void;
    exportSettings(): Promise<string>; // says what was done
    importSettings(): void; // closes this screen first
}) {
    let draft: Settings = structuredClone(options.current);
    // Starting with Windows is kept by Windows, not in the settings file.
    let startAtSignIn = false;
    let inExplorer = false;
    let wasInExplorer = false;
    let startedAtSignIn = false;

    const overlay = make('div', 'settings');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Settings');
    const box = make('div', 'box');
    const content = make('div', 'content');
    let current: typeof sections[number] = 'Startup';
    const tabs = make('div', 'sections');
    for (const name of sections) {
        const tab = button('plain', name);
        tab.addEventListener('click', () => {
            current = name;
            closePopover();
            render();
        });
        tabs.append(tab);
    }
    const message = make('p', 'message');
    message.setAttribute('role', 'status');
    if (options.problem) message.textContent = `${options.problem}. Saving replaces the file.`;
    const footer = make('div', 'footer');
    const reset = button('plain', 'Reset to defaults');
    const cancel = button('plain', 'Cancel');
    const applyNow = button('plain', 'Apply');
    const save = button('primary', 'Save');
    footer.append(reset, cancel, applyNow, save);
    box.append(make('h1', '', 'Settings'), tabs, content, message, footer);
    overlay.append(box);

    const close = () => {
        closePopover();
        document.removeEventListener('keydown', keys, true);
        overlay.remove();
        options.closed();
    };

    const row = (name: string, ...controls: HTMLElement[]) => {
        const line = make('div', 'row');
        line.append(make('span', 'name', name), ...controls);
        content.append(line);
    };
    const toggle = (name: string, key: Key<boolean>) => {
        const input = make('input');
        input.type = 'checkbox';
        input.checked = draft[key];
        input.setAttribute('aria-label', name);
        input.addEventListener('change', () => draft[key] = input.checked);
        row(name, input);
    };

    const choose = (name: string, key: Key<string>, choices: [string, string][]) => {
        row(name, selectField(choices.map(([value, label]) => ({value, label})), draft[key],
            value => draft[key] = value).element);
    };
    const slider = (name: string, key: Key<number>, min: number, max: number, step = 1) => {
        const input = make('input');
        Object.assign(input, {type: 'range', min: String(min), max: String(max), step: String(step), ariaLabel: name});
        input.value = String(draft[key]);
        const shown = make('output', '', String(draft[key]));
        input.addEventListener('input', () => {
            draft[key] = Number(input.value);
            shown.textContent = input.value;
        });
        row(name, input, shown);
    };
    const text = (name: string, key: Key<string>, placeholder: string, ...after: HTMLElement[]) => {
        const input = make('input');
        Object.assign(input, {type: 'text', value: draft[key], placeholder, spellcheck: false, ariaLabel: name});
        input.addEventListener('input', () => draft[key] = input.value);
        row(name, textField(input, 'tag', ...after));
    };

    // The password is saved as soon as it is entered, without Apply or Save.
    const passwordRow = () => {
        const set = button('plain', 'Set password…');
        const remove = button('plain', 'Remove…');
        const show = async () => {
            const has = await HasClosePassword();
            set.textContent = has ? 'Change…' : 'Set password…';
            remove.hidden = !has;
        };
        const edit = async (removing: boolean) => {
            const done = await editPassword(removing);
            await show();
            if (done) message.textContent = done;
            (remove.hidden ? set : removing ? remove : set).focus();
        };
        set.addEventListener('click', () => edit(false));
        remove.addEventListener('click', () => edit(true));
        remove.hidden = true;
        row('Close password', set, remove);
        show();
    };

    // A key button shows its binding; pressing it records the next key press.
    const keyRows = () => {
        const buttons = new Map<string, HTMLButtonElement>();
        const show = () => {
            for (const [action, element] of buttons) element.textContent = draft.keys[action] || 'Off';
        };
        for (const [action, name] of actions) {
            const element = button('key');
            let recording = false;
            const stop = () => {
                recording = false;
                element.classList.remove('recording');
                show();
            };
            element.addEventListener('click', () => {
                recording = true;
                element.classList.add('recording');
                element.textContent = 'Press keys…';
                message.textContent = 'Press the new keys. Backspace turns it off, Escape cancels.';
            });
            element.addEventListener('blur', stop);
            element.addEventListener('keydown', event => {
                if (!recording) return;
                // Tab still moves on, which cancels the recording.
                if (event.key === 'Tab' && !event.ctrlKey && !event.altKey) return;
                event.preventDefault();
                event.stopPropagation();
                const bare = !event.ctrlKey && !event.altKey && !event.shiftKey;
                if (bare && event.key === 'Escape') {
                    message.textContent = '';
                    stop();
                    return;
                }
                const binding = bare && event.key === 'Backspace' ? '' : format(event);
                if (binding === undefined) {
                    if (!['Control', 'Alt', 'Shift'].includes(event.key)) {
                        message.textContent = 'Use Ctrl or Alt with that key, or an F key.';
                    }
                    return;
                }
                message.textContent = '';
                // One key press can only do one thing.
                for (const [other, title] of actions) {
                    if (binding && other !== action && draft.keys[other]?.toLowerCase() === binding.toLowerCase()) {
                        draft.keys[other] = '';
                        message.textContent = `${title} had ${binding}, so it is now off.`;
                    }
                }
                draft.keys[action] = binding;
                stop();
            });
            buttons.set(action, element);
            row(name, element);
        }
        show();
    };

    const said = (error: unknown) => message.textContent = String(error).replace(/^Error: /, '');
    let models: string[] = []; // what the server last listed
    // Allowing the AI in administrator windows is done in one of them, and acts
    // at once.
    const adminRows = () => {
        if (!host.admin) {
            content.append(make('p', 'hint', 'The AI is off in administrator windows. To allow it, open one ' +
                'and turn it on under Settings → AI there.'));
            return;
        }
        const allow = button('plain', host.adminAI.allowed ? 'Use these settings' : 'Allow');
        const forbid = button('plain', 'Turn off');
        forbid.hidden = !host.adminAI.allowed;
        const change = async (work: () => Promise<void>, done: string) => {
            try {
                await work();
                host.adminAI = await AdminAI();
                message.textContent = done;
                if (current === 'AI') render();
            } catch (error) {
                said(error);
            }
        };
        allow.addEventListener('click', () => change(
            () => AllowAdminAI(draft.aiURL, draft.aiModel, draft.aiScreen),
            'Allowed in administrator windows.'));
        forbid.addEventListener('click', () => change(ForbidAdminAI, 'Off in administrator windows.'));
        row('As administrator', allow, forbid);
        const {allowed, url, model, screen} = host.adminAI;
        content.append(make('p', 'hint', allowed
            ? `Administrator windows ask ${url} (${model}), ${screen ? 'with' : 'without'} screen text.`
            : 'Off in administrator windows. Allow takes the server, model, key and screen text setting shown above.'));
    };

    const aiRows = () => {
        // In an administrator window this switch is for the other ones.
        toggle(host.admin ? 'Use AI (not as admin)' : 'Use AI', 'aiEnabled');
        const hint = make('p', 'hint');
        const explain = () => hint.textContent =
            `At a prompt, type @${draft.aiName || 'ai'} and your question. 1 to 10 letters.`;
        const name = make('input');
        Object.assign(name, {type: 'text', value: draft.aiName, maxLength: 10, spellcheck: false, ariaLabel: 'AI name'});
        name.addEventListener('input', () => {
            name.value = name.value.replace(/[^A-Za-z]/g, '');
            draft.aiName = name.value;
            explain();
        });
        row('Name', textField(name, 'tag'));
        explain();
        content.append(hint);

        const address = make('input');
        Object.assign(address, {type: 'text', value: draft.aiURL, placeholder: 'https://example.com/v1', spellcheck: false, ariaLabel: 'Server address'});
        address.addEventListener('input', () => draft.aiURL = address.value.trim());
        row('Server address', textField(address, 'tag'));

        // The key is saved as soon as it is entered, encrypted, and never shown again.
        const key = make('input');
        Object.assign(key, {type: 'password', autocomplete: 'off', ariaLabel: 'API key'});
        const keep = button('plain', 'Save key');
        const forget = button('plain', 'Remove');
        const show = async () => {
            const has = await HasAIKey(draft.aiURL);
            key.placeholder = has ? 'Saved' : 'None for this address';
            forget.hidden = !has;
        };
        const store = async (value: string, done: string) => {
            try {
                await SaveAIKey(draft.aiURL, value);
                key.value = '';
                message.textContent = done;
                await show();
            } catch (error) {
                said(error);
            }
        };
        keep.addEventListener('click', () => key.value.trim() && store(key.value, 'Key saved.'));
        forget.addEventListener('click', () => store('', 'Key removed.'));
        address.addEventListener('change', () => show().catch(said));
        row('API key', textField(key, 'lock'), keep, forget);
        forget.hidden = true;
        show().catch(said);

        const list = button('plain', 'List models');
        list.addEventListener('click', async () => {
            list.disabled = true;
            message.textContent = 'Asking the server…';
            try {
                models = await AIModels(draft.aiURL) ?? [];
                message.textContent = models.length ? `${models.length} models. Choose one.` : 'The server listed no models.';
                if (current === 'AI') render();
            } catch (error) {
                said(error);
            } finally {
                list.disabled = false;
            }
        });
        if (models.length) {
            const choices = models.includes(draft.aiModel) ? models : [draft.aiModel, ...models];
            row('Model', selectField(choices.map(value => ({value, label: value || 'Choose…'})), draft.aiModel,
                value => draft.aiModel = value).element, list);
        } else {
            const model = make('input');
            Object.assign(model, {type: 'text', value: draft.aiModel, spellcheck: false, ariaLabel: 'Model'});
            model.addEventListener('input', () => draft.aiModel = model.value.trim());
            row('Model', textField(model, 'tag'), list);
        }
        toggle('Send screen text', 'aiScreen');
        adminRows();
        content.append(make('p', 'hint', 'Questions go to the server above. With Send screen text on, so do the folder ' +
            'and the last lines of the terminal; what looks like a password or key is hidden, but not all can be found. ' +
            'The AI cannot run anything.'));
    };

    const pages: Record<typeof sections[number], () => void> = {
        AI: aiRows,
        Startup() {
            choose('Shell at start', 'shell', host.shells.map((name): [string, string] => [name, shellNames[name]]));
            const browse = button('plain', 'Browse…');
            browse.addEventListener('click', async () => {
                const folder = await ChooseFolder();
                if (!folder) return;
                draft.startFolder = folder;
                render();
            });
            text('Starting folder', 'startFolder', 'Your home folder', browse);
            const start = make('input');
            start.type = 'checkbox';
            start.checked = startAtSignIn;
            start.setAttribute('aria-label', 'Start with Windows');
            start.addEventListener('change', () => startAtSignIn = start.checked);
            row('Start with Windows', start);
            const out = button('plain', 'Export…');
            out.addEventListener('click', async () => message.textContent = await options.exportSettings());
            const back = button('plain', 'Import…');
            back.addEventListener('click', () => {
                close();
                options.importSettings();
            });
            row('Settings and layouts', out, back);
            const menu = make('input');
            menu.type = 'checkbox';
            menu.checked = inExplorer;
            menu.setAttribute('aria-label', 'Open in Recli menu');
            menu.addEventListener('change', () => inExplorer = menu.checked);
            row('Open in Recli menu', menu);
            choose('Window opens', 'launchMode', [['windowed', 'In a window'], ['maximized', 'Maximised'], ['fullscreen', 'Full screen']]);
            choose('Window size', 'windowSize', [['small', 'Small (800 × 600)'], ['normal', 'Normal (1024 × 768)'], ['large', 'Large (1280 × 900)'], ['huge', 'Very large (1600 × 1000)']]);
            toggle('Always on top', 'alwaysOnTop');
            toggle('Minimise to tray', 'minimiseToTray');
            toggle('Offer to restore session', 'restoreSession');
            toggle('Check for updates', 'checkUpdates');
            const check = button('plain', 'Check now');
            check.addEventListener('click', async () => {
                message.textContent = 'Checking…';
                message.textContent = await options.checkForUpdate();
            });
            row(`Version ${options.version}`, check);
            const tour = button('plain', 'Show tutorial');
            tour.addEventListener('click', () => {
                close();
                options.tutorial();
            });
            row('New to Recli?', tour);
            toggle('Banner in new terminals', 'banner');
            toggle('Random banner style', 'randomBanner');
            const banner = make('textarea');
            Object.assign(banner, {
                value: draft.bannerText, rows: 6, maxLength: 2000, spellcheck: false, wrap: 'off',
                placeholder: 'Empty: the built-in banner', ariaLabel: 'Your own banner',
            });
            banner.addEventListener('input', () => draft.bannerText = banner.value);
            row('Your own banner', banner);
            content.append(make('p', 'hint', 'Shown instead of the built-in banner, in terminals opened from now on. '
                + 'These are filled in: {version} {user} {computer} {ip} {date} {time} {shell}'));
        },
        Interaction() {
            toggle('Copy highlighted text', 'copyOnSelect');
            toggle('Right-click pastes', 'rightClickPaste');
            toggle('Warn: several lines', 'warnMultiLinePaste');
            toggle('Warn: large paste', 'warnLargePaste');
            text('Word separators', 'wordSeparators', 'Space only');
            toggle('Focus follows mouse', 'focusFollowsMouse');
            toggle('Ctrl+click opens links', 'openLinks');
            toggle('Ask before closing', 'confirmClose');
            passwordRow();
            toggle('Keep command history', 'history');
            toggle('Suggest from history', 'suggestions');
        },
        Appearance() {
            choose('Colour scheme', 'scheme', [['phosphor', 'Phosphor (pane colour)'],
                ...Object.entries(schemes).map(([value, scheme]): [string, string] => [value, scheme.name])]);
            const colours = [
                ...Object.entries(presets).map(([value, preset]) => ({value, label: preset.name})),
                {value: 'custom', label: 'Custom'},
            ];
            const named = () => (Object.hasOwn(presets, draft.colour) ? draft.colour : 'custom');
            const list = selectField(colours, named(), value => {
                draft.colour = value === 'custom' ? swatch(draft.colour) : value;
                picker.set(swatch(draft.colour));
            });
            const picker = colorField(swatch(draft.colour), value => {
                draft.colour = value;
                list.set('custom');
            }, () => {});
            row('Colour', list.element, picker.element);
            const fonts = terminalFonts.includes(draft.font) ? terminalFonts : [...terminalFonts, draft.font];
            row('Font', selectField(
                fonts.map(name => ({value: name, label: name, font: name})),
                draft.font, value => draft.font = value).element);
            slider('Font size', 'fontSize', 8, 72);
            slider('Font weight', 'fontWeight', 100, 900, 100);
            slider('Line height', 'lineHeight', 1, 2, 0.1);
            slider('Letter spacing', 'letterSpacing', 0, 10);
            slider('Padding', 'padding', 0, 32);
            toggle('Bold text is brighter', 'brightBold');
            toggle('Raise low contrast', 'highContrast');
            toggle('Retro effect', 'effect');
            toggle('CRT screen', 'crt');
            toggle('Multi-colour output', 'colorOutput');
            choose('Wallpaper', 'wallpaper', [['none', 'None'], ['desktop', 'My desktop picture'], ['file', 'My own picture']]);
            const picture = button('plain', 'Browse…');
            picture.addEventListener('click', async () => {
                const file = await ChooseImage();
                if (!file) return;
                draft.wallpaperFile = file;
                draft.wallpaper = 'file';
                render();
            });
            text('Picture file', 'wallpaperFile', 'No picture chosen', picture);
            slider('Wallpaper opacity', 'wallpaperOpacity', 5, 90, 5);
            choose('Typing effect', 'typingEffect', [['off', 'Off'], ['shooting', 'Shooting']]);
            toggle('Gunfire sound', 'typingSound');
            slider('Gunfire volume', 'typingVolume', 0, 100, 5);
            choose('Output animation', 'outputEffect', [['off', 'Off'], ['typing', 'Typing'], ['decode', 'Hacker decode']]);
            choose('Label position', 'labelPosition', [['left', 'Top left'], ['center', 'Top centre'], ['right', 'Top right']]);
        },
        Terminal() {
            choose('Cursor shape', 'cursorStyle', [['block', 'Block'], ['bar', 'Bar'], ['underline', 'Underline']]);
            toggle('Cursor blinks', 'cursorBlink');
            slider('Lines of scrollback', 'scrollback', 1000, 50000, 1000);
            toggle('Scroll down on typing', 'scrollOnInput');
            toggle('Scrollbar', 'scrollbar');
            choose('Bell', 'bell', [['none', 'Off'], ['visual', 'Flash the pane'], ['sound', 'Sound'], ['both', 'Flash and sound']]);
            choose('When a shell ends', 'closeOnExit', [['ask', 'Ask what to do'], ['close', 'Close the pane'], ['keep', 'Keep the pane']]);
        },
        'Status bar'() {
            choose('Status bar', 'statusBar', [['off', 'Off'], ['window', 'One for the window'], ['pane', 'On every terminal']]);
            choose('Alignment', 'statusAlign', [['left', 'Left'], ['center', 'Center'], ['right', 'Right']]);
            toggle('Time', 'statusClock');
            choose('Clock', 'statusHours', [['24', '24-hour'], ['12', '12-hour']]);
            toggle('Show seconds', 'statusSeconds');
            toggle('Date', 'statusDate');
            toggle('Processor (CPU)', 'statusCPU');
            toggle('Graphics card (GPU)', 'statusGPU');
            toggle('Free memory', 'statusMemory');
            toggle('Characters typed', 'statusTyped');
            toggle('Time since Windows started', 'statusUptime');
            toggle('Current folder', 'statusFolder');
            toggle('Recli version', 'statusVersion');
        },
        Statistics() {
            options.statistics().then(totals => {
                if (current !== 'Statistics') return; // gone to another tab meanwhile
                content.replaceChildren();
                for (const [name, value] of statistics(totals)) row(name, make('span', 'value', value));
                content.append(make('p', 'hint', 'Counted on this PC, and never sent anywhere. Only numbers and times are kept.'));
            }, error => message.textContent = String(error));
        },
        Keys: keyRows,
    };
    const render = () => {
        content.replaceChildren();
        Array.from(tabs.children).forEach((tab, i) => {
            tab.classList.toggle('current', sections[i] === current);
            tab.setAttribute('aria-pressed', String(sections[i] === current));
        });
        pages[current]();
    };

    reset.addEventListener('click', async () => {
        draft = await options.defaults();
        draft.tutorialSeen = options.current.tutorialSeen; // not a choice to reset
        message.textContent = 'Defaults shown. Apply or Save to keep them.';
        render();
    });
    cancel.addEventListener('click', close);
    // store saves what is on the screen and puts it to work.
    const store = async () => {
        applyNow.disabled = save.disabled = true;
        draft.aiName ||= 'ai';
        try {
            // A copy, so that later changes here wait to be applied too.
            await options.save(structuredClone(draft));
            if (startAtSignIn !== startedAtSignIn) {
                await SetAutoStart(startAtSignIn);
                startedAtSignIn = startAtSignIn;
            }
            if (inExplorer !== wasInExplorer) {
                await SetInExplorer(inExplorer);
                wasInExplorer = inExplorer;
            }
            return true;
        } catch (error) {
            message.textContent = `Not saved: ${error}`;
            return false;
        } finally {
            applyNow.disabled = save.disabled = false;
        }
    };
    applyNow.addEventListener('click', async () => {
        if (!await store()) return;
        message.textContent = 'Applied.';
        applyNow.focus(); // disabling it let the keyboard go
    });
    save.addEventListener('click', async () => {
        if (await store()) close();
    });
    // The whole window listens, so Escape works with the keyboard anywhere:
    // a click can leave the focus outside the box.
    function keys(event: KeyboardEvent) {
        const target = event.target as Element | null;
        if (event.key === 'Escape') {
            // An open list closes first, and a key button takes Escape itself.
            if (document.querySelector('.popover') || target?.closest('.key.recording')) return;
            // A password box on top of this screen closes only itself.
            const boxes = document.querySelectorAll('.settings');
            if (boxes[boxes.length - 1] !== overlay) return;
            event.preventDefault();
            close();
        } else if (event.key === 'Tab') {
            // Keep the keyboard inside the dialog.
            const all = Array.from(box.querySelectorAll<HTMLElement>('button:not([hidden]), input'));
            const next = all.indexOf(document.activeElement as HTMLElement) + (event.shiftKey ? -1 : 1);
            event.preventDefault();
            all[(next + all.length) % all.length].focus();
        }
    }
    document.addEventListener('keydown', keys, true);

    render();
    document.body.append(overlay);
    save.focus();
    Promise.all([AutoStart(), InExplorer()]).then(([on, listed]) => {
        startAtSignIn = startedAtSignIn = on;
        inExplorer = wasInExplorer = listed;
        render();
    }).catch(error => message.textContent = String(error));
}
