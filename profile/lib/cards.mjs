// Every card. Each builder takes the shared context and one palette (light or
// dark) and returns a Card. Timings are in seconds inside each card's loop.

import { createHash } from 'node:crypto';
import {
  Card, kfPop, kfFade, kfType, typed, emptyGrid, pixelArt, frame, heading, sampleBadge, legend,
  textWidth, charsThatFit, truncate, wrap, rng, n,
} from './svg.mjs';
import { pixelText } from './pixelfont.mjs';
import { findIcon, iconMarkup } from './icons.mjs';
import { streaks, fmtRange, fmtNum, fmtShort, weekday, monthOf } from './data.mjs';

const FULL = 1280;
const HALF = 630;
const DAY = 86400000;

const PIN = ['.###.', '#...#', '#.#.#', '#...#', '.#.#.', '..#..'];
const BOOK = ['#####.', '#...##', '#...##', '#...##', '#...##', '######', '#.#...', '##....'];
const FOLDER = ['###.....', '########', '########', '########', '########', '########'];
const ARROW = ['.#####', '....##', '...#.#', '..#..#', '.#....', '#.....'];
const STAR = ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'];

// A cover rect that "types" out everything between x and x + w.
function cover(c, x, y, w, size, chars, start, dur, hold) {
  const cls = `${c.anim(kfType(c, chars, dur, hold), 'linear')} ${c.delay(start)} cv`;
  return c.rect(x - 1, y - size * 0.95, w + 2, size * 1.3, { fill: c.p.card, cls });
}

function blinkCursor(c, x, y, size) {
  c.style('@keyframes blink{0%,49%{opacity:1}50%,100%{opacity:0}}.bl{animation:blink 1.1s steps(1) infinite}');
  return c.rect(x, y - size * 0.8, size * 0.6, size * 0.95, { fill: c.p.lit, cls: 'bl' });
}

// ---------------------------------------------------------------- 1. header
export function header({ config, photo }, p) {
  const c = new Card({ w: FULL, h: 420, p, T: 14, label: `${config.name}: ${config.role}. ${config.location}` });
  const G = 11.8; // squares start clearing this long after they pop in
  frame(c);

  // Photo: a 40x40 grid of shades over a board of empty squares.
  const N = photo.size, cell = 8, sq = 6.5, x0 = 56, y0 = 50;
  c.add(emptyGrid(c, 'pe', x0, y0, N, N, cell, sq, 1.4, p.levels[0]));
  p.shades.forEach((s, i) => c.style(`.s${i}{fill:${s}}`));
  const pop = c.anim(kfPop(c, G));
  const jitter = rng('photo');
  const face = [];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const v = photo.cells[y * N + x];
      if (v < 0) continue;
      // Light mode: bright skin = faint shade. Dark mode: bright skin = bright
      // shade. Either way the face keeps its light and shadow.
      const shade = p.mode === 'light' ? 6 - v : v;
      const d = Math.round((0.1 + ((x + y) / (2 * (N - 1))) * 1.15 + jitter() * 0.06) * 50) / 50;
      face.push(`<rect x="${x0 + x * cell}" y="${y0 + y * cell}" width="${sq}" height="${sq}" rx="1.4" class="${pop} ${c.delay(d)} s${shade}"/>`);
    }
  c.add(face.join(''));

  // Name: 5x7 letters on a 52x7 contribution graph.
  // A one-line role leaves room: move the column down to sit level with the photo.
  const roleLines = wrap(config.role, charsThatFit(52 * 15, 28), 2);
  const cols = 52, rows = 7, gc = 15, gs = 12, gx = 440, gy = roleLines.length === 1 ? 118 : 100;
  const glyph = pixelText(String(config.name).slice(0, 8));
  const off = Math.max(0, Math.floor((cols - glyph.length) / 2));
  const R = 1.45; // when (after popping in) a square turns into its final colour
  const name = p.lit;
  const kn = (lv) =>
    c.keyframes(`gn${lv}`, [
      [0, `transform:scale(0);fill:${p.levels[lv]}`],
      [0.24, 'transform:scale(1.15)'],
      [0.4, `transform:scale(1);fill:${p.levels[lv]}`],
      [R, `transform:scale(1);fill:${p.levels[lv]}`],
      [R + 0.14, `transform:scale(1.25);fill:${name}`],
      [R + 0.32, `transform:scale(1);fill:${name}`],
      [G, `transform:scale(1);fill:${name}`],
      [G + 0.3, `transform:scale(0);fill:${name}`],
      [c.T, `transform:scale(0);fill:${name}`],
    ]);
  const kb = (lv) =>
    c.keyframes(`gb${lv}`, [
      [0, `transform:scale(0);fill:${p.levels[lv]}`],
      [0.24, 'transform:scale(1.15)'],
      [0.4, `transform:scale(1);fill:${p.levels[lv]}`],
      [R, `fill:${p.levels[lv]}`],
      [R + 0.35, `fill:${p.levels[0]}`],
      [c.T, `transform:scale(1);fill:${p.levels[0]}`],
    ]);
  c.style(`.gn{fill:${name}}.gb{fill:${p.levels[0]}}`);
  c.add(c.text(gx, gy - 22, "Hi, I'm", { size: 20, fill: p.muted }));
  c.add(emptyGrid(c, 'ge', gx, gy, cols, rows, gc, gs, 2.5, p.levels[0]));
  const rand = rng(`grid:${config.username}`);
  const cells = [], lit = [];
  for (let col = 0; col < cols; col++)
    for (let row = 0; row < rows; row++) {
      const g = col - off;
      const on = g >= 0 && g < glyph.length && glyph[g][row];
      const u = rand();
      const lv = u < 0.38 ? 0 : u < 0.66 ? 1 : u < 0.84 ? 2 : u < 0.95 ? 3 : 4;
      if (!on && lv === 0) continue;
      const x = gx + col * gc, y = gy + row * gc;
      const cls = `${c.anim(on ? kn(lv) : kb(lv))} ${c.delay(0.12 + col * 0.022 + row * 0.016)} ${on ? 'gn' : 'gb'}`;
      cells.push(c.rect(x, y, gs, gs, { rx: 2.5, cls }));
      if (on) lit.push([x, y]);
    }
  c.add(cells.join(''));

  // A soft light sweeps across the lit letters.
  const sw = 190, span = cols * gc + sw * 2.2;
  c.def(
    `<linearGradient id="sh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/>` +
      `<stop offset="0.5" stop-color="#fff" stop-opacity="${p.mode === 'light' ? 0.8 : 0.65}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
  );
  c.def(`<clipPath id="nc">${lit.map(([x, y]) => `<rect x="${x}" y="${y}" width="${gs}" height="${gs}" rx="2.5"/>`).join('')}</clipPath>`);
  const sk = 'skewX(-18deg)';
  const ks = c.keyframes('sweep', [
    [0, `opacity:0;transform:translateX(0) ${sk}`],
    [3.05, `opacity:0;transform:translateX(0) ${sk}`],
    [3.1, `opacity:1;transform:translateX(0) ${sk}`],
    [4.5, `opacity:1;transform:translateX(${span}px) ${sk}`],
    [4.55, `opacity:0;transform:translateX(${span}px) ${sk}`],
    [c.T, `opacity:0;transform:translateX(${span}px) ${sk}`],
  ]);
  c.style('.sw{opacity:0}');
  c.add(`<g clip-path="url(#nc)">${c.rect(gx - sw * 1.6, gy - 10, sw, rows * gc + 20, { fill: 'url(#sh)', cls: `${c.anim(ks, 'ease-in-out')} sw` })}</g>`);

  // Under the graph: handle on the left, legend on the right.
  const under = gy + rows * gc + 32;
  c.add(c.text(gx, under, `@${config.username}`, { size: 18, fill: p.muted }));
  c.add(legend(c, gx + cols * gc - 3, under));

  // Role and location.
  const lines = roleLines;
  let y = under + 58;
  lines.forEach((line, i) => {
    const d = 2.6 + i * 0.15;
    c.add(c.text(gx, y, line, { size: 28, weight: 700, cls: `${c.anim(kfFade(c, G + 0.6 - d))} ${c.delay(d)}` }));
    y += 36;
  });
  y += 8;
  c.add(pixelArt(c, gx, y - 15, PIN, 3, { fill: p.lit, start: 2.95, step: 0.03, hold: G + 0.6 - 3.2, gap: 0.12 }));
  const d = 3.05;
  c.add(c.text(gx + 26, y, config.location, { size: 20, fill: p.muted, cls: `${c.anim(kfFade(c, G + 0.6 - d))} ${c.delay(d)}` }));
  return c;
}

// ---------------------------------------------------------------- 2. about
export function about({ config }, p) {
  const items = (config.about || []).slice(0, 6);
  const top = 152, lh = 52, size = 20, cw = size * 0.6;
  const H = top + items.length * lh + 34;
  const label = 'git log: ' + items.map((it) => `${it.message} (${it.date})`).join('; ');
  const c = new Card({ w: FULL, h: H, p, T: 12, label });
  const G = 10.2;
  frame(c);

  // Window bar.
  [p.levels[4], p.levels[3], p.levels[2]].forEach((f, i) => c.add(c.rect(24 + i * 22, 20, 14, 14, { rx: 3, fill: f })));
  c.add(c.text(FULL / 2, 33, `${config.username}@github: ~/about`, { size: 16, fill: p.muted, anchor: 'middle' }));
  c.add(c.rect(1, 54, FULL - 2, 1, { fill: p.border }));

  // Prompt.
  const py = 100;
  c.add(c.text(40, py, '$', { size, weight: 700, fill: p.lit }));
  c.add(typed(c, 40 + 2 * cw, py, 'git log --graph --oneline --decorate', size, { start: 0.15, dur: 0.6, hold: G - 0.15 }));

  // The branch line draws down as the commits appear.
  const nodeX = 44, nodeS = 16, step = 0.42, first = 0.95;
  if (items.length > 1) {
    const kd = c.keyframes('draw', [
      [0, 'transform:scaleY(0)'],
      [(items.length - 1) * step, 'transform:scaleY(1)'],
      [G - first, 'transform:scaleY(1);opacity:1'],
      [G - first + 0.3, 'transform:scaleY(1);opacity:0'],
      [c.T, 'transform:scaleY(0);opacity:0'],
    ]);
    c.style('.br{transform-origin:50% 0}');
    c.add(c.rect(nodeX + nodeS / 2 - 1.5, top - 6, 3, (items.length - 1) * lh, { fill: p.levels[2], cls: `${c.anim(kd, 'linear')} ${c.delay(first + 0.08)} br` }));
  }

  const hashX = 84, dateRight = FULL - 40;
  items.forEach((it, i) => {
    const y = top + i * lh;
    const d = first + i * step;
    const hash = createHash('sha1').update(`${it.message}\n${it.date}`).digest('hex').slice(0, 7);
    c.add(c.rect(nodeX, y - 14, nodeS, nodeS, { rx: 3, fill: p.lit, cls: `${c.anim(kfPop(c, G - d))} ${c.delay(d)}` }));

    const date = String(it.date || '');
    const dateW = textWidth(date, 18);
    let x = hashX;
    const parts = [c.text(x, y, hash, { size, weight: 700, fill: p.strong })];
    x += 8 * cw;
    if (i === 0) {
      const ref = '(HEAD -> main)';
      parts.push(c.text(x, y, ref, { size, weight: 700, fill: p.lit }));
      x += (ref.length + 1) * cw;
    }
    const msg = truncate(it.message, charsThatFit(dateRight - dateW - 36 - x, size));
    parts.push(c.text(x, y, msg, { size }));
    const end = x + textWidth(msg, size);
    c.add(parts.join(''));
    c.add(cover(c, hashX, y, end - hashX, size, Math.round((end - hashX) / cw), d + 0.08, 0.5, G - d - 0.08));
    c.add(c.text(dateRight, y, date, { size: 18, fill: p.muted, anchor: 'end', cls: `${c.anim(kfFade(c, G - d - 0.55, 0))} ${c.delay(d + 0.55)}` }));
  });

  const ey = top + items.length * lh;
  c.add(c.text(40, ey, '$', { size, weight: 700, fill: p.lit }));
  c.add(blinkCursor(c, 40 + 2 * cw, ey, size));
  return c;
}

// ---------------------------------------------------------------- 3. stack
export function stack({ config }, p) {
  const tools = (config.stack || []).slice(0, 16).map((t) => (typeof t === 'string' ? { name: t } : t));
  const per = 8, tile = 136, gap = 16, top = 84;
  const rows = Math.max(1, Math.ceil(tools.length / per));
  const H = top + rows * tile + (rows - 1) * gap + 36;
  const c = new Card({ w: FULL, h: H, p, T: 12, label: `Stack: ${tools.map((t) => t.name).join(', ')}` });
  const G = 10.2;
  frame(c);
  heading(c, 40, 52, 'Stack', `${tools.length} tools`);

  const back = c.keyframes('flipB', [
    [0, 'transform:scale(0);opacity:1'],
    [0.14, 'transform:scale(1);opacity:1'],
    [0.26, 'transform:scaleX(1);opacity:1'],
    [0.4, 'transform:scaleX(0);opacity:1'],
    [0.41, 'transform:scaleX(0);opacity:0'],
    [c.T, 'transform:scaleX(0);opacity:0'],
  ]);
  const front = c.keyframes('flipF', [
    [0, 'transform:scaleX(0)'],
    [0.4, 'transform:scaleX(0)'],
    [0.56, 'transform:scaleX(1)'],
    [G, 'transform:scale(1);opacity:1'],
    [G + 0.3, 'transform:scale(0);opacity:0'],
    [c.T, 'transform:scale(0);opacity:0'],
  ]);
  c.style('.bk{opacity:0}');

  tools.forEach((t, i) => {
    const r = Math.floor(i / per), k = i % per;
    const inRow = Math.min(per, tools.length - r * per);
    const x0 = (FULL - (inRow * tile + (inRow - 1) * gap)) / 2 + k * (tile + gap);
    const y0 = top + r * (tile + gap);
    const d = 0.15 + i * 0.085;
    c.add(c.rect(x0, y0, tile, tile, { rx: 8, fill: p.lit, cls: `${c.anim(back)} ${c.delay(d)} bk` }));
    const icon = iconMarkup(findIcon(t.name, t.icon), x0 + tile / 2 - 24, y0 + 28, 48, p.text);
    const label = truncate(t.name, charsThatFit(tile - 16, 15));
    c.add(
      `<g class="${c.anim(front)} ${c.delay(d)}">` +
        c.rect(x0 + 0.5, y0 + 0.5, tile - 1, tile - 1, { rx: 8, fill: p.levels[0], extra: ` stroke="${p.border}"` }) +
        icon +
        c.text(x0 + tile / 2, y0 + 110, label, { size: 15, anchor: 'middle' }) +
        '</g>',
    );
  });
  return c;
}

// ---------------------------------------------------------------- 4. stats
export function stats({ data }, p) {
  const s = data.stats;
  const items = [
    ['Commits', s.commits, 'commits'],
    ['PRs', s.pullRequests, 'pull requests'],
    ['Issues', s.issues, 'issues'],
    ['Stars', s.stars, 'stars'],
    ['Repos', s.repos, 'public repositories'],
  ];
  const label =
    'GitHub stats, all time: ' + items.map(([, v, long]) => `${fmtNum(v)} ${long}`).join(', ') +
    `, ${fmtNum(data.followers)} followers` + (data.sample ? ' (sample data)' : '');
  const H = 380;
  const c = new Card({ w: HALF, h: H, p, T: 12, label });
  const G = 10.2;
  frame(c);
  heading(c, 32, 52, 'Stats', `all time · ${fmtNum(data.followers)} followers`);
  sampleBadge(c, data.sample);

  const maxRows = 9, cell = 18, sq = 15, base = 300;
  const ref = Math.max(100, ...items.map(([, v]) => v));
  const rowsFor = (v) => (v > 0 ? Math.max(1, Math.round((maxRows * Math.log10(v + 1)) / Math.log10(ref + 1))) : 0);

  // Ground: a row of empty squares the towers stand on.
  const groundN = Math.floor((HALF - 64 + 3) / cell);
  const gx = (HALF - (groundN * cell - 3)) / 2;
  c.add(emptyGrid(c, 'gr', gx, base + 4, groundN, 1, cell, sq, 3, p.levels[0]));

  const drop = c.keyframes(`drop`, [
    [0, 'opacity:0;transform:translateY(-48px)', 'cubic-bezier(.55,0,1,.45)'],
    [0.3, 'opacity:1;transform:translateY(0)', 'ease-out'],
    [0.38, 'transform:translateY(-5px)', 'ease-in'],
    [0.46, 'opacity:1;transform:translateY(0)'],
    [G, 'opacity:1;transform:translateY(0)'],
    [G + 0.3, 'opacity:0;transform:translateY(0)'],
    [c.T, 'opacity:0;transform:translateY(0)'],
  ]);
  const k = c.anim(drop, 'linear');
  const shade = (r) => p.shades[Math.min(6, 1 + Math.floor((r * 6) / (maxRows - 1)))];

  items.forEach(([name, v], t) => {
    const centre = 72 + (t * (HALF - 144)) / 4;
    const col = Math.round((centre - 25.5 - gx) / cell);
    const tx = gx + col * cell, cx = tx + 25.5;
    const h = rowsFor(v);
    const blocks = [];
    for (let r = 0; r < h; r++)
      for (let q = 0; q < 3; q++) {
        const d = 0.2 + t * 0.22 + r * 0.085 + q * 0.025;
        blocks.push(c.rect(tx + q * cell, base - (r + 1) * cell + 3, sq, sq, { rx: 3, fill: shade(r), cls: `${k} ${c.delay(d)}` }));
      }
    c.add(blocks.join(''));
    const topY = base - h * cell + 3;
    const dn = 0.2 + t * 0.22 + h * 0.085 + 0.3;
    c.add(c.text(cx, topY - 14, fmtShort(v), { size: 26, weight: 700, anchor: 'middle', cls: `${c.anim(kfFade(c, G - dn))} ${c.delay(dn)}` }));
    c.add(c.text(cx, base + 50, name, { size: 17, fill: p.muted, anchor: 'middle' }));
  });
  return c;
}

// ---------------------------------------------------------------- 5. languages
// Top languages as whole squares of a 10x10 grid, each with a shade index.
export function languageEntries(data) {
  const all = [...(data.languages || [])].filter((l) => l.size > 0).sort((a, b) => b.size - a.size);
  const total = all.reduce((s, l) => s + l.size, 0);
  let entries = all.length > 6 ? [...all.slice(0, 5), { name: 'Other', size: all.slice(5).reduce((s, l) => s + l.size, 0) }] : all;
  // Largest remainder: whole squares that add up to exactly 100.
  const raw = entries.map((l) => (l.size / (total || 1)) * 100);
  const sq = raw.map(Math.floor);
  let left = total ? 100 - sq.reduce((a, b) => a + b, 0) : 0;
  raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => left-- > 0 && sq[i]++);
  entries = entries.map((l, i) => ({ ...l, squares: sq[i] })).filter((l) => l.squares > 0);
  return entries.map((l, i) => ({ ...l, shade: entries.length === 1 ? 6 : 6 - Math.round((i * 6) / (entries.length - 1)) }));
}

export function languages({ data }, p) {
  const entries = languageEntries(data);
  const idx = entries.map((l) => l.shade);
  const label = 'Languages by code size: ' + entries.map((l) => `${l.name} ${l.squares}%`).join(', ') + (data.sample ? ' (sample data)' : '');
  const c = new Card({ w: HALF, h: 380, p, T: 12, label });
  const G = 10.2;
  frame(c);
  heading(c, 32, 52, 'Languages', 'by code size');
  sampleBadge(c, data.sample);

  const gx = 36, gy = 92, cell = 26, s = 22;
  c.add(emptyGrid(c, 'lg', gx, gy, 10, 10, cell, s, 4, p.levels[0]));
  if (!entries.length) {
    c.add(c.text(336, 200, 'No language data yet', { size: 18, fill: p.muted }));
    return c;
  }
  const k = c.anim(kfPop(c, G));
  const squares = [];
  const firstAt = [];
  let i = 0;
  entries.forEach((l, e) => {
    for (let q = 0; q < l.squares; q++, i++) {
      const d = 0.15 + i * 0.021;
      if (q === 0) firstAt.push(d);
      const x = gx + (i % 10) * cell, y = gy + Math.floor(i / 10) * cell;
      squares.push(c.rect(x, y, s, s, { rx: 4, fill: p.shades[idx[e]], cls: `${k} ${c.delay(d)}` }));
    }
  });
  c.add(squares.join(''));

  const lx = 336, nameMax = charsThatFit(HALF - 36 - lx - 30 - textWidth('100%', 18), 18);
  entries.forEach((l, e) => {
    const y = 124 + e * 40;
    const d = firstAt[e];
    const cls = `${c.anim(kfFade(c, G - d, 0))} ${c.delay(d)}`;
    c.add(
      `<g class="${cls}">` +
        c.rect(lx, y - 15, 16, 16, { rx: 3.5, fill: p.shades[idx[e]] }) +
        c.text(lx + 28, y, truncate(l.name, nameMax), { size: 18 }) +
        c.text(HALF - 36, y, `${l.squares}%`, { size: 18, weight: 700, anchor: 'end', fill: p.muted }) +
        '</g>',
    );
  });
  return c;
}

// ---------------------------------------------------------------- 6. streak
export function streak({ data }, p) {
  const days = data.calendar.days;
  const total = data.calendar.total ?? days.reduce((s, d) => s + d.count, 0);
  const { longest, current } = streaks(days);
  const dayWord = (v) => (v === 1 ? 'day' : 'days');
  const label =
    `${fmtNum(total)} contributions in the last year. Current streak: ${current.len} ${dayWord(current.len)}` +
    (current.len ? ` (${fmtRange(current.start, current.end)})` : '') +
    `. Longest streak: ${longest.len} ${dayWord(longest.len)}` +
    (longest.len ? ` (${fmtRange(longest.start, longest.end)})` : '') + '.' + (data.sample ? ' Sample data.' : '');
  const H = 364;
  const c = new Card({ w: FULL, h: H, p, T: 14, label });
  const G = 12;
  frame(c);
  heading(c, 40, 52, 'Contributions', 'last 12 months');
  sampleBadge(c, data.sample);

  const first = weekday(days[0].date);
  const weeks = Math.ceil((days.length + first) / 7);
  const cell = 15, s = 12, gx = 84, gy = 160;
  [p.levels[1], p.levels[2], p.levels[3], p.levels[4]].forEach((f, i) => c.style(`.l${i + 1}{fill:${f}}`));

  // Day and month labels.
  [[1, 'Mon'], [3, 'Wed'], [5, 'Fri']].forEach(([r, t]) => c.add(c.text(gx - 10, gy + r * cell + 11, t, { size: 14, fill: p.muted, anchor: 'end' })));
  let lastLabel = -9;
  let prevMonth = null;
  for (let w = 0; w < weeks; w++) {
    const i = Math.max(0, w * 7 - first);
    if (i >= days.length) break;
    const m = monthOf(days[i].date);
    if (m !== prevMonth && w - lastLabel >= 3 && w <= weeks - 3) {
      c.add(c.text(gx + w * cell, gy - 12, m, { size: 14, fill: p.muted }));
      lastLabel = w;
    }
    prevMonth = m;
  }

  const k = c.anim(kfPop(c, G));
  const out = [];
  const pos = days.map((d, i) => {
    const j = i + first;
    return [gx + Math.floor(j / 7) * cell, gy + (j % 7) * cell, Math.floor(j / 7), j % 7];
  });
  days.forEach((d, i) => {
    const [x, y, w, r] = pos[i];
    if (!d.level) out.push(c.rect(x, y, s, s, { rx: 2.5, fill: p.levels[0] }));
    else out.push(c.rect(x, y, s, s, { rx: 2.5, cls: `${k} ${c.delay(0.1 + w * 0.024 + r * 0.012)} l${d.level}` }));
  });
  c.add(out.join(''));

  // The longest streak lights up one day at a time.
  if (longest.len) {
    const a = days.findIndex((d) => d.date === longest.start);
    const step = Math.min(0.1, 2.4 / longest.len);
    const start = 1.85, end = start + (longest.len - 1) * step;
    const kl = c.anim(
      c.keyframes('lit', [
        [0, 'transform:scale(0);opacity:0'],
        [0.12, 'transform:scale(1.35);opacity:1'],
        [0.3, 'transform:scale(1);opacity:1'],
        [G - end, 'transform:scale(1);opacity:1'],
        [G - end + 0.25, 'transform:scale(1);opacity:0'],
        [c.T, 'transform:scale(0);opacity:0'],
      ]),
    );
    const litOut = [];
    for (let j = 0; j < longest.len; j++) {
      const [x, y] = pos[a + j];
      litOut.push(c.rect(x + 0.75, y + 0.75, s - 1.5, s - 1.5, { rx: 2, fill: p.lit, cls: `${kl} ${c.delay(start + j * step)}`, extra: ` stroke="${p.text}" stroke-width="1.5"` }));
    }
    c.add(litOut.join(''));
  }
  c.add(legend(c, gx + weeks * cell - 3, gy + 7 * cell + 30));

  // Numbers on the right.
  const px = 960;
  c.add(c.rect(920, 86, 1, H - 120, { fill: p.border }));
  const blocks = [
    ['Total contributions', fmtNum(total), '', fmtRange(days[0].date, days[days.length - 1].date), p.text],
    ['Current streak', String(current.len), dayWord(current.len), current.len ? fmtRange(current.start, current.end) : 'Starts with the next commit', p.text],
    ['Longest streak', String(longest.len), dayWord(longest.len), fmtRange(longest.start, longest.end), p.lit],
  ];
  blocks.forEach(([lab, val, unit, sub, col], i) => {
    const by = 104 + i * 88;
    const d = 1.2 + i * 0.25;
    const cls = `${c.anim(kfFade(c, G + 0.3 - d))} ${c.delay(d)}`;
    c.add(
      `<g class="${cls}">` +
        c.text(px, by, lab, { size: 16, fill: p.muted }) +
        c.text(px, by + 32, val, { size: 30, weight: 700, fill: col }) +
        (unit ? c.text(px + textWidth(val, 30) + 10, by + 32, unit, { size: 18, fill: p.muted }) : '') +
        c.text(px, by + 56, sub, { size: 15, fill: p.muted }) +
        '</g>',
    );
  });
  return c;
}

// ---------------------------------------------------------------- 7. projects
export function projectsHeading({ config }, p) {
  const count = (config.projects || []).length;
  const c = new Card({ w: FULL, h: 104, p, T: 12, label: `Projects: ${count} repositories` });
  const G = 10.2;
  frame(c);
  c.add(pixelArt(c, 40, 34, FOLDER, 4.5, { fill: p.lit, start: 0.1, step: 0.03, hold: G, gap: 0.14 }));
  c.add(c.text(92, 60, 'Projects', { size: 28, weight: 700 }));
  c.add(c.text(92 + textWidth('Projects', 28) + 18, 60, 'Click a card to open the repo', { size: 17, fill: p.muted }));
  const t = `${count} ${count === 1 ? 'repository' : 'repositories'}`;
  const tx = FULL - 40 - textWidth(t, 17);
  c.add(c.text(tx, 60, t, { size: 17, fill: p.muted }));
  const k = c.anim(kfPop(c, G));
  for (let i = 0; i < count; i++)
    c.add(c.rect(tx - 26 - (count - 1 - i) * 20, 46, 15, 15, { rx: 3, fill: p.levels[1 + (i % 4)], cls: `${k} ${c.delay(0.5 + i * 0.12)}` }));
  return c;
}

export function project({ data, langShade }, p, proj) {
  const info = data.sample ? null : data.projects?.[proj.key];
  const c = new Card({ w: HALF, h: 218, p, T: 12, label: `${proj.name}: ${proj.description}` });
  const G = 10.2;
  frame(c);
  c.add(pixelArt(c, 32, 30, BOOK, 3.4, { fill: p.lit, start: 0.1, step: 0.025, hold: G, gap: 0.12 }));

  let right = HALF - 32;
  if (info && Number.isFinite(info.stars)) {
    const t = fmtShort(info.stars);
    c.add(c.text(right, 52, t, { size: 18, fill: p.muted, anchor: 'end' }));
    right -= textWidth(t, 18) + 8;
    c.add(pixelArt(c, right - 18, 35, STAR, 2.7, { fill: p.muted, start: 0.5, step: 0.02, hold: G - 0.4, gap: 0.1 }));
    right -= 30;
  }
  const nameText = truncate(proj.name, charsThatFit(right - 68, 24));
  c.add(c.text(68, 54, nameText, { size: 24, weight: 700, fill: p.lit, cls: `${c.anim(kfFade(c, G - 0.2, 0))} ${c.delay(0.2)}` }));

  const lines = wrap(proj.description, charsThatFit(HALF - 64, 18), 3);
  lines.forEach((line, i) => {
    const d = 0.3 + i * 0.08;
    c.add(c.text(32, 96 + i * 26, line, { size: 18, fill: p.muted, cls: `${c.anim(kfFade(c, G - d, 4))} ${c.delay(d)}` }));
  });

  // Bottom row: language square, then tag chips.
  const by = 188;
  let x = 32;
  const k = c.anim(kfPop(c, G));
  if (proj.language) {
    c.add(c.rect(x, by - 14, 15, 15, { rx: 3, fill: langShade(p, proj.language), cls: `${k} ${c.delay(0.6)}` }));
    c.add(c.text(x + 24, by, proj.language, { size: 16, fill: p.text }));
    x += 24 + textWidth(proj.language, 16) + 22;
  }
  (proj.tags || []).slice(0, 3).forEach((tag, i) => {
    const t = `#${tag}`;
    const w = textWidth(t, 15) + 20;
    if (x + w > HALF - 32) return;
    c.add(
      `<g class="${k} ${c.delay(0.75 + i * 0.14)}">` +
        c.rect(x, by - 19, w, 27, { rx: 5, fill: p.levels[0], extra: ` stroke="${p.border}"` }) +
        c.text(x + 10, by, t, { size: 15, fill: p.strong }) +
        '</g>',
    );
    x += w + 10;
  });
  return c;
}

// ---------------------------------------------------------------- 8. links
export function linkButton(ctx, p, link) {
  const c = new Card({ w: 300, h: 84, p, T: 12, label: `${link.label}` });
  const G = 10.2;
  frame(c, 10);
  const k = c.anim(kfPop(c, G));
  c.add(c.rect(16, 16, 52, 52, { rx: 8, fill: p.lit, cls: `${k} ${c.delay(0.15)}` }));
  c.add(`<g class="${k} ${c.delay(0.32)}">${iconMarkup(findIcon(link.label, link.icon), 28, 28, 28, p.card)}</g>`);
  c.add(c.text(86, 52, truncate(link.label, 11), { size: 26, weight: 700, cls: `${c.anim(kfFade(c, G - 0.4, 0))} ${c.delay(0.4)}` }));
  c.add(pixelArt(c, 300 - 44, 31, ARROW, 3.6, { fill: p.muted, start: 0.55, step: 0.03, hold: G - 0.5, gap: 0.1 }));
  return c;
}

// ---------------------------------------------------------------- 9. footer
export function footer({ config }, p) {
  const c = new Card({ w: FULL, h: 200, p, T: 12, label: 'git push origin main: Everything up-to-date' });
  const G = 10.2, size = 22, cw = size * 0.6;
  frame(c);
  c.add(c.text(40, 62, '$', { size, weight: 700, fill: p.lit }));
  c.add(typed(c, 40 + 2 * cw, 62, 'git push origin main', size, { start: 0.2, dur: 0.8, hold: G - 0.2 }));

  const count = 40, cell = 21, s = 17;
  c.add(emptyGrid(c, 'fb', 40, 88, count, 1, cell, s, 3.5, p.levels[0]));
  const k = c.anim(kfPop(c, G));
  const bar = [];
  for (let i = 0; i < count; i++) {
    const f = p.shades[Math.min(6, Math.floor((i / count) * 7))];
    bar.push(c.rect(40 + i * cell, 88, s, s, { rx: 3.5, fill: f, cls: `${k} ${c.delay(1.2 + i * 0.04)}` }));
  }
  c.add(bar.join(''));
  const dp = 1.2 + count * 0.04 + 0.1;
  c.add(c.text(40 + count * cell + 14, 104, '100%', { size: 20, weight: 700, fill: p.strong, cls: `${c.anim(kfFade(c, G - dp, 0))} ${c.delay(dp)}` }));
  c.add(typed(c, 40, 158, 'Everything up-to-date', size, { start: dp + 0.3, dur: 0.7, hold: G - dp - 0.3, fill: p.text }));
  const dc = dp + 1.0;
  c.add(`<g class="${c.anim(kfFade(c, G - dc, 0))} ${c.delay(dc)}">${blinkCursor(c, 40 + textWidth('Everything up-to-date ', size), 158, size)}</g>`);
  return c;
}
