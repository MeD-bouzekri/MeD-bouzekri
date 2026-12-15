// Load fetched GitHub data, or build clearly-labelled sample data when there
// is none. Also: streaks and date formatting.

import fs from 'node:fs';
import { rng } from './svg.mjs';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const parse = (d) => Date.parse(d + 'T00:00:00Z');

export const weekday = (d) => new Date(parse(d)).getUTCDay();
export const monthOf = (d) => MONTHS[new Date(parse(d)).getUTCMonth()];

export function fmtDate(d, withYear = true) {
  const x = new Date(parse(d));
  return `${MONTHS[x.getUTCMonth()]} ${x.getUTCDate()}${withYear ? `, ${x.getUTCFullYear()}` : ''}`;
}

export function fmtRange(a, b) {
  if (!a) return 'No streak yet';
  if (a === b) return fmtDate(a);
  const sameYear = a.slice(0, 4) === b.slice(0, 4);
  return `${fmtDate(a, !sameYear)} – ${fmtDate(b)}`;
}

export const fmtNum = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export function fmtShort(v) {
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (v >= 1e5) return `${Math.round(v / 1e3)}k`;
  if (v >= 1e4) return `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
  return fmtNum(v);
}

export function streaks(days) {
  let longest = { len: 0, start: null, end: null };
  let run = { len: 0, start: null, end: null };
  for (const d of days) {
    if (d.count > 0) {
      if (!run.len) run.start = d.date;
      run.len++;
      run.end = d.date;
      if (run.len >= longest.len) longest = { ...run }; // ties: keep the latest
    } else run = { len: 0, start: null, end: null };
  }
  // The current streak survives a quiet today: count back from yesterday then.
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  let len = 0;
  const end = days[i]?.date ?? null;
  while (i >= 0 && days[i].count > 0) len++, i--;
  const current = len ? { len, start: days[i + 1].date, end } : { len: 0, start: null, end: null };
  return { longest, current };
}

// Contribution levels from quartiles of the non-zero days, like GitHub.
function levels(days) {
  const counts = days.map((d) => d.count).filter((c) => c > 0).sort((a, b) => a - b);
  const q = (p) => counts[Math.floor((counts.length - 1) * p)] ?? 1;
  const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)];
  return days.map((d) => ({ ...d, level: d.count === 0 ? 0 : d.count <= q1 ? 1 : d.count <= q2 ? 2 : d.count <= q3 ? 3 : 4 }));
}

function sampleData(config, today) {
  const rand = rng(`sample:${config.username}`);
  const end = parse(today);
  let start = end - 364 * DAY;
  start -= new Date(start).getUTCDay() * DAY; // calendars start on a Sunday
  const days = [];
  let active = rand() < 0.5;
  for (let t = start; t <= end; t += DAY) {
    const dow = new Date(t).getUTCDay();
    active = active ? rand() < 0.84 : rand() < 0.42;
    const busy = dow === 0 || dow === 6 ? 0.55 : 1;
    const count = active ? Math.max(1, Math.round(rand() ** 2 * 14 * busy + rand() * 2)) : 0;
    days.push({ date: iso(t), count });
  }
  // One clear long streak, so the card has something to light up.
  const from = Math.floor(days.length * 0.55);
  for (let k = 0; k < 34; k++) days[from + k].count ||= 1 + Math.floor(rand() * 6);
  days[from - 1].count = 0;
  days[from + 34].count = 0;
  return {
    sample: true,
    login: config.username,
    followers: 97,
    stats: { commits: 1287, pullRequests: 64, issues: 23, stars: 156, repos: 28 },
    calendar: { days: levels(days), total: days.reduce((s, d) => s + d.count, 0) },
    languages: [
      { name: 'TypeScript', size: 412000 },
      { name: 'JavaScript', size: 233000 },
      { name: 'CSS', size: 98000 },
      { name: 'HTML', size: 61000 },
      { name: 'GLSL', size: 30000 },
      { name: 'Python', size: 22000 },
      { name: 'Shell', size: 6000 },
    ],
    projects: {},
  };
}

export function loadData(root, config) {
  const file = `${root}/profile/data/github.json`;
  const today = iso(Date.now());
  if (fs.existsSync(file)) {
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (String(d.login).toLowerCase() === String(config.username).toLowerCase() && d.calendar?.days?.length) {
      const days = d.calendar.days.map((x) => ({ date: x.date, count: x.count, level: x.level ?? 0 }));
      return { ...d, sample: false, calendar: { ...d.calendar, days } };
    }
    console.warn('  data: profile/data/github.json is for another user, using sample data');
  } else console.warn('  data: no profile/data/github.json yet, using sample data (run fetch with GITHUB_TOKEN)');
  return sampleData(config, today);
}
