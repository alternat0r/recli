// The small boxes that ask for the close password: on closing the window, and
// when setting, changing or removing it.

import {HasClosePassword, Quit, RestartAsAdministrator, SetClosePassword} from '../wailsjs/go/app/App';
import {button, closePopover, make, revealButton, textField} from './ui';

// A question over everything else. submit runs when the first button or Enter is
// used; it returns what is wrong, to keep the box open, or '' to close it.
// The result is false if the question was cancelled.
export function ask(options: {
    title: string;
    text: string;
    action: string;
    refuse?: string; // the other button, if not "Cancel"
    ready?: boolean; // Enter takes the action, as there is nothing to lose by it
    fields: string[]; // one password box for each
    working?: string; // said while submit is busy, if it may take a while
    plain?: boolean; // the fields are ordinary text, not passwords
    // progress shows how far submit has got, from 0 to 1, and says so.
    submit(values: string[], progress: (done: number, said: string) => void): Promise<string>;
    abandon?(): void; // the question was cancelled while submit was busy
}): Promise<boolean> {
    closePopover();
    const before = document.activeElement as HTMLElement | null;

    const overlay = make('div', 'settings quit');
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', options.title);
    const inputs = options.fields.map(name => {
        const input = make('input');
        Object.assign(input, {type: options.plain ? 'text' : 'password', placeholder: name, ariaLabel: name,
            autocomplete: 'off', spellcheck: false});
        return input;
    });
    const message = make('p', 'message');
    message.setAttribute('role', 'status');
    const bar = make('progress');
    bar.max = 1;
    bar.hidden = true;
    const progress = (done: number, said: string) => {
        bar.hidden = false;
        bar.value = done;
        message.textContent = said;
    };
    const accept = button('primary', options.action);
    const cancel = button('plain', options.refuse ?? 'Cancel');
    const footer = make('div', 'footer');
    footer.append(accept, cancel);
    const box = make('div', 'box');
    const fields = inputs.map(input => (options.plain ? textField(input, 'tag') : textField(input, 'lock', revealButton(input))));
    // The keys that answer the question, said in its own voice.
    const hint = make('p', 'hint');
    const keys = options.fields.length > 0 || options.ready
        ? [`Enter — ${options.action}`, `Esc — ${options.refuse ?? 'Cancel'}`]
        : [`Esc — ${options.refuse ?? 'Cancel'}`];
    hint.textContent = keys.join('   ·   ');
    box.append(make('h1', '', options.title), make('p', '', options.text), ...fields, bar, message, footer, hint);
    overlay.append(box);

    return new Promise(resolve => {
        let busy = false;
        let settled = false;
        const finish = (done: boolean) => {
            if (settled) return;
            settled = true;
            if (busy && !done) options.abandon?.();
            overlay.remove();
            before?.focus();
            resolve(done);
        };
        const submit = async () => {
            if (busy) return;
            busy = true;
            message.textContent = options.working ?? '';
            let problem: string;
            try {
                problem = await options.submit(inputs.map(input => input.value), progress);
            } catch (error) {
                problem = String(error);
            }
            if (!problem) {
                finish(true);
                return;
            }
            busy = false;
            bar.hidden = true;
            message.textContent = problem;
            for (const input of inputs) input.value = '';
            inputs[0]?.focus();
        };
        accept.addEventListener('click', submit);
        cancel.addEventListener('click', () => finish(false));
        overlay.addEventListener('keydown', event => {
            const stops: HTMLElement[] = [...inputs, accept, cancel];
            const at = stops.indexOf(document.activeElement as HTMLElement);
            const typing = document.activeElement instanceof HTMLInputElement;
            if (event.key === 'Escape') finish(false);
            else if (event.key === 'Enter' && typing) submit();
            else if (event.key === 'Tab' || (!typing && (event.key === 'ArrowLeft' || event.key === 'ArrowRight'))) {
                const step = event.shiftKey || event.key === 'ArrowLeft' ? -1 : 1;
                stops[(at + step + stops.length) % stops.length].focus();
            } else return;
            event.preventDefault();
        });
        // A click on the shade must not move the keyboard out of the question.
        overlay.addEventListener('mousedown', event => {
            if (!(event.target as Element).closest('button, input')) event.preventDefault();
        });

        document.body.append(overlay);
        (inputs[0] ?? (options.ready ? accept : cancel)).focus();
    });
}

let quitting: Promise<boolean> | undefined;

// confirmQuit closes the window if the user agrees and, where there is a
// password, knows it. The result is false if the window stays open.
export function confirmQuit(): Promise<boolean> {
    quitting ??= HasClosePassword().then(locked => ask({
        title: 'Close Recli?',
        text: 'All panes will close. What is running in them will end.',
        action: 'Close Recli',
        fields: locked ? ['Password'] : [],
        submit: async ([password = '']) => await Quit(password) ? '' : 'Wrong password. Try again.',
    })).finally(() => quitting = undefined);
    return quitting;
}

let restarting: Promise<boolean> | undefined;

// confirmRestart closes the window and opens it again as administrator, if the
// user agrees here and then to Windows. before is run once agreed here.
export function confirmRestart(shell: string, before: () => void): Promise<boolean> {
    restarting ??= HasClosePassword().then(locked => ask({
        title: 'Restart as administrator?',
        text: 'This window will close and what runs in it will end. Windows will ask you to agree.',
        action: 'Restart',
        fields: locked ? ['Password'] : [],
        working: 'Waiting for Windows…',
        submit: async ([password = '']) => {
            before();
            // Told no by Windows, the question just closes and all stays as it was.
            await RestartAsAdministrator(shell, password);
            return '';
        },
    })).finally(() => restarting = undefined);
    return restarting;
}

// editPassword sets, changes or removes the password. It returns what was done,
// or '' if nothing was.
export async function editPassword(removing: boolean): Promise<string> {
    const has = await HasClosePassword();
    const done = removing ? 'Password removed.' : has ? 'Password changed.' : 'Password set.';
    const fields = [
        ...(has ? ['Current password'] : []),
        ...(removing ? [] : ['New password', 'New password again']),
    ];
    const saved = await ask({
        title: removing ? 'Remove password' : has ? 'Change password' : 'Set password',
        text: removing ? 'Anyone can close Recli.' : 'Recli will ask for it before it closes.',
        action: removing ? 'Remove' : 'Save password',
        fields,
        submit: async values => {
            const current = has ? values.shift()! : '';
            const [next = '', again = ''] = values;
            if (!removing && !next) return 'Enter a new password.';
            if (next !== again) return 'The new passwords differ.';
            await SetClosePassword(current, next);
            return '';
        },
    });
    return saved ? done : '';
}
