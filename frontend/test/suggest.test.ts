import {test} from 'node:test';
import assert from 'node:assert/strict';

import {forget, remember, rest, typedAfter, typedOn, type Screen} from '../src/suggest.ts';

test('the newest command that starts the same way is offered', () => {
    forget();
    remember('powershell', 'git status');
    remember('powershell', 'git stash pop');
    assert.equal(rest('powershell', 'git st'), 'ash pop');
    assert.equal(rest('powershell', 'git stat'), 'us');
    remember('powershell', 'git status'); // run again, so newest again
    assert.equal(rest('powershell', 'git st'), 'atus');
    assert.equal(rest('powershell', 'GIT STAT'), 'us');
    assert.equal(rest('powershell', 'git status'), '');
    assert.equal(rest('powershell', ''), '');
    assert.equal(rest('cmd', 'git'), '', 'each shell has its own');
});

test('private and many-line commands are not kept', () => {
    forget();
    remember('cmd', ' secret');
    remember('cmd', 'echo a\necho b');
    assert.equal(rest('cmd', 'e'), '');
    assert.equal(rest('cmd', ' s'), '');
});

test('what is typed follows the prompt', () => {
    assert.equal(typedAfter('powershell', 'PS C:\\Users\\x> dir '), 'dir ');
    assert.equal(typedAfter('powershell', 'PS HKLM:\\> ls > a.txt'), 'ls > a.txt');
    assert.equal(typedAfter('cmd', 'C:\\Program Files>dir'), 'dir');
    assert.equal(typedAfter('powershell', '>>> print(1)'), '');
    assert.equal(typedAfter('cmd', 'Overwrite? (Yes/No/All): y'), '');
});

test('nothing is read unless the cursor is at the end of the command', () => {
    const line = (text: string, isWrapped = false) => ({
        isWrapped,
        translateToString: (trim?: boolean, start = 0, end = 20) => {
            const cut = text.padEnd(20).slice(start, end);
            return trim ? cut.trimEnd() : cut;
        },
    });
    const screen = (lines: ReturnType<typeof line>[], cursorX: number, cursorY = 0): Screen =>
        ({type: 'normal', baseY: 0, cursorY, cursorX, getLine: y => lines[y]});

    assert.equal(typedOn('powershell', screen([line('PS C:\\> git ')], 12)), 'git ');
    assert.equal(typedOn('powershell', screen([line('PS C:\\> git')], 9)), '');
    assert.equal(typedOn('powershell', screen([line('PS C:\\> echo 1234567'), line('890', true)], 3, 1)), 'echo 1234567890');
    // A real terminal keeps the spaces written over erased text, even when asked to trim.
    const erased = {isWrapped: false, translateToString: (_?: boolean, start = 0, end = 20) => 'PS C:\\> git         '.slice(start, end)};
    assert.equal(typedOn('powershell', screen([erased], 11)), 'git');
});
