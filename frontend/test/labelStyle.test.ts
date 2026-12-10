import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MAX_SPEED, plainLabel, textOn} from '../src/labelStyle.ts';

test('label text stays readable on any background', () => {
    assert.equal(textOn('#ffffff'), '#000000');
    assert.equal(textOn('#ffee00'), '#000000');
    assert.equal(textOn('#000000'), '#ffffff');
    assert.equal(textOn('#0000cc'), '#ffffff');
});

test('a new label is plain, and blinking is limited', () => {
    assert.equal(plainLabel().blink, false);
    assert.equal(plainLabel().background, '');
    assert.ok(MAX_SPEED <= 3);
});
