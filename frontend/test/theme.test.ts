import {test} from 'node:test';
import assert from 'node:assert/strict';
import {theme} from '../src/theme.ts';

test('every theme colour is a valid hex colour', () => {
    for (const colour of ['green', 'amber', 'white'] as const) {
        for (const [name, value] of Object.entries(theme(colour))) {
            assert.match(value, /^#[0-9a-f]{6}([0-9a-f]{2})?$/, `${colour} ${name}`);
        }
    }
});

test('each phosphor has its own dominant channel', () => {
    const channels = (value: string) => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
    const [r, g, b] = channels(theme('green').foreground);
    assert.ok(g > r && g > b);
    const [red, green, blue] = channels(theme('amber').foreground);
    assert.ok(red > green && green > blue);
});
