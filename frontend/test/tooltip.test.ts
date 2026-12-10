import {test} from 'node:test';
import assert from 'node:assert/strict';

import {place} from '../src/tooltip.ts';

const view = {width: 800, height: 600};
const size = {width: 100, height: 30};

test('a message sits centred below what it is about', () => {
    assert.deepEqual(place({left: 200, top: 40, width: 20, height: 20}, size, view), {left: 160, top: 66});
});

test('it stays inside the window, and goes above at the bottom', () => {
    assert.equal(place({left: 790, top: 40, width: 10, height: 20}, size, view).left, 696);
    assert.equal(place({left: 0, top: 40, width: 10, height: 20}, size, view).left, 4);
    assert.equal(place({left: 200, top: 580, width: 20, height: 20}, size, view).top, 544);
});
