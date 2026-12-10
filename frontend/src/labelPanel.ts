// The panel for editing one pane's label. Every change shows at once.

import {fonts, MAX_SPEED, MIN_SPEED, plainLabel, type LabelStyle} from './labelStyle';
import {button, colorField, counter, make, selectField, textField} from './ui';

export type Position = 'left' | 'center' | 'right';

export interface LabelValues extends LabelStyle {
    text: string;
    position: Position;
}

export function labelPanel(
    initial: LabelValues,
    suggestedBackground: string,
    changed: (values: LabelValues) => void,
    done: () => void,
) {
    const values = {...initial};
    const overlay = make('div', 'panel');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Label');
    const form = make('form');
    overlay.append(form);

    const row = (name: string, ...controls: HTMLElement[]) => {
        const line = make('div', 'row');
        line.append(make('span', 'name', name), ...controls);
        form.append(line);
    };
    const input = (type: string, name: string) => {
        const element = make('input');
        element.type = type;
        element.setAttribute('aria-label', name);
        return element;
    };
    const rate = make('output');
    const speed = input('range', 'Blink speed');
    Object.assign(speed, {min: String(MIN_SPEED), max: String(MAX_SPEED), step: '0.5'});
    const showSpeed = () => {
        speed.disabled = !values.blink;
        rate.textContent = `${values.speed} a second`;
    };
    const change = (update: Partial<LabelValues>) => {
        Object.assign(values, update);
        showSpeed();
        changed({...values});
    };

    const text = input('text', 'Text');
    Object.assign(text, {maxLength: 40, spellcheck: false, placeholder: 'No label'});
    text.addEventListener('input', () => change({text: text.value.trim()}));
    const used = counter(text);
    const position = selectField(
        [{value: 'left', label: 'Top left'}, {value: 'center', label: 'Top centre'}, {value: 'right', label: 'Top right'}],
        values.position, value => change({position: value as Position}));
    const font = selectField(
        fonts.map(name => ({value: name, label: name, font: name})),
        values.font, value => change({font: value}));
    const filled = input('checkbox', 'Background');
    // The colour to go back to when the background is switched on again.
    let picked = initial.background || suggestedBackground;
    // Picking a colour is a request for a background.
    const background = colorField(picked, value => {
        picked = value;
        filled.checked = true;
        change({background: value});
    }, () => {});
    filled.addEventListener('change', () => change({background: filled.checked ? picked : ''}));
    const blink = input('checkbox', 'Blink');
    blink.addEventListener('change', () => change({blink: blink.checked}));
    speed.addEventListener('input', () => change({speed: Number(speed.value)}));

    row('Text', textField(text, 'tag', used.element));
    row('Position', position.element);
    row('Font', font.element);
    row('Background', filled, background.element);
    row('Blink', blink);
    row('Speed', speed, rate);

    const show = () => {
        text.value = values.text;
        used.show();
        position.set(values.position);
        font.set(values.font);
        filled.checked = values.background !== '';
        background.set(picked);
        blink.checked = values.blink;
        speed.value = String(values.speed);
        showSpeed();
    };

    const footer = make('div', 'footer');
    const reset = button('plain', 'Reset style');
    reset.addEventListener('click', () => {
        picked = suggestedBackground;
        change(plainLabel());
        show();
    });
    const close = make('button', 'primary', 'Done');
    footer.append(reset, close);
    form.append(footer);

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

    show();
    return {element: overlay, focus: () => text.focus()};
}
