import {test} from 'node:test';
import assert from 'node:assert/strict';

import {parse, restore, save, saved, worthRestoring, type SavedPane} from '../src/session.ts';
import {plainLabel} from '../src/labelStyle.ts';
import type {Node} from '../src/layout.ts';

const pane = (name: string): SavedPane =>
    ({shell: 'cmd', colour: 'amber', labelPosition: 'left', name, style: plainLabel(), folder: 'C:\\work'});

test('a layout survives being saved and read back', () => {
    const root: Node = {direction: 'row', ratio: 0.3, first: {pane: 1}, second: {direction: 'column', ratio: 0.5, first: {pane: 2}, second: {pane: 3}}};
    const text = JSON.stringify(save(root, id => pane(`p${id}`)));
    const read = parse(text)!;
    assert.deepEqual(saved(read).map(p => p.name), ['p1', 'p2', 'p3']);
    let next = 0;
    assert.deepEqual(restore(read, () => ++next), root);
});

test('nonsense is refused or made safe', () => {
    for (const text of ['', 'null', '{}', '[1]', '{"direction":"row","first":{"pane":{}}}']) {
        assert.equal(parse(text), undefined, text);
    }
    const [read] = saved(parse('{"pane":{"shell":"calc.exe","colour":"url(x)","style":{"speed":99,"font":"x\\"y"}}}')!);
    assert.equal(read.shell, 'powershell');
    assert.equal(read.colour, 'green');
    assert.equal(read.style.speed, 3);
    assert.equal(read.style.font, 'VT323');
});

test('only a session that differs from a fresh start is offered', () => {
    const fresh = {shell: 'cmd', colour: 'amber', folder: 'c:\\work'};
    assert.equal(worthRestoring({pane: pane('')}, fresh), false);
    assert.equal(worthRestoring({pane: pane('web')}, fresh), true);
    assert.equal(worthRestoring({pane: {...pane(''), folder: 'D:\\'}}, fresh), true);
});
