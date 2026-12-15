// A tiny SVG card builder: markup helpers, CSS keyframe timelines, and font
// subsetting so each card carries only the JetBrains Mono letters it uses.

import fs from 'node:fs';
import { createRequire } from 'node:module';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);
const FONT_FILES = {
  400: require.resolve('jetbrains-mono/fonts/webfonts/JetBrainsMonoNL-Regular.woff2'),
  700: require.resolve('jetbrains-mono/fonts/webfonts/JetBrainsMonoNL-Bold.woff2'),
};

// JetBrains Mono: 1000 units per em, every glyph 600 units wide.
export const ADVANCE = 0.6;
export const textWidth = (str, size) => [...String(str)].length * ADVANCE * size;
export const charsThatFit = (width, size) => Math.max(1, Math.floor(width / (ADVANCE * size)));

export const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Round to 2 decimals and drop trailing zeros, to keep the markup small.
export const n = (v) => String(Math.round(v * 100) / 100);

export function truncate(str, max) {
  const chars = [...String(str)];
  return chars.length <= max ? chars.join('') : chars.slice(0, Math.max(1, max - 1)).join('').trimEnd() + '…';
}

export function wrap(str, max, maxLines = Infinity) {
  const words = String(str).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if ([...next].length <= max) line = next;
    else {
      if (line) lines.push(line);
      line = [...w].length > max ? truncate(w, max) : w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = truncate(kept[maxLines - 1] + ' ' + lines[maxLines], max);
    if (!kept[maxLines - 1].endsWith('…')) kept[maxLines - 1] = truncate(kept[maxLines - 1] + '…', max);
    return kept;
  }
  return lines;
}

// Deterministic random numbers, so re-rendering the same data gives the same
// file and the workflow only commits real changes.
export function rng(seedText) {
  let h = 1779033703 ^ String(seedText).length;
  for (const ch of String(seedText)) {
    h = Math.imul(h ^ ch.charCodeAt(0), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fontCache = new Map();
async function fontFace(weight, chars) {
  const text = [...new Set(chars)].sort().join('');
  const key = `${weight}:${text}`;
  if (!fontCache.has(key)) {
    const buf = fs.readFileSync(FONT_FILES[weight]);
    const sub = await subsetFont(buf, text, { targetFormat: 'woff2' });
    fontCache.set(
      key,
      `@font-face{font-family:J;font-weight:${weight};font-style:normal;src:url(data:font/woff2;base64,${sub.toString('base64')}) format('woff2')}`,
    );
  }
  return fontCache.get(key);
}

export class Card {
  // w, h: size in px. p: palette for one mode. T: loop length in seconds.
  constructor({ w, h, p, T = 12, label = '' }) {
    Object.assign(this, { w, h, p, T, label });
    this.body = [];
    this.defs = [];
    this.css = [];
    this.kfs = new Map();
    this.animClasses = new Map();
    this.delays = new Map();
    this.glyphs = { 400: new Set(), 700: new Set() };
  }

  add(...parts) {
    this.body.push(...parts);
    return this;
  }

  def(part) {
    this.defs.push(part);
  }

  style(rule) {
    this.css.push(rule);
  }

  pct(sec) {
    return `${n(Math.min(100, Math.max(0, (sec / this.T) * 100)))}%`;
  }

  // frames: [[seconds, 'css declarations', 'optional timing function'], ...]
  keyframes(name, frames) {
    if (!this.kfs.has(name)) this.kfs.set(name, frames);
    return name;
  }

  // A class that plays keyframes `kf` once per loop. Animated elements scale
  // and rotate around their own centre.
  anim(kf, timing = 'ease-out') {
    const key = `${kf}|${timing}`;
    if (!this.animClasses.has(key)) this.animClasses.set(key, { cls: 'k' + this.animClasses.size.toString(36), kf, timing });
    return this.animClasses.get(key).cls;
  }

  delay(sec) {
    const v = Math.max(0, Math.round(sec * 100) / 100);
    if (!this.delays.has(v)) this.delays.set(v, 'd' + this.delays.size.toString(36));
    return this.delays.get(v);
  }

  text(x, y, str, { size = 14, weight = 400, fill = this.p.text, anchor, cls, extra = '' } = {}) {
    str = String(str);
    for (const ch of str) this.glyphs[weight].add(ch);
    return (
      `<text x="${n(x)}" y="${n(y)}" font-size="${size}"` +
      (weight !== 400 ? ` font-weight="${weight}"` : '') +
      ` fill="${fill}"` +
      (anchor ? ` text-anchor="${anchor}"` : '') +
      (cls ? ` class="${cls}"` : '') +
      `${extra}>${esc(str)}</text>`
    );
  }

  rect(x, y, w, h, { rx = 0, fill, cls, extra = '' } = {}) {
    return (
      `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"` +
      (rx ? ` rx="${n(rx)}"` : '') +
      (fill ? ` fill="${fill}"` : '') +
      (cls ? ` class="${cls}"` : '') +
      `${extra}/>`
    );
  }

  async toSVG() {
    const faces = [];
    for (const wt of [400, 700]) if (this.glyphs[wt].size) faces.push(await fontFace(wt, [...this.glyphs[wt]]));
    const kf = [...this.kfs].map(([name, frames]) => {
      const all = [...frames].sort((a, b) => a[0] - b[0]);
      const body = all
        .map(([t, decl, timing]) => `${this.pct(t)}{${decl}${timing ? `;animation-timing-function:${timing}` : ''}}`)
        .join('');
      return `@keyframes ${name}{${body}}`;
    });
    const anims = [...this.animClasses.values()].map(
      ({ cls, kf: name, timing }) =>
        `.${cls}{animation:${name} ${this.T}s ${timing} infinite backwards;transform-box:fill-box;transform-origin:50% 50%}`,
    );
    const delays = [...this.delays].map(([v, cls]) => `.${cls}{animation-delay:${v}s}`);
    const css = [
      ...faces,
      'text{font-family:J,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-variant-ligatures:none}',
      ...anims,
      '.cv{transform:scaleX(0);transform-origin:100% 50%}',
      ...this.css,
      ...kf,
      ...delays,
      '@media (prefers-reduced-motion:reduce){*{animation:none!important}}',
    ].join('\n');
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${esc(this.label)}">` +
      `<title>${esc(this.label)}</title>\n<style>\n${css}\n</style>\n` +
      (this.defs.length ? `<defs>${this.defs.join('')}</defs>\n` : '') +
      this.body.join('\n') +
      '\n</svg>\n'
    );
  }
}

// ---------- shared keyframe recipes ----------
// Every recipe is relative to the element's own start (its animation-delay).
// `hold` is when, after that start, the element clears again.

const S0 = 'transform:scale(0);opacity:0';
const S1 = 'transform:scale(1);opacity:1';

export function kfPop(card, hold) {
  const name = `pop${Math.round(hold * 100)}`;
  return card.keyframes(name, [
    [0, S0],
    [0.24, 'transform:scale(1.2);opacity:1'],
    [0.42, S1],
    [hold, S1],
    [hold + 0.3, S0],
    [card.T, S0],
  ]);
}

export function kfFade(card, hold, dy = 6) {
  const name = `fade${Math.round(hold * 100)}_${dy}`;
  return card.keyframes(name, [
    [0, `opacity:0;transform:translateY(${dy}px)`],
    [0.45, 'opacity:1;transform:translateY(0)'],
    [hold, 'opacity:1;transform:translateY(0)'],
    [hold + 0.35, 'opacity:0;transform:translateY(0)'],
    [card.T, 'opacity:0'],
  ]);
}

// Typing: a cover rect in the background colour shrinks toward its right edge
// one character at a time. At rest it is scaleX(0), so the text is visible.
export function kfType(card, chars, dur, hold) {
  const name = `type${chars}_${Math.round(dur * 100)}_${Math.round(hold * 100)}`;
  return card.keyframes(name, [
    [0, 'transform:scaleX(1)', `steps(${Math.max(1, chars)},end)`],
    [dur, 'transform:scaleX(0)'],
    [hold, 'transform:scaleX(0)', 'steps(1,end)'],
    [hold + 0.05, 'transform:scaleX(1)'],
    [card.T, 'transform:scaleX(1)'],
  ]);
}

// Cover rect + text revealed by typing. Returns markup.
export function typed(card, x, y, str, size, { start, dur, hold, bg, ...textOpts }) {
  const w = textWidth(str, size) + 2;
  const chars = [...String(str)].length;
  const cls = `${card.anim(kfType(card, chars, dur, hold), 'linear')} ${card.delay(start)} cv`;
  return (
    card.text(x, y, str, { size, ...textOpts }) +
    card.rect(x - 1, y - size * 0.95, w, size * 1.3, { fill: bg || card.p.card, cls })
  );
}

// Static grid of empty squares, drawn as one pattern-filled rect.
export function emptyGrid(card, id, x, y, cols, rows, cell, sq, rx, fill) {
  card.def(
    `<pattern id="${id}" patternUnits="userSpaceOnUse" x="${n(x)}" y="${n(y)}" width="${n(cell)}" height="${n(cell)}">` +
      `<rect width="${n(sq)}" height="${n(sq)}" rx="${n(rx)}" fill="${fill}"/></pattern>`,
  );
  return `<rect x="${n(x)}" y="${n(y)}" width="${n(cols * cell)}" height="${n(rows * cell)}" fill="url(#${id})"/>`;
}

// Draw a pixel map (array of strings, '#' = on) as squares that pop in.
export function pixelArt(card, x, y, rows, px, { fill, gap = 0.18, start = 0, step = 0.03, hold, rx = 0.6 }) {
  const out = [];
  const k = card.anim(kfPop(card, hold));
  rows.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch !== '#') return;
      const cls = `${k} ${card.delay(start + (r + c) * step)}`;
      out.push(card.rect(x + c * px, y + r * px, px * (1 - gap), px * (1 - gap), { rx, fill, cls }));
    }),
  );
  return out.join('');
}

// The card's background and border.
export function frame(card, rx = 8) {
  card.add(
    card.rect(0.5, 0.5, card.w - 1, card.h - 1, { rx, fill: card.p.card, extra: ` stroke="${card.p.border}"` }),
  );
}

// Section title: an accent square, a bold title and a muted subtitle.
export function heading(card, x, y, title, subtitle) {
  const out = [card.rect(x, y - 16, 15, 15, { rx: 3, fill: card.p.lit })];
  out.push(card.text(x + 26, y, title, { size: 24, weight: 700 }));
  if (subtitle) out.push(card.text(x + 26 + textWidth(title, 24) + 16, y, subtitle, { size: 16, fill: card.p.muted }));
  card.add(...out);
}

// Small "Sample data" pill in the top-right corner.
export function sampleBadge(card, show, y = 44) {
  if (!show) return;
  const label = 'Sample data';
  const w = textWidth(label, 14) + 20;
  const x = card.w - 24 - w;
  card.add(
    card.rect(x, y - 17, w, 26, { rx: 5, fill: card.p.levels[0], extra: ` stroke="${card.p.border}"` }),
    card.text(x + 10, y + 1, label, { size: 14, fill: card.p.muted }),
  );
}

// "Less ■■■■■ More", right-aligned at x.
export function legend(card, xRight, y, sq = 13) {
  const out = [];
  const moreW = textWidth('More', 14);
  let x = xRight - moreW;
  out.push(card.text(x, y, 'More', { size: 14, fill: card.p.muted }));
  x -= 6;
  for (let i = 4; i >= 0; i--) {
    x -= sq;
    out.push(card.rect(x, y - sq + 1, sq, sq, { rx: 2.5, fill: card.p.levels[i] }));
    x -= 3;
  }
  out.push(card.text(x - 3, y, 'Less', { size: 14, fill: card.p.muted, anchor: 'end' }));
  return out.join('');
}
