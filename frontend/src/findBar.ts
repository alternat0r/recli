// The small box over a terminal that looks for text in it and its scrollback.

import type {ISearchOptions, SearchAddon} from '@xterm/addon-search';

import {tip} from './tooltip';
import {button, make} from './ui';

// Matches are marked in amber, the one in hand more strongly.
const decorations: ISearchOptions['decorations'] = {
    matchBackground: '#6b5200',
    matchOverviewRuler: '#b58900',
    activeMatchBackground: '#d98200',
    activeMatchColorOverviewRuler: '#ffb000',
};

export class FindBar {
    readonly element = make('div', 'find');
    private readonly input = make('input');
    private readonly count = make('output');
    private readonly matchCase = button('case', 'Aa');
    private readonly listener: {dispose(): void};

    constructor(private readonly search: SearchAddon, private readonly closed: () => void) {
        Object.assign(this.input, {type: 'text', placeholder: 'Find', ariaLabel: 'Find in this terminal', spellcheck: false});
        const control = (kind: string, text: string, name: string, act: () => void) => {
            const element = button(kind, text);
            tip(element, name);
            element.addEventListener('click', () => {
                act();
                this.input.focus();
            });
            return element;
        };
        tip(this.matchCase, 'Match capitals');
        this.matchCase.setAttribute('aria-pressed', 'false');
        this.matchCase.addEventListener('click', () => {
            this.matchCase.setAttribute('aria-pressed', String(this.matchCase.getAttribute('aria-pressed') !== 'true'));
            this.next(true);
            this.input.focus();
        });
        this.element.append(this.input, this.count, this.matchCase,
            control('previous', '↑', 'Previous (Shift+Enter)', () => this.previous()),
            control('next', '↓', 'Next (Enter)', () => this.next()),
            control('shut', '✕', 'Close (Escape)', () => this.close()));

        this.input.addEventListener('input', () => this.next(true));
        this.element.addEventListener('keydown', event => {
            if (event.key === 'Escape') this.close();
            else if (event.key === 'Enter' && event.target === this.input) {
                if (event.shiftKey) this.previous();
                else this.next();
            } else return;
            event.preventDefault();
            event.stopPropagation();
        });
        this.listener = search.onDidChangeResults(({resultIndex, resultCount}) => {
            this.count.textContent = !this.input.value ? ''
                : resultCount === 0 ? 'None'
                    : resultIndex < 0 ? `${resultCount}+` : `${resultIndex + 1} of ${resultCount}`;
        });
    }

    // open takes the keyboard, starting from what is selected if anything is.
    open(selected: string) {
        if (selected && !selected.includes('\n')) this.input.value = selected;
        this.input.focus();
        this.input.select();
        if (this.input.value) this.next(true);
    }

    close() {
        this.listener.dispose();
        this.search.clearDecorations();
        this.element.remove();
        this.closed();
    }

    private options(incremental = false): ISearchOptions {
        return {caseSensitive: this.matchCase.getAttribute('aria-pressed') === 'true', decorations, incremental};
    }

    // The newest is at the bottom, so "next" goes down and "previous" up.
    private next(typing = false) {
        this.search.findNext(this.input.value, this.options(typing));
        if (!this.input.value) this.count.textContent = '';
    }

    private previous() {
        this.search.findPrevious(this.input.value, this.options());
    }
}
