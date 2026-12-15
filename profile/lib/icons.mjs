// Logos from simple-icons, with simple line icons for anything it lacks.

import * as si from 'simple-icons';
import { n } from './svg.mjs';

const bySlug = new Map();
const byTitle = new Map();

// simple-icons' own slug rule: + -> plus, . -> dot, & -> and, then a-z0-9 only.
const slugify = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\+/g, 'plus')
    .replace(/^\./, 'dot-')
    .replace(/\./g, 'dot')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');

for (const icon of Object.values(si)) {
  if (!icon || !icon.slug) continue;
  bySlug.set(icon.slug, icon);
  byTitle.set(slugify(icon.title), icon);
}

// 24x24 line drawings, square caps to match the pixel look.
const LINE = {
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="1.5"/><path d="M3.5 7l8.5 6.5L20.5 7"/>',
  linkedin:
    '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M8 10.5V17M8 7.2v.1M12 17v-6.5M12 13.6c0-2 1.3-3.1 2.8-3.1s2.7.9 2.7 3.1V17"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M12.5 15H17"/>',
  box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  spark: '<path d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>',
};

const DEFAULT_LINE = { email: 'mail', mail: 'mail', linkedin: 'linkedin', website: 'globe', site: 'globe', portfolio: 'globe' };

// Find an icon by an explicit "icon" value ("react", "line:mail") or by name.
export function findIcon(name, icon) {
  if (icon && String(icon).startsWith('line:')) {
    const key = String(icon).slice(5);
    return { type: 'line', key: LINE[key] ? key : 'code' };
  }
  const hit = (icon && bySlug.get(String(icon).toLowerCase())) || bySlug.get(slugify(name)) || byTitle.get(slugify(name));
  if (hit) return { type: 'brand', path: hit.path, title: hit.title };
  const key = DEFAULT_LINE[slugify(icon || name)] || 'code';
  return { type: 'line', key };
}

// Markup for an icon of `size` px with its top-left corner at x, y.
export function iconMarkup(found, x, y, size, color) {
  const s = size / 24;
  if (found.type === 'brand') return `<path transform="translate(${n(x)} ${n(y)}) scale(${Math.round(s * 1000) / 1000})" fill="${color}" d="${found.path}"/>`;
  return (
    `<g transform="translate(${n(x)} ${n(y)}) scale(${Math.round(s * 1000) / 1000})" fill="none" stroke="${color}" ` +
    `stroke-width="1.9" stroke-linecap="square" stroke-linejoin="round">${LINE[found.key]}</g>`
  );
}
