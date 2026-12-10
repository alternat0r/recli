// The panel for editing one pane's label. Every change shows at once.

import {fonts, MAX_SPEED, MIN_SPEED, plainLabel, type LabelStyle} from './labelStyle';

export type Position = 'left' | 'center' | 'right';

export interface LabelValues extends LabelStyle {
    text: string;
    position: Position;
}

export function labelPanel(
    values: LabelValues,
    suggestedBackground: string,
    changed: (values: LabelValues) => void,
    done: () => void,
) {
    const overlay = document.createElement('div');
    overlay.className = 'panel';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Label');
    const form = document.createElement('form');
    overlay.append(form);

    const row = (name: string, ...controls: HTMLElement[]) => {
        const line = document.createElement('label');
        const title = document.createElement('span');
        title.textContent = name;
        line.append(title, ...controls);
        form.append(line);
    };
    const input = (type: string) => Object.assign(document.createElement('input'), {type});
    const list = (options: [string, string][]) => {
        const select = document.createElement('select');
        for (const [value, text] of options) select.add(new Option(text, value));
        return select;
    };

    const text = input('text');
    Object.assign(text, {maxLength: 40, spellcheck: false, placeholder: 'No label'});
    const position = list([['left', 'Top left'], ['center', 'Top centre'], ['right', 'Top right']]);
    const font = list(fonts.map(name => [name, name]));
    const filled = input('checkbox');
    const background = input('color');
    const blink = input('checkbox');
    const speed = input('range');
    Object.assign(speed, {min: String(MIN_SPEED), max: String(MAX_SPEED), step: '0.5'});
    const rate = document.createElement('output');

    row('Text', text);
    row('Position', position);
    row('Font', font);
    row('Background', filled, background);
    row('Blink', blink);
    row('Speed', speed, rate);

    const show = (v: LabelValues) => {
        text.value = v.text;
        position.value = v.position;
        font.value = v.font;
        filled.checked = v.background !== '';
        background.value = v.background || suggestedBackground;
        blink.checked = v.blink;
        speed.value = String(v.speed);
        sync();
    };
    const sync = () => {
        speed.disabled = !blink.checked;
        rate.textContent = `${speed.value} a second`;
    };
    const read = (): LabelValues => ({
        text: text.value.trim(),
        position: position.value as Position,
        font: font.value,
        background: filled.checked ? background.value : '',
        blink: blink.checked,
        speed: Number(speed.value),
    });

    form.addEventListener('input', event => {
        // Picking a colour is a request for a background.
        if (event.target === background) filled.checked = true;
        sync();
        changed(read());
    });

    const buttons = document.createElement('div');
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = 'Reset style';
    reset.addEventListener('click', () => {
        show({...read(), ...plainLabel()});
        changed(read());
    });
    const close = document.createElement('button');
    close.textContent = 'Done';
    buttons.append(reset, close);
    form.append(buttons);

    // Enter in the text box and the Done button both submit.
    form.addEventListener('submit', event => {
        event.preventDefault();
        done();
    });
    overlay.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        done();
    });

    show(values);
    return {element: overlay, focus: () => text.focus()};
}
