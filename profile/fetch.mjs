// Read public GitHub data for the username in profile/config.json and save it
// to profile/data/github.json. Needs GITHUB_TOKEN (the workflow's built-in
// token is enough). Without one it prints a message and exits cleanly.
// Usage: GITHUB_TOKEN=... node profile/fetch.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'profile', 'data', 'github.json');
const PLACEHOLDER = 'your-github-username';

const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'profile', 'config.json'), 'utf8'));
const login = String(config.username || '').trim();
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('fetch: no GITHUB_TOKEN set, skipping. The cards will use sample data, labelled "Sample data".');
  process.exit(0);
}
if (!login || login === PLACEHOLDER) {
  console.log('fetch: set "username" in profile/config.json first. Skipping, the cards will use sample data.');
  process.exit(0);
}

async function gql(query, variables = {}) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = await res.json();
  if (body.errors?.length) {
    const err = new Error(body.errors.map((e) => e.message).join('; '));
    err.partial = body.data;
    throw err;
  }
  return body.data;
}

const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

async function main() {
  // 1. Profile, totals and the last year's contribution calendar.
  const { user } = await gql(
    `query($login: String!) {
      user(login: $login) {
        login name createdAt
        followers { totalCount }
        pullRequests { totalCount }
        issues { totalCount }
        repositories(ownerAffiliations: OWNER, privacy: PUBLIC) { totalCount }
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks { contributionDays { date contributionCount contributionLevel } }
          }
        }
      }
    }`,
    { login },
  );
  if (!user) throw new Error(`No GitHub user called "${login}"`);

  // 2. Every public repo the user owns: stars and language sizes.
  const repos = [];
  let after = null;
  do {
    const d = await gql(
      `query($login: String!, $after: String) {
        user(login: $login) {
          repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC) {
            pageInfo { hasNextPage endCursor }
            nodes {
              name isFork stargazerCount forkCount
              languages(first: 30, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } }
            }
          }
        }
      }`,
      { login, after },
    );
    const page = d.user.repositories;
    repos.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);

  // 3. All-time commits: one contributionsCollection per year (the API's limit).
  const first = new Date(user.createdAt).getUTCFullYear();
  const now = new Date();
  const years = [];
  for (let y = first; y <= now.getUTCFullYear(); y++) years.push(y);
  let commits = 0;
  for (let i = 0; i < years.length; i += 10) {
    const chunk = years.slice(i, i + 10);
    const fields = chunk
      .map((y) => {
        const to = y === now.getUTCFullYear() ? now.toISOString() : `${y}-12-31T23:59:59Z`;
        return `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${to}") { totalCommitContributions }`;
      })
      .join('\n');
    const d = await gql(`query($login: String!) { user(login: $login) { ${fields} } }`, { login });
    for (const y of chunk) commits += d.user[`y${y}`].totalCommitContributions;
  }

  // 4. Stars and forks of the four projects in the config (if on GitHub).
  const projects = {};
  const targets = (config.projects || [])
    .map((p) => /github\.com\/([^/]+)\/([^/#?]+)/i.exec(String(p.url || '').replaceAll('{username}', login)))
    .filter(Boolean)
    .map((m) => ({ owner: m[1], name: m[2].replace(/\.git$/, '') }));
  if (targets.length) {
    const vars = {};
    const defs = [];
    const fields = targets.map((t, i) => {
      vars[`o${i}`] = t.owner;
      vars[`n${i}`] = t.name;
      defs.push(`$o${i}: String!, $n${i}: String!`);
      return `p${i}: repository(owner: $o${i}, name: $n${i}) { nameWithOwner stargazerCount forkCount primaryLanguage { name } }`;
    });
    let d;
    try {
      d = await gql(`query(${defs.join(', ')}) { ${fields.join('\n')} }`, vars);
    } catch (e) {
      d = e.partial || {}; // a repo that doesn't exist (yet) is not fatal
      console.warn(`fetch: some project repos were not found (${e.message})`);
    }
    targets.forEach((t, i) => {
      const r = d?.[`p${i}`];
      if (r) projects[`${t.owner}/${t.name}`.toLowerCase()] = { stars: r.stargazerCount, forks: r.forkCount, language: r.primaryLanguage?.name ?? null };
    });
  }

  const own = repos.filter((r) => !r.isFork);
  const sizes = new Map();
  for (const r of own)
    for (const e of r.languages.edges) {
      const prev = sizes.get(e.node.name) || { name: e.node.name, size: 0, color: e.node.color };
      prev.size += e.size;
      sizes.set(e.node.name, prev);
    }

  const cal = user.contributionsCollection.contributionCalendar;
  const today = now.toISOString().slice(0, 10);
  const days = cal.weeks
    .flatMap((w) => w.contributionDays)
    .filter((d) => d.date <= today)
    .map((d) => ({ date: d.date, count: d.contributionCount, level: LEVEL[d.contributionLevel] ?? 0 }));

  const out = {
    login: user.login,
    name: user.name,
    fetchedAt: now.toISOString(),
    followers: user.followers.totalCount,
    stats: {
      commits,
      pullRequests: user.pullRequests.totalCount,
      issues: user.issues.totalCount,
      stars: own.reduce((s, r) => s + r.stargazerCount, 0),
      repos: user.repositories.totalCount,
    },
    calendar: { total: cal.totalContributions, days },
    languages: [...sizes.values()].sort((a, b) => b.size - a.size),
    projects,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
  console.log(
    `fetch: saved data for @${out.login}: ${out.stats.commits} commits, ${out.stats.pullRequests} PRs, ` +
      `${out.stats.issues} issues, ${out.stats.stars} stars, ${out.stats.repos} repos, ${out.followers} followers, ` +
      `${out.calendar.total} contributions in the last year, ${out.languages.length} languages.`,
  );
}

main().catch((err) => {
  console.error(`fetch: failed: ${err.message}`);
  process.exit(1);
});
