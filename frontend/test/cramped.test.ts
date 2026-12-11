import {test} from 'node:test';
import assert from 'node:assert/strict';

import {cramped, room} from '../src/cramped.ts';

test('a narrow or short terminal leaves little room to type', () => {
    assert.ok(cramped(39, 30));
    assert.ok(cramped(100, 5));
    assert.ok(!cramped(40, 6));
});

test('the room is what is left of the pixels', () => {
    const cell = {width: 10, height: 20};
    assert.deepEqual(room({width: 275, height: 190}, {width: 22, height: 40}, cell), {cols: 25, rows: 7});
    assert.deepEqual(room({width: 5, height: 5}, {width: 22, height: 40}, cell), {cols: 0, rows: 0});
});
