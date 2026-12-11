import {test} from 'node:test';
import assert from 'node:assert/strict';

import {findLinks, pasteWarning} from '../src/paste.ts';
import {schemes, terminalTheme, theme} from '../src/theme.ts';

const both = {warnMultiLinePaste: true, warnLargePaste: true};

test('several lines, or a line that would run, are asked about', () => {
    assert.equal(pasteWarning('dir', both), undefined);
    assert.match(pasteWarning('dir\r\ndel x', both)!, /2 lines/);
    assert.match(pasteWarning('dir\n', both)!, /ends with Enter/);
    assert.equal(pasteWarning('a\nb', {...both, warnMultiLinePaste: false}), undefined);
});

test('a lot of text is asked about', () => {
    assert.match(pasteWarning('x'.repeat(6000), both)!, /6 KB/);
    assert.equal(pasteWarning('x'.repeat(6000), {...both, warnLargePaste: false}), undefined);
    assert.match(pasteWarning('x'.repeat(3 * 1024 * 1024), both)!, /3\.0 MB/);
    // Many lines of it say how much, as well as how many.
    assert.match(pasteWarning('dir\n'.repeat(3000), both)!, /3000 lines \(12 KB\)/);
    assert.doesNotMatch(pasteWarning('dir\n'.repeat(3000), {...both, warnLargePaste: false})!, /KB/);
});

test('addresses are found without the punctuation around them', () => {
    const line = 'see (https://example.com/a_(b)), or http://localhost:3000/x?y=1.';
    assert.deepEqual(findLinks(line).map(l => l.url), ['https://example.com/a_(b)', 'http://localhost:3000/x?y=1']);
    assert.equal(line.slice(findLinks(line)[0].at).startsWith('https://'), true);
    assert.deepEqual(findLinks('file:///c:/x and javascript:alert(1)'), []);
});

test('every scheme has a full set of colours, and phosphor follows the pane', () => {
    for (const {name, colours} of Object.values(schemes)) {
        for (const [part, value] of Object.entries(colours)) assert.match(value, /^#[0-9a-f]{6}(55)?$/, `${name} ${part}`);
    }
    assert.deepEqual(terminalTheme('amber', 'phosphor'), theme('amber'));
    assert.equal(terminalTheme('amber', 'campbell').background, '#0c0c0c');
});
