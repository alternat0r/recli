import {test} from 'node:test';
import assert from 'node:assert/strict';

import {classify} from '../src/colorize.ts';

// What is coloured, and as what.
const coloured = (line: string) => classify(line).map(s => `${s.kind}:${line.slice(s.start, s.start + s.length)}`);

test('PowerShell listings', () => {
    for (const [line, want] of [
        ['d-----        10/12/2026   2:58 PM                build', ['folder:build']],
        ['d-r---         1/02/2026     09:04                My Documents   ', ['folder:My Documents']],
        ['-a----        10/12/2026   2:30 PM             78 notes.txt', ['document:notes.txt']],
        ['-a----        10-Dec-26   14:30         1048576 Setup.EXE', ['program:Setup.EXE']],
        ['d----          2026-12-10    14:30                v2.zip', ['folder:v2.zip']],
        ['l----          10/12/2026   2:30 PM                latest', ['link:latest']],
        ['-a----        10/12/2026   2:30 PM             92 .gitignore', []],
        ['Mode                 LastWriteTime         Length Name', []],
        ['    Directory: E:\\projects\\recli', ['heading:Directory: E:\\projects\\recli']],
    ] as const) {
        assert.deepEqual(coloured(line), want, line);
    }
});

test('Command Prompt listings', () => {
    for (const [line, want] of [
        ['10/12/2026  07:18 PM    <DIR>          .git', ['folder:.git']],
        ['10/12/2026  02:01 PM    <DIR>          Program Files', ['folder:Program Files']],
        ['10/12/2026  03:43 PM             2,807 admin.go', ['code:admin.go']],
        ['10.12.2026  15:43           1.048.576 backup.7z', ['archive:backup.7z']],
        ['10/12/2026  03:43 PM    <JUNCTION>     Application Data [C:\\Users\\x]', ['link:Application Data']],
        ['10/12/2026  03:43 PM               772 LICENSE', []],
        [' Directory of E:\\projects\\recli', ['heading:Directory of E:\\projects\\recli']],
        [' Volume in drive E is NVME', []],
        ['               8 File(s)         21,345 bytes', []],
    ] as const) {
        assert.deepEqual(coloured(line), want, line);
    }
});

test('errors and warnings, but not words in passing', () => {
    assert.equal(classify("'foo' is not recognized as an internal or external command,")[0].kind, 'error');
    assert.equal(classify('error: pathspec did not match')[0].kind, 'error');
    assert.equal(classify('WARNING: this is deprecated')[0].kind, 'warning');
    assert.deepEqual(classify('PS C:\\> echo no errors here'), []);
    assert.deepEqual(classify('errors.go'), []);
});
