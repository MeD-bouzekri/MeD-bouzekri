// Colour helpers: sRGB <-> OKLab/OKLCH, mixing, gamut clamping, and the
// palette builder that turns one accent colour into every shade the cards use.

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export function hexToRgb(hex) {
  let h = String(hex).trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`Not a hex colour: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}

export function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function rgbToOklab([r, g, b]) {
  const [lr, lg, lb] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinearRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function hexToOklch(hex) {
  const [L, a, b] = rgbToOklab(hexToRgb(hex));
  const C = Math.hypot(a, b);
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return [L, C, h];
}

const inGamut = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

// OKLCH -> hex, lowering chroma until the colour fits in sRGB.
export function oklchToHex([L, C, h]) {
  const rad = (h * Math.PI) / 180;
  let lo = 0, hi = C;
  let lin = oklabToLinearRgb([L, C * Math.cos(rad), C * Math.sin(rad)]);
  if (!inGamut(lin)) {
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      lin = oklabToLinearRgb([L, mid * Math.cos(rad), mid * Math.sin(rad)]);
      if (inGamut(lin)) lo = mid; else hi = mid;
    }
    lin = oklabToLinearRgb([L, lo * Math.cos(rad), lo * Math.sin(rad)]);
  }
  return rgbToHex(lin.map((v) => toGamma(clamp01(v))));
}

// Mix two colours in OKLab. t = 0 gives a, t = 1 gives b.
export function mix(a, b, t) {
  const A = rgbToOklab(hexToRgb(a));
  const B = rgbToOklab(hexToRgb(b));
  const lin = oklabToLinearRgb(A.map((v, i) => v + (B[i] - v) * t));
  return rgbToHex(lin.map((v) => toGamma(clamp01(v))));
}

// Sample a multi-stop ramp at n evenly spaced points (OKLab interpolation).
export function ramp(stops, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = (i / (n - 1)) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(p));
    out.push(mix(stops[k], stops[k + 1], p - k));
  }
  return out;
}

export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// The reference palette (the original red brief). Its lightness and chroma
// structure is kept; only the hue is moved to the chosen accent.
export const REFERENCE = {
  accent: '#E1141A',
  light: {
    card: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', muted: '#7A5E5A',
    levels: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'],
  },
  dark: {
    card: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', muted: '#A98F8B',
    levels: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
  },
};

// Move one reference colour onto the new accent: same lightness, chroma scaled
// by how colourful the new accent is, hue rotated by the same amount.
function remap(refHex, refAccent, newAccent) {
  const [L, C, h] = hexToOklch(refHex);
  const [, rc, rh] = refAccent;
  const [, nc, nh] = newAccent;
  const chroma = C * (rc > 0 ? nc / rc : 1);
  // Neutrals (low chroma) follow the new hue fully; strong colours keep their
  // small hue offset so the ramp still feels warm-to-cool like the reference.
  const offset = C < 0.06 ? 0 : (((h - rh + 540) % 360) - 180) * 0.5;
  return oklchToHex([L, chroma, (nh + offset + 360) % 360]);
}

export function buildPalette(theme = {}) {
  const accentHex = (theme.accent || REFERENCE.accent).toUpperCase();
  const ref = hexToOklch(REFERENCE.accent);
  const acc = hexToOklch(accentHex);
  const make = (mode) => {
    const r = REFERENCE[mode];
    const same = accentHex === REFERENCE.accent;
    const p = {
      card: same ? r.card : remap(r.card, ref, acc),
      border: same ? r.border : remap(r.border, ref, acc),
      text: same ? r.text : remap(r.text, ref, acc),
      muted: same ? r.muted : remap(r.muted, ref, acc),
      levels: same ? [...r.levels] : r.levels.map((c, i) => (i === 3 ? accentHex : remap(c, ref, acc))),
    };
    Object.assign(p, theme[mode] || {});
    if (theme[mode]?.levels) p.levels = [...theme[mode].levels];
    // Seven shades for the photo and the language grid, faintest first.
    p.shades = ramp(p.levels.slice(1), 7);
    // The colour a square turns when it "lights up".
    p.lit = mode === 'light' ? p.levels[3] : p.levels[4];
    // Strongest shade: for small accent text that must stay readable.
    p.strong = p.levels[4];
    p.mode = mode;
    return p;
  };
  return { accent: accentHex, light: make('light'), dark: make('dark') };
}
