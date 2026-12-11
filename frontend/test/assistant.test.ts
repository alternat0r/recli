import assert from 'node:assert/strict';
import {test} from 'node:test';
import {completion, instructions, invocation, mask, pieces, recent, shade} from '../src/assistant.ts';

test('only a line that starts with the name is for the AI', () => {
    assert.equal(invocation('ai', '@ai why did that fail?'), 'why did that fail?');
    assert.equal(invocation('Jarvis', '@jarvis  hello '), 'hello');
    assert.equal(invocation('ai', '@ai'), '');
    for (const line of ['@aix hello', '@a', 'echo @ai', ' @ai x', '@{a=1}', '@args', 'git log', '']) {
        assert.equal(invocation('ai', line), undefined, line);
    }
});

test('the name is offered after "@"', () => {
    assert.equal(completion('jarvis', '@'), 'jarvis ');
    assert.equal(completion('Jarvis', '@jar'), 'vis ');
    assert.equal(completion('jarvis', '@jarvis'), ' ');
    for (const typed of ['', 'a', '@x', '@jarvis ', '@jarvisx', 'echo @', '@{']) {
        assert.equal(completion('jarvis', typed), '', typed);
    }
});

test('the shade of an answer is a fifth of the way to the colour', () => {
    assert.equal(shade('#000000', '#64ff0a'), '20;51;2');
});

test('what looks secret is hidden', () => {
    for (const text of [
        'key sk-abcdefghijkl123', 'ghp_abcdefghijklmnopqrstuvwxyz', 'Authorization: Bearer abc.def.ghi12345',
        '$env:API_KEY = "hunter2hunter2"', 'mysql --password=hunter2hunter2', 'https://me:hunter2hunter2@example.com/x',
        '-----BEGIN RSA PRIVATE KEY-----\nhunter2hunter2\n-----END RSA PRIVATE KEY-----',
    ]) {
        assert.doesNotMatch(mask(text), /hunter2|abcdefghij|ghi12345/, text);
    }
    assert.equal(mask('PS C:\\> dir'), 'PS C:\\> dir');
});

test('only the end of the screen is kept', () => {
    const lines = Array.from({length: 100}, (_, i) => `line ${i}   `);
    const kept = recent([...lines, '', '  ']).split('\n');
    assert.equal(kept.length, 60);
    assert.equal(kept.at(-1), 'line 99');
    assert.ok(recent(['x'.repeat(10000)]).length <= 6000);
});

test('the screen goes only when it is given', () => {
    assert.doesNotMatch(instructions('ai', 'PowerShell'), /<terminal>|folder/);
    const told = instructions('ai', 'PowerShell', {folder: 'C:\\x', text: 'boom'});
    assert.match(told, /C:\\x[\s\S]*<terminal>\nboom\n<\/terminal>/);
});

test('commands are set apart from the words', () => {
    assert.deepEqual(pieces('Run:\n```powershell\ndir\n```\nDone.'),
        [{code: false, text: 'Run:'}, {code: true, text: 'dir'}, {code: false, text: 'Done.'}]);
    assert.deepEqual(pieces('```\nstill coming'), [{code: true, text: 'still coming'}]);
});
