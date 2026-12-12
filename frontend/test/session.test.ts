import {test} from 'node:test';
import assert from 'node:assert/strict';

import {parse, restore, save, saved, worthRestoring, type SavedPane} from '../src/session.ts';
import {emptyLabels} from '../src/labelStyle.ts';
import type {Node} from '../src/layout.ts';

const pane = (name: string): SavedPane => {
    const labels = emptyLabels('left');
    labels[0].text = name;
    return {shell: 'cmd', colour: 'amber', labelPosition: 'left', labels, folder: 'C:\\work'};
};

test('a layout survives being saved and read back', () => {
    const root: Node = {direction: 'row', ratio: 0.3, first: {pane: 1}, second: {direction: 'column', ratio: 0.5, first: {pane: 2}, second: {pane: 3}}};
    const text = JSON.stringify(save(root, id => pane(`p${id}`)));
    const read = parse(text)!;
    assert.deepEqual(saved(read).map(p => p.labels[0].text), ['p1', 'p2', 'p3']);
    let next = 0;
    assert.deepEqual(restore(read, () => ++next), root);
});

test('nonsense is refused or made safe', () => {
    for (const text of ['', 'null', '{}', '[1]', '{"direction":"row","first":{"pane":{}}}']) {
        assert.equal(parse(text), undefined, text);
    }
    const [read] = saved(parse('{"pane":{"shell":"calc.exe","colour":"url(x)","labels":[{"speed":99,"font":"x\\"y"}]}}')!);
    assert.equal(read.shell, 'powershell');
    assert.equal(read.colour, 'green');
    assert.equal(read.labels[0].speed, 3);
    assert.equal(read.labels[0].font, 'VT323');
});

test('no more than three labels, each of at most 40 characters', () => {
    const labels = Array.from({length: 5}, (_, i) => ({text: `${i}`.repeat(60)}));
    const [read] = saved(parse(JSON.stringify({pane: {labels}}))!);
    assert.deepEqual(read.labels.map(l => l.text.length), [40, 40, 40]);
    assert.deepEqual(read.labels.map(l => l.position), ['center', 'left', 'right']);
});

test('a session with one label, as saved before, keeps it', () => {
    const [read] = saved(parse('{"pane":{"name":"build","labelPosition":"right","style":{"blink":true}}}')!);
    assert.deepEqual(read.labels.map(l => l.text), ['build', '', '']);
    assert.equal(read.labels[0].position, 'right');
    assert.equal(read.labels[0].animation, 'blink');
});

test('an animation is kept, and one it does not know gives a still label', () => {
    const [read] = saved(parse('{"pane":{"labels":[{"text":"web","animation":"marquee"},{"text":"api","animation":"spin"}]}}')!);
    assert.equal(read.labels[0].animation, 'marquee');
    assert.equal(read.labels[1].animation, 'none');
});

test('only a session that differs from a fresh start is offered', () => {
    const fresh = {shell: 'cmd', colour: 'amber', folder: 'c:\\work'};
    assert.equal(worthRestoring({pane: pane('')}, fresh), false);
    assert.equal(worthRestoring({pane: pane('web')}, fresh), true);
    assert.equal(worthRestoring({pane: {...pane(''), folder: 'D:\\'}}, fresh), true);
});
