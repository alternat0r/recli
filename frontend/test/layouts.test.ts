import {test} from 'node:test';
import assert from 'node:assert/strict';

import {MAX_LAYOUTS, parse, put, without} from '../src/layouts.ts';
import type {SavedNode} from '../src/session.ts';

const one: SavedNode = {pane: {shell: 'cmd', colour: 'amber', labelPosition: 'center', labels: [], folder: 'C:\\work'}};

test('layouts are kept by name, in order, and replaced', () => {
    let kept = put(put([], 'Work', one)!, 'Admin', one)!;
    assert.deepEqual(kept.map(l => l.name), ['Admin', 'Work']);
    kept = put(kept, 'work', {direction: 'row', ratio: 0.5, first: one, second: one})!;
    assert.deepEqual(kept.map(l => l.name), ['Admin', 'work']);
    assert.deepEqual(without(kept, 'ADMIN').map(l => l.name), ['work']);
});

test('there is only room for so many', () => {
    let kept = parse('[]');
    for (let i = 0; i < MAX_LAYOUTS; i++) kept = put(kept, `layout ${i}`, one)!;
    assert.equal(put(kept, 'one more', one), undefined);
    assert.ok(put(kept, 'layout 3', one)); // replacing one is still allowed
});

test('what is read back is checked', () => {
    assert.deepEqual(parse('nonsense'), []);
    assert.deepEqual(parse('{"name":"x"}'), []);
    const kept = parse(JSON.stringify([{name: 'good', layout: one}, {name: '', layout: one}, {name: 'bad', layout: {}}, null]));
    assert.deepEqual(kept.map(l => l.name), ['good']);
    assert.equal(parse(JSON.stringify(kept))[0].layout && 'pane' in kept[0].layout, true);
});
