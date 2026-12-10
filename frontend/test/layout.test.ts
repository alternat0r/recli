import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arrange, GAP, heir, neighbour, panes, remove, split, type Node} from '../src/layout.ts';

// Pane 1 on the left; panes 2 (top) and 3 (bottom) on the right.
const three = (): Node => split(split({pane: 1}, 1, 'row', 2), 2, 'column', 3);
const area = {x: 0, y: 0, width: 804, height: 604};

test('split places the new pane after the old one, at any depth', () => {
    assert.deepEqual(panes(three()), [1, 2, 3]);
    const {rects, dividers} = arrange(three(), area);
    assert.deepEqual(rects.get(1), {x: 0, y: 0, width: 400, height: 604});
    assert.deepEqual(rects.get(2), {x: 400 + GAP, y: 0, width: 400, height: 300});
    assert.deepEqual(rects.get(3), {x: 400 + GAP, y: 300 + GAP, width: 400, height: 300});
    assert.equal(dividers.length, 2);
});

test('removing a pane gives its space to its neighbour', () => {
    const left = remove(three(), 2)!;
    assert.deepEqual(panes(left), [1, 3]);
    assert.equal(arrange(left, area).rects.get(3)!.height, 604);
    assert.equal(remove({pane: 1}, 1), null);
});

test('heir is the pane next to the closed one', () => {
    assert.equal(heir(three(), 3), 2);
    assert.equal(heir(three(), 2), 3);
    assert.equal(heir(three(), 1), 2);
});

test('neighbour moves between panes and stops at the edges', () => {
    const {rects} = arrange(three(), area);
    assert.equal(neighbour(rects, 1, 'right'), 2);
    assert.equal(neighbour(rects, 3, 'left'), 1);
    assert.equal(neighbour(rects, 2, 'down'), 3);
    assert.equal(neighbour(rects, 3, 'up'), 2);
    assert.equal(neighbour(rects, 1, 'left'), undefined);
    assert.equal(neighbour(rects, 2, 'up'), undefined);
});
