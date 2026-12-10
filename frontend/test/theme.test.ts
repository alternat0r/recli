import {test} from 'node:test';
import assert from 'node:assert/strict';
import {swatch, theme} from '../src/theme.ts';

const channels = (value: string) => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));

test('every theme colour is a valid hex colour', () => {
    for (const colour of ['green', 'amber', 'white', '#ff00aa', '#000000']) {
        for (const [name, value] of Object.entries(theme(colour))) {
            assert.match(value, /^#[0-9a-f]{6}([0-9a-f]{2})?$/, `${colour} ${name}`);
        }
    }
});

test('each phosphor has its own dominant channel', () => {
    const [r, g, b] = channels(theme('green').foreground);
    assert.ok(g > r && g > b);
    const [red, green, blue] = channels(theme('amber').foreground);
    assert.ok(red > green && green > blue);
});

test('a custom colour is used as given, unless too dark to read', () => {
    assert.equal(swatch('#ff8800'), '#ff8800');
    assert.ok(channels(swatch('#000000')).every(v => v >= 90));
    const [r, , b] = channels(swatch('#000080'));
    assert.ok(b > r, 'a lightened colour keeps its hue');
});

test('an unknown colour falls back to green', () => {
    assert.deepEqual(theme('pink'), theme('green'));
});
