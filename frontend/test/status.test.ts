import {test} from 'node:test';
import assert from 'node:assert/strict';

import {clock, count, downloading, duration, isCharacter, plainNotes, items, size, statistics, type Choices, type Readings} from '../src/statusText.ts';

test('times, sizes and counts are written plainly', () => {
    const at = new Date(2026, 11, 11, 0, 5, 9);
    assert.equal(clock(at, '24', true), '00:05:09');
    assert.equal(clock(at, '12', false), '12:05 AM');
    assert.equal(size(1536 * 1024 ** 2), '1.5 GB');
    assert.equal(size(900 * 1024 ** 2), '900 MB');
    assert.equal(duration(59), '0m');
    assert.equal(duration(3 * 3600 + 120), '3h 2m');
    assert.equal(duration(50 * 3600), '2d 2h');
    assert.equal(count(1234567), '1,234,567');
});

const none: Choices = {
    statusClock: false, statusDate: false, statusCPU: false, statusMemory: false, statusGPU: false,
    statusTyped: false, statusUptime: false, statusFolder: false, statusVersion: false, statusHours: '24', statusSeconds: false,
};
const readings: Readings = {
    version: '1.2.3',
    now: new Date(2026, 11, 11, 9, 30), cpu: 12.4, gpu: -1, memoryFree: 8 * 1024 ** 3, memoryTotal: 16 * 1024 ** 3,
    uptime: 60, typed: 5, folder: 'C:\\work',
};

test('only what is turned on is shown', () => {
    assert.deepEqual(items(none, readings), []);
    const shown = items({...none, statusCPU: true, statusGPU: true, statusTyped: true, statusClock: true}, readings);
    assert.deepEqual(shown.map(item => item.text), ['CPU 12%', 'GPU –', 'Typed 5', '09:30']);
    assert.equal(items({...none, statusTyped: true}, {...readings, typedEver: 2000})[0].text, 'Typed 5 (2,000 all time)');
});

test('the totals are listed', () => {
    const totals = {firstUsed: 0, launches: 3, open: 7200, active: 30, longest: 3600, typed: 12345, commands: 8, terminals: 5};
    const shown = Object.fromEntries(statistics(totals));
    assert.equal(shown['Using Recli since'], '–');
    assert.equal(shown['Time open'], '2h 0m');
    assert.equal(shown['Time typing'], 'less than a minute');
    assert.equal(shown['Characters typed'], '12,345');
    const first = new Date(2026, 11, 1, 8, 5).getTime() / 1000;
    assert.equal(statistics({...totals, firstUsed: first})[0][1], 'Tue 1 Dec 2026, 08:05');
});

test('a download says how far it is', () => {
    assert.deepEqual(downloading(0, 13 * 1024 ** 2), [0, 'Downloading… 0% (0.0 of 13.0 MB)']);
    assert.equal(downloading(13 * 1024 ** 2, 13 * 1024 ** 2)[0], 1);
    assert.equal(downloading(2 * 1024 ** 2, -1)[1], 'Downloading… 2 MB');
});

test('release notes lose what the box cannot use', () => {
    assert.equal(plainNotes('**Full Changelog**: https://example.com/compare/v1...v2'), '');
    assert.equal(plainNotes('**New**: tabs\n\n**Full Changelog**: https://x/y'), 'New: tabs');
});

test('the version is shown only when asked for', () => {
    assert.deepEqual(items({...none, statusVersion: true}, readings).map(item => item.text), ['Recli 1.2.3']);
    assert.deepEqual(items(none, readings), []);
});

test('characters are counted, keys that only do something are not', () => {
    const key = (name: string, held: Partial<{ctrlKey: boolean; altKey: boolean; graph: boolean}> = {}) => isCharacter({
        key: name, ctrlKey: !!held.ctrlKey, altKey: !!held.altKey, metaKey: false, getModifierState: () => !!held.graph,
    });
    assert.ok(key('a') && key(' ') && key('é') && key('@', {ctrlKey: true, altKey: true, graph: true}));
    assert.ok(!key('Enter') && !key('ArrowUp') && !key('c', {ctrlKey: true}));
});
