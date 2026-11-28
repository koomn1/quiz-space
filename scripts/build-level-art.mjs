// Generates level posters (SVG, art only) from the vendored whiteboard stickers.
// Usage: node scripts/build-level-art.mjs  -> public/levels/poster-1..10.svg
import fs from 'node:fs';
import path from 'node:path';

const DIV = [
  { n: 1, a: '#007472', b: '#2AC3BB', main: '1F9ED', extra: ['1F3D6', '2B50', '2728'] },
  { n: 2, a: '#0284c7', b: '#22d3ee', main: '1F4DA', extra: ['1F4DC', '2728', '2B50'] },
  { n: 3, a: '#4f46e5', b: '#2AC3BB', main: '1F6E1', extra: ['2694', '2B50', '2728'] },
  { n: 4, a: '#9333ea', b: '#818cf8', main: '1F52D', extra: ['1F30C', '2B50', '1FA90'] },
  { n: 5, a: '#d97706', b: '#fcd34d', main: '1F989', extra: ['1F4DA', '2728', '2B50'] },
  { n: 6, a: '#e11d48', b: '#EE8361', main: '1F3DB', extra: ['1F947', '2728', '2B50'] },
  { n: 7, a: '#0d9488', b: '#34d399', main: '2694', extra: ['1F6E1', '1F525', '2B50'] },
  { n: 8, a: '#059669', b: '#2AC3BB', main: '1F9E0', extra: ['2728', '1F4DC', '2B50'] },
  { n: 9, a: '#c026d3', b: '#22d3ee', main: '1FA90', extra: ['2604', '1F30C', '2B50'] },
  { n: 10, a: '#007472', b: '#EE8361', main: '1F3C6', extra: ['1F31F', '2728', '2B50'] },
];

const inner = (code, id) => {
  const t = fs.readFileSync(`public/whiteboard/stickers/${code}.svg`, 'utf8');
  const m = t.match(/<svg[^>]*>([\s\S]*)<\/svg>/i);
  const ns = `s${id}-${code}-`;
  return m[1].replace(/id="/g, `id="${ns}`).replace(/url\(#/g, `url(#${ns}`).replace(/href="#/g, `href="#${ns}`);
};
const place = (code, id, x, y, size, rot = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${size / 72}) translate(-36 -36)">${inner(code, id)}</g>`;

const THEMES = [
  { n: 101, name: 'arcade', a: '#007472', b: '#EE8361', main: '1F3AE', extra: ['1F3B2', '1F9E9', '2B50'] },
  { n: 102, name: 'rewards', a: '#d97706', b: '#EE8361', main: '1FA99', extra: ['1F3C6', '1F4B0', '2728'] },
  { n: 103, name: 'create', a: '#0284c7', b: '#2AC3BB', main: '1F4DD', extra: ['270F', '1F9E0', '2728'] },
  { n: 104, name: 'welcome', a: '#9333ea', b: '#2AC3BB', main: '1F389', extra: ['1F31F', '1F4DA', '2728'] },
];
fs.mkdirSync('public/levels', { recursive: true });
fs.mkdirSync('public/art', { recursive: true });
for (const d of [...DIV, ...THEMES]) {
  const W = 800, H = 1000;
  const dots = Array.from({ length: 26 }, (_, i) => {
    const x = (i * 197 + d.n * 53) % W, y = (i * 311 + d.n * 91) % H;
    return `<circle cx="${x}" cy="${y}" r="${2 + (i % 4)}" fill="#fff" opacity="${0.15 + (i % 5) * 0.07}"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs>
<linearGradient id="g${d.n}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${d.a}"/><stop offset="1" stop-color="${d.b}"/></linearGradient>
<radialGradient id="glow${d.n}" cx="0.5" cy="0.42" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<pattern id="grid${d.n}" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#fff" stroke-opacity="0.12" stroke-width="1.5"/></pattern>
</defs>
<rect width="${W}" height="${H}" rx="48" fill="url(#g${d.n})"/>
<rect width="${W}" height="${H}" rx="48" fill="url(#grid${d.n})"/>
<rect x="0" y="${H * 0.66}" width="${W}" height="${H * 0.34}" fill="#000" opacity="0.14"/>
<path d="M0 ${H * 0.72} Q 200 ${H * 0.64} 400 ${H * 0.72} T ${W} ${H * 0.7} V ${H} H0Z" fill="#fff" opacity="0.14"/>
${dots}
<circle cx="400" cy="420" r="300" fill="url(#glow${d.n})"/>
<circle cx="400" cy="420" r="232" fill="#FCF6EE" opacity="0.94" stroke="#fff" stroke-width="10" stroke-dasharray="3 22" stroke-linecap="round"/>
<circle cx="400" cy="420" r="258" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="4" stroke-dasharray="14 18" stroke-linecap="round"/>
${place(d.main, d.n, 400, 420, 380, -4)}
${place(d.extra[0], d.n, 150, 210, 120, -14)}
${place(d.extra[1], d.n, 660, 250, 100, 12)}
${place(d.extra[2], d.n, 640, 700, 96, 8)}
${place('2728', d.n + 20, 140, 690, 90, -10)}
<rect x="40" y="40" width="${W - 80}" height="${H - 80}" rx="34" fill="none" stroke="#FCF6EE" stroke-width="6" stroke-dasharray="2 14" stroke-linecap="round" opacity="0.8"/>
</svg>`;
  fs.writeFileSync(d.name ? path.join('public/art', `${d.name}.svg`) : path.join('public/levels', `poster-${d.n}.svg`), svg);
}
console.log('posters ok');
