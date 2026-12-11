import {test} from 'node:test';
import assert from 'node:assert/strict';

import {pieces} from '../src/paths.ts';

const texts = (line: string) => pieces(line).map(piece => piece.text);

test('a drive takes the rest of the line, for names with spaces', () => {
    assert.deepEqual(pieces('at C:\\Program Files\\x.txt now')[0], {at: 3, text: 'C:\\Program Files\\x.txt now'});
});

test('relative names, endings and quoted names are looked at', () => {
    assert.deepEqual(texts('  src/main.go:12:5: undefined'), ['src/main.go:12:5:']);
    assert.deepEqual(texts('-a---  4 Dec  notes.txt'), ['notes.txt']);
    assert.deepEqual(texts('(see Program.cs(4,2))'), ['Program.cs(4,2))']);
    assert.ok(texts('File "my dir/a.py", line 3').includes('my dir/a.py'));
    assert.deepEqual(texts('/mnt/c/Users')[0], '/mnt/c/Users');
});

test('ordinary words and web addresses are left alone', () => {
    assert.deepEqual(texts('The build took 3.5 seconds. Done'), []);
    assert.deepEqual(texts('see https://example.com/a.html'), []);
});

test('one line does not ask about too much', () => {
    assert.equal(pieces('a.go '.repeat(100)).length, 20);
});
