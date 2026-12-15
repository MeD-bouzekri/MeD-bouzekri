// Turn a photo into a small grid of brightness levels for the header.
// Each cell is -1 (background, drawn as an empty square) or 0..6 (dark..bright).

import fs from 'node:fs';
import sharp from 'sharp';

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function oklab(r, g, b) {
  const [lr, lg, lb] = [r / 255, g / 255, b / 255].map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Stand-in portrait, used until a real photo is added.
const PLACEHOLDER = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">
<defs><radialGradient id="f" cx="0.42" cy="0.38" r="0.7"><stop offset="0" stop-color="#f4d6bf"/><stop offset="0.65" stop-color="#d9a585"/><stop offset="1" stop-color="#a8704f"/></radialGradient></defs>
<rect width="400" height="400" fill="#ececec"/>
<path d="M40 400C52 318 120 292 200 292S348 318 360 400Z" fill="#26324a"/>
<path d="M166 236h68v74c-20 14-48 14-68 0z" fill="#b98261"/>
<ellipse cx="121" cy="196" rx="12" ry="20" fill="#c48e6c"/><ellipse cx="279" cy="196" rx="12" ry="20" fill="#c48e6c"/>
<ellipse cx="200" cy="188" rx="80" ry="98" fill="url(#f)"/>
<path d="M116 182C108 98 156 68 204 70c52 2 90 34 82 112-8-42-36-62-82-62-42 0-74 20-88 62z" fill="#231915"/>
<path d="M154 168q16-9 32 0M214 168q16-9 32 0" stroke="#231915" stroke-width="7" fill="none" stroke-linecap="round"/>
<ellipse cx="170" cy="190" rx="10" ry="7" fill="#231915"/><ellipse cx="230" cy="190" rx="10" ry="7" fill="#231915"/>
<path d="M200 200l-9 32h18" stroke="#9b6a4e" stroke-width="5" fill="none" stroke-linejoin="round"/>
<path d="M176 252q24 16 48 0" stroke="#7d4436" stroke-width="7" fill="none" stroke-linecap="round"/>
</svg>`;

export async function photoGrid(root, opts = {}) {
  const N = opts.size || 40;
  const file = opts.file ? `${root}/${opts.file}` : null;
  const placeholder = !file || !fs.existsSync(file);
  if (placeholder && opts.file) console.warn(`  photo: ${opts.file} not found, using a placeholder portrait`);

  let img;
  if (placeholder) img = sharp(Buffer.from(PLACEHOLDER));
  else {
    const rotated = await sharp(file).rotate().toBuffer();
    img = sharp(rotated);
    if (opts.crop) {
      // crop: { x, y, size } as fractions. x/y = centre of the face, size = side
      // of the square as a share of the photo's shorter side.
      const { width: W, height: H } = await sharp(rotated).metadata();
      const side = Math.round(Math.min(W, H) * Math.min(1, opts.crop.size ?? 1));
      const left = Math.round(Math.min(W - side, Math.max(0, (opts.crop.x ?? 0.5) * W - side / 2)));
      const top = Math.round(Math.min(H - side, Math.max(0, (opts.crop.y ?? 0.5) * H - side / 2)));
      img = sharp(await img.extract({ left, top, width: side, height: side }).toBuffer());
    }
  }

  // Without a manual crop, sharp's attention strategy keeps the busiest,
  // most skin-toned part of the picture: usually the face.
  const { data, info } = await img
    .resize(N, N, { fit: 'cover', position: sharp.strategy.attention })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const px = [];
  for (let i = 0; i < N * N; i++) {
    const [r, g, b, a] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3]];
    px.push({ lab: oklab(r, g, b), a });
  }
  const isBorder = (i) => i < N || i >= N * (N - 1) || i % N === 0 || i % N === N - 1;
  const bg = new Uint8Array(N * N);
  const mode = opts.background ?? 'auto';

  const flood = (isCandidate) => {
    const queue = [];
    for (let i = 0; i < N * N; i++) if (isBorder(i) && isCandidate(px[i].lab)) (bg[i] = 1), queue.push(i);
    while (queue.length) {
      const i = queue.pop();
      const x = i % N, y = Math.floor(i / N);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const j = ny * N + nx;
        if (!bg[j] && isCandidate(px[j].lab)) (bg[j] = 1), queue.push(j);
      }
    }
  };

  if (px.some((p) => p.a < 250)) {
    // Transparent PNG: the alpha channel is the background.
    px.forEach((p, i) => (bg[i] = p.a < 128 ? 1 : 0));
  } else if (mode === 'green') {
    // Plants or a green screen: remove green pixels, and the dark shadows
    // between leaves, wherever they connect to the edge of the picture.
    const green = opts.greenness ?? 0.012;
    flood(([L, a, b]) => (a < -green && Math.hypot(a, b) > 0.02) || (L < (opts.shadow ?? 0.3) && a < 0.004));
  } else if (mode !== 'keep') {
    // Plain background: flood-fill from the edges through similar colours.
    const tol = opts.tolerance ?? 0.09;
    let ref;
    if (typeof mode === 'string' && mode.startsWith('#')) {
      const h = mode.slice(1);
      ref = oklab(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16));
    } else {
      const edge = px.filter((_, i) => isBorder(i)).map((p) => p.lab);
      const med = (k) => edge.map((e) => e[k]).sort((a, b) => a - b)[Math.floor(edge.length / 2)];
      ref = [med(0), med(1), med(2)];
      const uniform = edge.filter((e) => dist(e, ref) < tol).length / edge.length;
      if (uniform < 0.55) ref = null; // busy background: keep everything
    }
    if (ref) {
      const queue = [];
      for (let i = 0; i < N * N; i++) if (isBorder(i) && dist(px[i].lab, ref) < tol) (bg[i] = 1), queue.push(i);
      while (queue.length) {
        const i = queue.pop();
        const x = i % N, y = Math.floor(i / N);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
          const j = ny * N + nx;
          if (!bg[j] && dist(px[j].lab, ref) < tol) (bg[j] = 1), queue.push(j);
        }
      }
      if (bg.reduce((s, v) => s + v, 0) > N * N * 0.8) bg.fill(0); // removed too much: undo
    }
  }

  // Tidy the mask: drop lone specks, fill pin-holes.
  for (let pass = 0; pass < 2; pass++) {
    const next = Uint8Array.from(bg);
    for (let i = 0; i < N * N; i++) {
      const x = i % N, y = Math.floor(i / N);
      let fg = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < N && ny < N && !bg[ny * N + nx]) fg++;
      }
      if (!bg[i] && fg <= 1) next[i] = 1;
      else if (bg[i] && fg >= 3 && !isBorder(i)) next[i] = 0;
    }
    bg.set(next);
  }

  // Stretch the face's brightness to use all seven shades.
  const Ls = px.filter((_, i) => !bg[i]).map((p) => p.lab[0]).sort((a, b) => a - b);
  const lo = Ls[Math.floor(Ls.length * 0.03)] ?? 0;
  const hi = Ls[Math.floor(Ls.length * 0.97)] ?? 1;
  const cells = px.map((p, i) => {
    if (bg[i]) return -1;
    const t = Math.min(1, Math.max(0, (p.lab[0] - lo) / Math.max(1e-6, hi - lo)));
    return Math.min(6, Math.floor(t * 7));
  });
  return { size: N, cells, placeholder, width: info.width };
}

// Average colour of the photo's most colourful pixels, to suggest an accent.
export async function dominantColour(file) {
  const { data } = await sharp(file).resize(64, 64, { fit: 'cover' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = [];
  for (let i = 0; i < data.length; i += 3) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    px.push({ r, g, b, sat: max ? (max - min) / max : 0, max });
  }
  const vivid = px.filter((p) => p.max > 60).sort((a, b) => b.sat - a.sat).slice(0, Math.ceil(px.length * 0.15));
  const avg = (k) => Math.round(vivid.reduce((s, p) => s + p[k], 0) / Math.max(1, vivid.length));
  return '#' + ['r', 'g', 'b'].map((k) => avg(k).toString(16).padStart(2, '0')).join('').toUpperCase();
}
