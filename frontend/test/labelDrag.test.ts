import {test} from 'node:test';
import assert from 'node:assert/strict';

import {arrange, nearest, places, snap} from '../src/labelDrag.ts';

test('a label catches at the left, middle and right, and stays inside', () => {
    assert.equal(snap(5, 100, 600), 0);
    assert.equal(snap(245, 100, 600), 250);
    assert.equal(snap(495, 100, 600), 500);
    assert.equal(snap(150, 100, 600), 150);
    assert.equal(snap(-40, 100, 600), 0);
    assert.equal(snap(900, 100, 600), 500);
});

test('a dragged label pushes its neighbour, then passes it', () => {
    // The first, 100 wide, is dragged towards one at 250.
    const right = {index: 0, rightwards: true};
    assert.deepEqual(arrange([100, 100], [180, 250], 600, 6, right), [180, 286]);
    assert.deepEqual(arrange([100, 100], [210, 250], 600, 6, right), [356, 250]);
});

test('a wide label can pass a narrow one against the edge', () => {
    assert.deepEqual(arrange([40, 100], [0, 0], 600, 6, {index: 1, rightwards: false}), [106, 0]);
    assert.deepEqual(arrange([40, 100], [560, 500], 600, 6, {index: 1, rightwards: true}), [454, 500]);
});

test('labels never overlap or leave the bar', () => {
    assert.deepEqual(arrange([100, 100], [500, 500], 600, 6), [394, 500]);
});

test('places put the labels back where they were', () => {
    // As the layout does it: the spare width shared out by the differences.
    const widths = [100, 60, 80], lefts = [20, 200, 520], room = 600, gap = 6;
    const spare = room - 240 - 12;
    const at = places(widths, lefts, room, gap);
    assert.deepEqual(at.map((p, i) => Math.round(p * spare + widths.slice(0, i).reduce((s, w) => s + w + gap, 0))), lefts);
    assert.ok(Math.abs(places([100], [250], 600, 6)[0] - 0.5) < 1e-5);
});

test('labels against the same edge keep their order', () => {
    // The second is left of the first, both against the right, then the left.
    for (const lefts of [[500, 394], [106, 0]]) {
        const [first, second] = places([100, 100], lefts, 600, 6);
        assert.ok(second < first && second >= 0 && first <= 1, `${second} ${first}`);
    }
});

test('each place belongs to a third of the bar', () => {
    assert.deepEqual([0, 0.4, 0.9].map(nearest), ['left', 'center', 'right']);
});
