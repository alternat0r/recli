import {test} from 'node:test';
import assert from 'node:assert/strict';

import {readReport} from '../src/report.ts';
import {typedAfter} from '../src/suggest.ts';

const code = (text: string) => Buffer.from(text).toString('base64');

test('both sorts of report are read', () => {
    assert.equal(readReport([code('{"command":"dir"}')]).command, 'dir');
    assert.deepEqual(readReport(['b', '2', code('ls "ü"\nexit')], new Date(0)),
        {command: 'ls "ü"\nexit', started: '1970-01-01T00:00:00.000Z', seconds: 0, failed: true, exitCode: 2});
});

test('what is typed is found after each shell\'s prompt', () => {
    assert.equal(typedAfter('gitbash', '$ git st'), 'git st');
    assert.equal(typedAfter('wsl', 'kim@pc:/mnt/c/a b$ ls -l'), 'ls -l');
    assert.equal(typedAfter('wsl', 'root@pc:~# apt'), 'apt');
    assert.equal(typedAfter('powershell', 'PS C:\\x> dir'), 'dir');
    assert.equal(typedAfter('cmd', 'C:\\x>dir'), 'dir');
    assert.equal(typedAfter('gitbash', 'some output'), '');
});
