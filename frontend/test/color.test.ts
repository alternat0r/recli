import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isHex, toHex, toHsl} from '../src/color.ts';

test('known colours convert both ways', () => {
    assert.deepEqual(toHsl('#ff0000'), {h: 0, s: 100, l: 50});
    assert.deepEqual(toHsl('#808080'), {h: 0, s: 0, l: 50});
    assert.equal(toHex({h: 120, s: 100, l: 50}), '#00ff00');
    assert.equal(toHex({h: 240, s: 100, l: 50}), '#0000ff');
});

test('a round trip stays close to the original', () => {
    for (const hex of ['#33ff66', '#ffb000', '#e8f0e8', '#102030']) {
        const back = toHex(toHsl(hex));
        for (const i of [1, 3, 5]) {
            const difference = parseInt(hex.slice(i, i + 2), 16) - parseInt(back.slice(i, i + 2), 16);
            assert.ok(Math.abs(difference) <= 3, `${hex} came back as ${back}`);
        }
    }
});

test('only full hex colours are accepted', () => {
    assert.ok(isHex('#AbCdEf'));
    for (const bad of ['', '#fff', 'ff0000', '#gg0000']) assert.ok(!isHex(bad), bad);
});
