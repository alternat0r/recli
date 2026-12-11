// The AI's answers, in a panel at the foot of the pane that asked. The answer is
// not written into the terminal: the shell does not know it is there, and would
// draw over it.

import {AskAI, StopAI} from '../wailsjs/go/app/App';
import {ClipboardSetText, EventsOn} from '../wailsjs/runtime/runtime';
import {ai} from '../wailsjs/go/models';
import {pieces} from './assistant';
import {button, make, textField, toast} from './ui';

// What the wait is called, as in the terminal.
const words = ['thinking', 'pondering', 'digging deeper', 'connecting the dots', 'still working', 'taking a while (Esc stops it)'];

const waiting = new Map<number, (piece: string) => void>();
let asked = 0;
let listening = false;

export function aiPanel(options: {
    name: string;
    // What the AI is told before the conversation, and a line saying what that was.
    context(): {instructions: string; note: string};
    close(): void;
}) {
    if (!listening) {
        listening = true;
        EventsOn('ai', (id: number, piece: string) => waiting.get(id)?.(piece));
    }

    const element = make('div', 'assistant');
    element.setAttribute('role', 'dialog');
    element.setAttribute('aria-label', options.name);
    const head = make('div', 'head');
    const shut = button('plain', '✕');
    shut.setAttribute('aria-label', 'Close');
    head.append(make('span', 'who', options.name), make('span', 'hint', 'Esc closes. It can be wrong: read before you run.'), shut);
    const talk = make('div', 'talk');
    talk.setAttribute('aria-live', 'polite');
    const input = make('input');
    Object.assign(input, {type: 'text', spellcheck: false, placeholder: 'Ask, then press Enter', ariaLabel: 'Your question'});
    element.append(head, talk, textField(input, 'search'));

    const history: ai.Message[] = [];
    let current = 0; // the id of the answer being waited for, or 0

    const show = (answer: HTMLElement, text: string) => {
        answer.replaceChildren(...pieces(text).map(piece => {
            // The marks round a word of code would only be in the way.
            if (!piece.code) return make('p', '', piece.text.replace(/`([^`\n]+)`/g, '$1'));
            const block = make('div', 'code');
            const copy = button('plain', 'Copy');
            copy.addEventListener('click', async () => {
                if (await ClipboardSetText(piece.text)) toast('Copied', element);
            });
            block.append(make('pre', '', piece.text), copy);
            return block;
        }));
    };

    const send = async (question: string) => {
        if (!question || current) return;
        const {instructions, note} = options.context();
        talk.append(make('p', 'question', question), make('p', 'hint', note));
        const answer = make('div', 'answer');
        const wait = make('p', 'hint thinking', words[0]);
        answer.append(wait);
        let word = 0;
        const clock = setInterval(() => {
            if (!wait.isConnected || word === words.length - 1) clearInterval(clock);
            else wait.textContent = words[++word];
        }, 5000);
        talk.append(answer);
        talk.scrollTop = talk.scrollHeight;
        history.push(new ai.Message({role: 'user', content: question}));

        const id = current = ++asked;
        let said = '';
        waiting.set(id, piece => {
            // Follow the answer down, unless the user has scrolled back.
            const follow = talk.scrollHeight - talk.scrollTop - talk.clientHeight < 30;
            show(answer, said += piece);
            if (follow) talk.scrollTop = talk.scrollHeight;
        });
        try {
            await AskAI(id, [new ai.Message({role: 'system', content: instructions}), ...history]);
            history.push(new ai.Message({role: 'assistant', content: said}));
        } catch (error) {
            history.pop(); // so that it can be asked again
            if (!said) answer.replaceChildren(); // no longer thinking
            answer.append(make('p', 'problem', String(error).replace(/^Error: /, '')));
            talk.scrollTop = talk.scrollHeight;
        } finally {
            waiting.delete(id);
            current = 0;
        }
    };

    const close = () => {
        if (current) StopAI(current).catch(console.error);
        element.remove();
        options.close();
    };
    shut.addEventListener('click', close);
    element.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
        } else if (event.key === 'Enter' && event.target === input) {
            event.preventDefault();
            const question = input.value.trim();
            if (!question || current) return;
            input.value = '';
            send(question).catch(console.error);
        }
    });

    return {element, send, close, focus: () => input.focus()};
}
