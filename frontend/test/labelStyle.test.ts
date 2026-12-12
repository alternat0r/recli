import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cycleSeconds, MAX_SPEED, plainLabel, textOn} from '../src/labelStyle.ts';

test('label text stays readable on any background', () => {
    assert.equal(textOn('#ffffff'), '#000000');
    assert.equal(textOn('#ffee00'), '#000000');
    assert.equal(textOn('#000000'), '#ffffff');
    assert.equal(textOn('#0000cc'), '#ffffff');
});

test('a new label is still, and flashing is limited', () => {
    assert.equal(plainLabel().animation, 'none');
    assert.equal(plainLabel().background, '');
    assert.ok(MAX_SPEED <= 3);
});

test('a marquee takes longer than a flash', () => {
    assert.equal(cycleSeconds('blink', 1), 1);
    assert.equal(cycleSeconds('blink', 2), 0.5);
    assert.equal(cycleSeconds('marquee', 1), 4);
});
