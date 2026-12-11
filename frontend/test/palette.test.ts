import {test} from 'node:test';
import assert from 'node:assert/strict';

import {search} from '../src/paletteSearch.ts';

const commands = ['Split right', 'Split down', 'Focus right', 'History', 'Open layout: Work (right side)']
    .map(name => ({name}));
const found = (typed: string) => search(commands, typed).map(command => command.name);

test('nothing typed gives everything, in order', () => {
    assert.deepEqual(found('  '), commands.map(command => command.name));
});

test('every word must be there, in any order and any case', () => {
    assert.deepEqual(found('RIGHT split'), ['Split right']);
    assert.deepEqual(found('split left'), []);
});

test('a name beginning with it comes first, then words, then the middle of words', () => {
    assert.deepEqual(found('s'), ['Split right', 'Split down', 'Open layout: Work (right side)', 'Focus right', 'History']);
});

test('initials find a command', () => {
    assert.deepEqual(found('sd'), ['Split down']);
    assert.deepEqual(found('olw'), ['Open layout: Work (right side)']);
});
