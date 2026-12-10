// Draws the Recli icon and writes it where Wails and the installer expect it:
//   node build/icon/make-icon.mjs
// Needs Microsoft Edge, which turns the drawing into pictures.
//
// The idea: a retro screen with a prompt, circled by a ring of rebirth that
// rises into phoenix wings, in the amber and green of the app.

import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const build = join(dirname(fileURLToPath(import.meta.url)), '..');

const CX = 512;
const CY = 536;
const point = (angle, radius) => {
    const a = (angle * Math.PI) / 180;
    return `${(CX + radius * Math.cos(a)).toFixed(1)} ${(CY + radius * Math.sin(a)).toFixed(1)}`;
};
const arc = (from, to, radius) =>
    `M ${point(from, radius)} A ${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(to, radius)}`;

// One wing: feathers that leave the ring and sweep upwards, longest at the top.
const wing = () => [0, 1, 2, 3, 4].map(i => {
    const base = 118 + i * 19;
    const reach = 392 + i * 15;
    return `<path d="M ${point(base, 268)}
        Q ${point(base + 6, reach + 20)} ${point(base + 36, reach)}
        Q ${point(base + 20, reach - 62)} ${point(base + 15, 270)} Z"
        fill="url(#feather)" opacity="${(0.72 + i * 0.07).toFixed(2)}"/>`;
}).join('\n');

const defs = `
<defs>
  <linearGradient id="case" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#233029"/><stop offset="1" stop-color="#050807"/>
  </linearGradient>
  <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#9affc0"/><stop offset="0.45" stop-color="#1c4a30"/>
    <stop offset="1" stop-color="#ffb000"/>
  </linearGradient>
  <radialGradient id="screen" cx="0.5" cy="0.52" r="0.6">
    <stop offset="0" stop-color="#12492a"/><stop offset="0.7" stop-color="#07190f"/>
    <stop offset="1" stop-color="#020805"/>
  </radialGradient>
  <linearGradient id="ring" gradientUnits="userSpaceOnUse" x1="512" y1="810" x2="512" y2="270">
    <stop offset="0" stop-color="#ff5a1f"/><stop offset="0.4" stop-color="#ffb000"/>
    <stop offset="1" stop-color="#33ff66"/>
  </linearGradient>
  <linearGradient id="feather" gradientUnits="userSpaceOnUse" x1="512" y1="880" x2="300" y2="180">
    <stop offset="0" stop-color="#ff4d1a"/><stop offset="0.5" stop-color="#ffb000"/>
    <stop offset="1" stop-color="#ffe58a"/>
  </linearGradient>
  <linearGradient id="prompt" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#f1fff4"/><stop offset="1" stop-color="#33ff66"/>
  </linearGradient>
  <pattern id="scan" width="16" height="12" patternUnits="userSpaceOnUse">
    <rect width="16" height="5" fill="#000" opacity="0.28"/>
  </pattern>
  <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
    <feGaussianBlur stdDeviation="13" result="blur"/>
    <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <clipPath id="glass"><rect x="76" y="76" width="872" height="872" rx="150"/></clipPath>
</defs>`;

// The prompt ">_", in square blocks like an old character set.
const prompt = (x, y, cell) => {
    const blocks = [[0, 0], [1, 1], [2, 2], [1, 3], [0, 4], [3.6, 4], [4.6, 4], [5.6, 4]];
    return blocks.map(([col, row]) =>
        `<rect x="${x + col * cell}" y="${y + row * cell}" width="${cell * 1.06}" height="${cell * 1.06}" rx="${cell * 0.14}"/>`).join('');
};

const full = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
${defs}
<rect x="24" y="24" width="976" height="976" rx="208" fill="url(#case)"/>
<rect x="34" y="34" width="956" height="956" rx="198" fill="none" stroke="url(#rim)" stroke-width="20"/>
<rect x="76" y="76" width="872" height="872" rx="150" fill="url(#screen)"/>
<g clip-path="url(#glass)">
  <g filter="url(#glow)">
    <g>${wing()}</g>
    <g transform="translate(1024 0) scale(-1 1)">${wing()}</g>
    <path d="${arc(-62, 242, 252)}" fill="none" stroke="url(#ring)" stroke-width="46" stroke-linecap="round"/>
    <!-- The head of the ring, turning back on itself. -->
    <path d="M ${point(-92, 252)} L ${point(-64, 304)} L ${point(-57, 204)} Z" fill="#33ff66"/>
  </g>
  <path d="${arc(-50, 230, 206)}" fill="none" stroke="#33ff66" stroke-width="5" stroke-dasharray="3 20" opacity="0.75"/>
  <!-- A flame rising through the gap, with embers. -->
  <g filter="url(#glow)">
    <path d="M512 118 C 540 168 580 196 560 246 C 553 266 536 278 512 282
             C 488 278 466 264 462 240 C 456 206 486 196 490 168 C 504 180 508 196 506 212
             C 530 190 528 152 512 118 Z" fill="url(#feather)"/>
    <g fill="#ffcc55">
      <rect x="430" y="150" width="18" height="18"/><rect x="590" y="132" width="14" height="14"/>
      <rect x="404" y="206" width="11" height="11"/><rect x="612" y="196" width="19" height="19"/>
      <rect x="466" y="112" width="10" height="10"/>
    </g>
  </g>
  <g fill="url(#prompt)" filter="url(#glow)">${prompt(360, 429, 46)}</g>
  <rect x="76" y="76" width="872" height="872" fill="url(#scan)"/>
  <!-- A reflection on the glass. -->
  <path d="M76 76 H948 V250 C 690 190 340 230 76 420 Z" fill="#fff" opacity="0.05"/>
</g>
</svg>`;

// For 48 pixels and under: the same ring and prompt, drawn bold.
const small = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
${defs}
<rect x="16" y="16" width="992" height="992" rx="210" fill="url(#screen)"/>
<rect x="36" y="36" width="952" height="952" rx="190" fill="none" stroke="url(#rim)" stroke-width="40"/>
<path d="${arc(-55, 235, 350)}" fill="none" stroke="url(#ring)" stroke-width="104" stroke-linecap="round"/>
<path d="M ${point(-102, 350)} L ${point(-58, 462)} L ${point(-50, 250)} Z" fill="#33ff66"/>
<g fill="url(#prompt)">${prompt(292, 361, 70)}</g>
</svg>`;

const sizes = [16, 24, 32, 48, 64, 128, 256, 1024];

// Runs in the browser: draws one drawing at one size and returns it as a PNG.
const draw = `async (svg, size) => {
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(svg.replace('<svg ', '<svg width="' + size + '" height="' + size + '" '));
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), {width: size, height: size});
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
}`;

const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]
    .map(root => join(root ?? '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
    .find(existsSync);
if (!edge) throw new Error('Microsoft Edge was not found');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Starts Edge without a window and talks to it over its debugging connection.
const work = mkdtempSync(join(tmpdir(), 'recli-icon-'));
const browser = spawn(edge, [
    '--headless', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${work}`, 'about:blank',
], {stdio: 'ignore'});
const pngs = {};
try {
    let port;
    for (let i = 0; i < 100 && !port; i++) {
        await sleep(200);
        const file = join(work, 'DevToolsActivePort');
        if (existsSync(file)) port = readFileSync(file, 'utf8').split('\n')[0];
    }
    if (!port) throw new Error('Edge did not start');
    const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const socket = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => Object.assign(socket, {onopen: resolve, onerror: reject}));
    let id = 0;
    const waiting = new Map();
    socket.onmessage = event => {
        const message = JSON.parse(event.data);
        waiting.get(message.id)?.(message);
    };
    const send = (method, params) => new Promise(resolve => {
        waiting.set(++id, resolve);
        socket.send(JSON.stringify({id, method, params}));
    });
    for (const size of sizes) {
        const expression = `(${draw})(${JSON.stringify(size <= 48 ? small : full)}, ${size})`;
        const reply = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
        const data = reply.result?.result?.value;
        if (!data) throw new Error(`Edge did not draw size ${size}`);
        pngs[size] = Buffer.from(data, 'base64');
    }
    await send('Browser.close', {});
} finally {
    browser.kill();
    // Edge holds its files for a moment after closing.
    await sleep(1000);
    rmSync(work, {recursive: true, force: true, maxRetries: 10, retryDelay: 300});
}

// An .ico file is a table of contents followed by the PNG pictures.
function ico(images) {
    const header = Buffer.alloc(6 + 16 * images.length);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(images.length, 4);
    let offset = header.length;
    images.forEach(([size, png], i) => {
        const at = 6 + 16 * i;
        header.writeUInt8(size % 256, at); // 0 means 256
        header.writeUInt8(size % 256, at + 1);
        header.writeUInt16LE(1, at + 4);
        header.writeUInt16LE(32, at + 6);
        header.writeUInt32LE(png.length, at + 8);
        header.writeUInt32LE(offset, at + 12);
        offset += png.length;
    });
    return Buffer.concat([header, ...images.map(([, png]) => png)]);
}

writeFileSync(join(build, 'icon', 'recli.svg'), full.trim() + '\n');
writeFileSync(join(build, 'appicon.png'), pngs[1024]);
writeFileSync(join(build, '..', 'frontend', 'src', 'assets', 'icon.png'), pngs[48]); // for the title bar
writeFileSync(join(build, 'windows', 'icon.ico'), ico(sizes.filter(s => s <= 256).map(s => [s, pngs[s]])));
console.log('Wrote build/appicon.png, build/windows/icon.ico and build/icon/recli.svg');
