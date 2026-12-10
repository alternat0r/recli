import {test} from 'node:test';
import assert from 'node:assert/strict';
import {format, matches, parse} from '../src/keys.ts';

const press = (code: string, mods = '') => ({
    code,
    ctrlKey: mods.includes('c'),
    altKey: mods.includes('a'),
    shiftKey: mods.includes('s'),
});

test('a binding matches its keys and no others', () => {
    const chord = parse('Alt+Shift+Plus')!;
    assert.ok(matches(chord, press('Equal', 'as')));
    assert.ok(matches(chord, press('NumpadAdd', 'as')));
    assert.ok(!matches(chord, press('Equal', 'a')));
    // Ctrl+Alt is AltGr on many keyboards.
    assert.ok(!matches(chord, press('Equal', 'cas')));
});

test('names are not case sensitive', () => {
    assert.ok(matches(parse('ctrl + SHIFT + w')!, press('KeyW', 'cs')));
    assert.ok(matches(parse('f2')!, press('F2')));
});

test('unusable bindings are rejected', () => {
    for (const bad of ['', 'Z', 'Shift+A', 'Meta+A', 'Alt+Wat', 'Alt+']) assert.equal(parse(bad), undefined, bad);
});

test('a pressed key is named so that it reads back', () => {
    assert.equal(format(press('Equal', 'as')), 'Alt+Shift+Plus');
    assert.equal(format(press('ArrowLeft', 'a')), 'Alt+Left');
    assert.equal(format(press('KeyW', 'cs')), 'Ctrl+Shift+W');
    assert.equal(format(press('F11')), 'F11');
    // Modifiers alone, and plain letters, cannot be bound.
    assert.equal(format(press('AltLeft', 'a')), undefined);
    assert.equal(format(press('KeyA')), undefined);
});
