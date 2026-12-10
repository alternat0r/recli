import {test} from 'node:test';
import assert from 'node:assert/strict';

import {shot, step} from '../src/shoot.ts';

test('a shot has its parts, and a heavy one more of them', () => {
    const light = shot(10, 20, 1, false);
    for (const kind of ['flash', 'hole', 'spark', 'smoke', 'casing']) {
        assert.ok(light.some(p => p.kind === kind), kind);
    }
    assert.ok(shot(10, 20, 1, true).length > light.length);
});

test('everything is gone before long, and never piles up', () => {
    let particles = shot(0, 0, 1, true);
    for (let i = 0; i < 100; i++) particles = step([...particles, ...shot(0, 0, 1, false)], 0.001);
    assert.ok(particles.length <= 500);
    for (let t = 0; t < 2; t += 0.05) particles = step(particles, 0.05);
    assert.deepEqual(particles, []);
});
