import {test} from 'node:test';
import assert from 'node:assert/strict';

import {Animator, tokenize, type Mode} from '../src/animate.ts';

// A one-row-aware stand-in for a terminal: text, carriage return, line feed and
// "cursor back", which is all the animator itself adds.
function fakeScreen(cols = 20) {
    const lines: string[][] = [[]];
    let x = 0;
    let writes = 0;
    let unfinished = ''; // a real terminal waits for the rest of a sequence
    return {
        cols: () => cols,
        cursorX: () => x,
        fullScreen: () => false,
        write(data: string | Uint8Array, done?: () => void) {
            writes++;
            let text = unfinished + String(data);
            unfinished = /\x1b(\[[\d;]*)?$/.exec(text)?.[0] ?? '';
            text = text.slice(0, text.length - unfinished.length);
            for (let i = 0; i < text.length;) {
                const sequence = /^\x1b(?:\[(\d*)([A-Za-z])|\][^\x07]*\x07)/.exec(text.slice(i));
                if (sequence) {
                    if (sequence[2] === 'D') x -= Number(sequence[1]);
                    i += sequence[0].length;
                    continue;
                }
                const c = text[i++];
                if (c === '\r') x = 0;
                else if (c === '\n') lines.push([]);
                else lines.at(-1)![x++] = c;
            }
            done?.();
        },
        text: () => lines.map(line => line.join('')).join('\n'),
        writes: () => writes,
    };
}

function run(mode: Mode, output: string[], cols = 20) {
    const screen = fakeScreen(cols);
    const steps: (() => void)[] = [];
    const animator = new Animator(screen, () => mode, step => steps.push(step), () => 0);
    for (const part of output) animator.push(new TextEncoder().encode(part));
    const seen: string[] = [];
    let count = 0;
    while (steps.length && count++ < 5000) {
        steps.shift()!();
        seen.push(screen.text());
    }
    return {screen, animator, seen, steps};
}

const output = ['PS> dir\r\n', 'Directory of C:\\work\r\n\x1b[3', '2mfile-one.txt\x1b[0m  ok\r\n', '\x1b]9;9;C:\\\x07done'];
const result = 'PS> dir\nDirectory of C:\\work\nfile-one.txt  ok\ndone';

test('whatever the effect, the screen ends up as written at once', () => {
    for (const mode of ['off', 'typing', 'decode'] as const) {
        assert.equal(run(mode, output, 40).screen.text(), result, mode);
    }
});

test('typing reveals a little at a time', () => {
    const {seen} = run('typing', ['abcdefghijklmnop']);
    assert.deepEqual(seen.slice(0, 3), ['abcd', 'abcdefgh', 'abcdefghijkl']);
});

test('decode shows stand-ins first and the real text over them', () => {
    const {seen} = run('decode', ['secret words']);
    assert.equal(seen[0], '000000 00000');
    assert.equal(seen[1], 'secr00 00000');
    assert.equal(seen.at(-1), 'secret words');
});

test('typing a line is echoed at once, and Enter brings the effect back', () => {
    const {screen, animator, steps} = run('typing', []);
    animator.typed('d');
    animator.push(new TextEncoder().encode('d'));
    assert.equal(screen.text(), 'd');
    assert.equal(steps.length, 0);
    animator.typed('\r');
    animator.push(new TextEncoder().encode('\r\noutput of the command'));
    assert.equal(steps.length, 1);
    animator.typed('x'); // a key shows the rest at once
    assert.equal(screen.text(), 'd\noutput of the command');
});

test('the terminal answering the shell is not typing', () => {
    const {animator, steps} = run('typing', []);
    animator.typed('\x1b[12;1R');
    animator.typed('\x1b[I');
    animator.push(new TextEncoder().encode('still animated'));
    assert.equal(steps.length, 1);
});

test('a great deal of output is not animated', () => {
    const {screen, steps} = run('decode', ['x'.repeat(20000)], 30000);
    assert.equal(screen.text().length, 20000);
    assert.equal(steps.length, 0);
});

test('an escape sequence split between two chunks stays whole', () => {
    assert.deepEqual(tokenize('a\x1b[3').rest, '\x1b[3');
    assert.deepEqual(tokenize('\x1b]7777;t;e30=\x1b\\z').tokens.map(t => t.shown), [false, true]);
});
