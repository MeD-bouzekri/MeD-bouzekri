// Check every card: well-formed XML, follows GitHub's image rules, renders.
// Also checks README.md: alt text on every image, every file exists.
// Usage: node profile/check.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'profile', 'cards');
const errors = [];
const fail = (file, msg) => errors.push(`${file}: ${msg}`);

// Strict well-formedness: matched tags, quoted unique attributes, valid entities.
function xmlCheck(src) {
  const problems = [];
  const entity = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i;
  const stack = [];
  let i = src.indexOf('<svg');
  if (i < 0) return ['no <svg> root'];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([A-Za-z][\w:.-]*)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<|([^<]+)/g;
  re.lastIndex = i;
  let m;
  while ((m = re.exec(src))) {
    if (m[0].startsWith('<!--') || m[0].startsWith('<![CDATA[')) continue;
    if (m[5] !== undefined) {
      if (entity.test(m[5])) problems.push(`bad "&" in text near: ${m[5].slice(0, 40)}`);
      if (!stack.length && m[5].trim()) problems.push('text outside the root element');
      continue;
    }
    if (m[0] === '<') { problems.push(`malformed tag at ${m.index}: ${src.slice(m.index, m.index + 50)}`); continue; }
    const [, close, name, attrs, self] = m;
    if (close) {
      const open = stack.pop();
      if (open !== name) problems.push(`</${name}> closes <${open}>`);
      continue;
    }
    const seen = new Set();
    for (const a of attrs.matchAll(/([^\s=/>]+)\s*=\s*("[^"]*"|'[^']*')/g)) {
      if (seen.has(a[1])) problems.push(`duplicate attribute ${a[1]} on <${name}>`);
      seen.add(a[1]);
      if (entity.test(a[2]) || a[2].slice(1, -1).includes('<')) problems.push(`bad character in ${a[1]} on <${name}>`);
    }
    if (!self) stack.push(name);
  }
  if (stack.length) problems.push(`unclosed: ${stack.join(' > ')}`);
  return problems;
}

const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.svg')).sort();
if (!files.length) errors.push('profile/cards is empty: run node profile/render.mjs first');
const rows = [];

for (const f of files) {
  const src = fs.readFileSync(path.join(DIR, f), 'utf8');
  for (const p of xmlCheck(src)) fail(f, p);

  // GitHub loads cards as images: nothing interactive, nothing from outside.
  if (/<script/i.test(src)) fail(f, 'contains <script>');
  if (/<foreignObject/i.test(src)) fail(f, 'contains <foreignObject>');
  if (/<image\b/i.test(src)) fail(f, 'contains <image> (photos must be drawn as squares)');
  if (/\son[a-z]+\s*=/i.test(src)) fail(f, 'contains an event handler attribute');
  if (/:hover|@import/i.test(src)) fail(f, 'uses :hover or @import');
  for (const m of src.matchAll(/(?:href|src)\s*=\s*"([^"]*)"/g)) if (!m[1].startsWith('#')) fail(f, `outside reference ${m[1].slice(0, 60)}`);
  for (const m of src.matchAll(/url\(([^)]*)\)/g)) if (!/^['"]?(#|data:)/.test(m[1])) fail(f, `outside url(${m[1].slice(0, 60)})`);
  const http = [...src.matchAll(/https?:\/\/[^\s"')]+/g)].map((m) => m[0]).filter((u) => u !== 'http://www.w3.org/2000/svg');
  if (http.length) fail(f, `links to ${http[0]}`);

  // Font, animation, reduced motion.
  if (/<text/.test(src) && !/@font-face\{font-family:J;[^}]*src:url\(data:font\/woff2;base64,/.test(src)) fail(f, 'text without the embedded font');
  if (!/@keyframes/.test(src)) fail(f, 'no CSS keyframes');
  if (!/prefers-reduced-motion:reduce/.test(src)) fail(f, 'no prefers-reduced-motion rule');

  const w = +/<svg[^>]*\swidth="(\d+)"/.exec(src)?.[1];
  const h = +/<svg[^>]*\sheight="(\d+)"/.exec(src)?.[1];
  if (![1280, 630, 300].includes(w)) fail(f, `unexpected width ${w}`);

  // Rendering it is the final proof that it parses (librsvg is strict).
  try {
    const meta = await sharp(Buffer.from(src)).png().toBuffer({ resolveWithObject: true });
    if (meta.info.width !== w || meta.info.height !== h) fail(f, `renders at ${meta.info.width}x${meta.info.height}, expected ${w}x${h}`);
  } catch (e) {
    fail(f, `does not render: ${e.message}`);
  }
  const pair = f.replace(/-(light|dark)\.svg$/, (_, m) => `-${m === 'light' ? 'dark' : 'light'}.svg`);
  if (!files.includes(pair)) fail(f, `missing its pair ${pair}`);
  rows.push([f, `${w}x${h}`, `${(src.length / 1024).toFixed(1)} KB`]);
}

// README: every picture has alt text and points at real files.
const readmePath = path.join(ROOT, 'README.md');
if (!fs.existsSync(readmePath)) errors.push('README.md is missing');
else {
  const md = fs.readFileSync(readmePath, 'utf8');
  const imgs = [...md.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  for (const img of imgs) {
    const altText = /\salt="([^"]*)"/.exec(img)?.[1];
    if (!altText || !altText.trim()) errors.push(`README.md: image without alt text: ${img.slice(0, 80)}`);
    const width = /\swidth="([^"]*)"/.exec(img)?.[1];
    if (!['100%', '49%', '23%'].includes(width)) errors.push(`README.md: unexpected width ${width}`);
  }
  for (const m of md.matchAll(/(?:src|srcset)="([^"]+)"/g))
    if (!fs.existsSync(path.join(ROOT, m[1]))) errors.push(`README.md: missing file ${m[1]}`);
  const pictures = (md.match(/<picture>/g) || []).length;
  if (pictures !== imgs.length) errors.push('README.md: every image should sit in a <picture>');
  rows.push(['README.md', `${pictures} pictures`, '']);
}

const pad = (s, k) => String(s).padEnd(k);
for (const r of rows) console.log(`  ${pad(r[0], 28)}${pad(r[1], 16)}${r[2]}`);
if (errors.length) {
  console.error(`\n${errors.length} problem(s):\n  ` + errors.join('\n  '));
  process.exit(1);
}
console.log(`\nAll ${files.length} SVGs are valid and follow GitHub's image rules.`);
