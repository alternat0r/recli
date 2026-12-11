import {test} from 'node:test';
import assert from 'node:assert/strict';

import {others, shared} from '../src/broadcast.ts';

test('keys and pasted text are shared, a terminal\'s own reports are not', () => {
    assert.equal(shared('a'), 'a');
    assert.equal(shared('\r'), '\r');
    assert.equal(shared('\x1b[A'), '\x1b[A'); // an arrow key
    assert.equal(shared('\x1b[200~dir\x1b[201~'), 'dir');
    assert.equal(shared('\x1b[12;40R'), '');
    assert.equal(shared('\x1b[<0;3;4M'), '');
    assert.equal(shared('\x1b[I'), '');
});

test('only terminals that can be seen receive it', () => {
    const none = () => false;
    assert.deepEqual(others(1, [1, 2, 3], none, 0), [2, 3]);
    assert.deepEqual(others(1, [1, 2, 3], id => id === 3, 0), [2]);
    assert.deepEqual(others(3, [1, 2, 3], id => id === 3, 0), []); // typed in its own window
    assert.deepEqual(others(1, [1, 2, 3], none, 1), []); // the rest are hidden by zoom
});
