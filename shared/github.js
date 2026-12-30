// Reads a public repo from the GitHub API. The server passes a token (5,000 requests an hour).
// Without the server, the browser calls GitHub signed out (60 an hour), so one repo must stay cheap:
// about 17 requests for a small repo and 25 for one with more than 100 commits.
import { buildTimeline, pickEvenly } from './core.js';

const API = 'https://api.github.com';
const DAY = 24 * 60 * 60 * 1000;
const PREFIX = 'repocity:';
const KEEP = 4;

export class CityError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function minutesUntil(resetSeconds, now) {
  return Math.max(1, Math.ceil((resetSeconds * 1000 - now) / 60000));
}

export function lastPage(link) {
  const m = /[?&]page=(\d+)[^>]*>;\s*rel="last"/.exec(link ?? '');
  return m ? Number(m[1]) : 1;
}

export async function get(path, { fetch = globalThis.fetch.bind(globalThis), now = Date.now, token, timeout = 20000 } = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'repocity', ...(token && { Authorization: `Bearer ${token}` }) },
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new CityError('offline', 'Could not reach GitHub. Check your internet and try again.');
  }
  if (res.ok) return { data: await res.json(), link: res.headers.get('link'), left: res.headers.get('x-ratelimit-remaining') };
  if (res.status === 429 || (res.status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.get('retry-after')))) {
    const wait = Number(res.headers.get('retry-after'));
    const mins = wait ? Math.ceil(wait / 60) : minutesUntil(Number(res.headers.get('x-ratelimit-reset')) || now() / 1000 + 3600, now());
    throw new CityError('limit', `The hourly GitHub request limit is used up. Try again in about ${mins} minute${mins === 1 ? '' : 's'}. The example repos still work.`);
  }
  if (res.status === 404) throw new CityError('missing', 'GitHub cannot find this repo. Check the spelling. Private repos do not work here.');
  if (res.status === 409) throw new CityError('empty', 'This repo is empty, so there is nothing to build yet.');
  throw new CityError('github', `GitHub answered with an error (${res.status}). Try again in a little while.`);
}

export async function fetchCity(repo, { fetch = globalThis.fetch.bind(globalThis), onProgress = () => {}, now = Date.now, token } = {}) {
  const opts = { fetch, now, token };
  onProgress(0, 'Reading the commit list');
  const first = await get(`/repos/${repo}/commits?per_page=100`, opts);
  if (!first.data.length) throw new CityError('empty', 'This repo has no commits yet.');
  let total = first.data.length;
  let commits;
  if (lastPage(first.link) > 1) {
    total = lastPage((await get(`/repos/${repo}/commits?per_page=1`, opts)).link);
    const spots = pickEvenly(total, 10);
    let done = 0;
    commits = await Promise.all(spots.map(async (age) => {
      // "age" counts back from the newest commit.
      const c = age < first.data.length ? first.data[age] : (await get(`/repos/${repo}/commits?per_page=1&page=${age + 1}`, opts)).data[0];
      onProgress(++done / (spots.length * 2), 'Finding moments in history');
      return c;
    }));
    commits = commits.filter(Boolean);
  } else {
    commits = pickEvenly(total, 13).map((i) => first.data[i]);
  }
  commits.reverse();
  let done = 0;
  let left = null;
  let truncated = false;
  const snapshots = await Promise.all(commits.map(async (c) => {
    const res = await get(`/repos/${repo}/git/trees/${c.commit.tree.sha}?recursive=1`, opts);
    truncated ||= Boolean(res.data.truncated);
    if (res.left !== null) left = Math.min(left ?? Infinity, Number(res.left));
    onProgress(0.5 + ++done / (commits.length * 2), 'Collecting files');
    return {
      sha: c.sha.slice(0, 7),
      date: c.commit.committer?.date ?? c.commit.author?.date,
      message: c.commit.message.split('\n')[0].slice(0, 90),
      files: res.data.tree.filter((t) => t.type === 'blob'),
    };
  }));
  const city = buildTimeline(repo, snapshots, total);
  if (!city.files.length) throw new CityError('empty', 'This repo has no files to build with.');
  const recent = first.data.map((c) => ({ sha: c.sha.slice(0, 7), date: c.commit.committer?.date ?? c.commit.author?.date, message: c.commit.message.split('\n')[0].slice(0, 90) }));
  return { ...city, truncated, left, recent };
}

export function readCache(store, repo, now = Date.now()) {
  try {
    const hit = JSON.parse(store.getItem(PREFIX + repo.toLowerCase()));
    return hit && now - hit.at < DAY ? hit.city : null;
  } catch { return null; }
}

export function writeCache(store, city, now = Date.now()) {
  try {
    const entries = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key.startsWith(PREFIX)) continue;
      let at = 0;
      try { at = JSON.parse(store.getItem(key)).at; } catch { /* broken entry: treat as oldest */ }
      entries.push([key, at]);
    }
    entries.sort((a, b) => b[1] - a[1]).slice(KEEP - 1).forEach(([key]) => store.removeItem(key));
    store.setItem(PREFIX + city.repo.toLowerCase(), JSON.stringify({ at: now, city }));
    return true;
  } catch { return false; } // Storage is full or blocked. The city still works, it is just not saved.
}

/** Everything the app shows about a repo, in one object. */
export async function analyzeRepo(repo, options = {}) {
  const { onProgress = () => {} } = options;
  onProgress(0, 'Finding the repo');
  const { data: r } = await get(`/repos/${repo}`, options);
  const [languages, people] = await Promise.all([
    get(`/repos/${r.full_name}/languages`, options).then((x) => x.data),
    // GitHub refuses the contributor list for a few very large repos. The rest still works.
    get(`/repos/${r.full_name}/contributors?per_page=10`, options).then((x) => x.data, () => []),
  ]);
  const { recent, ...city } = await fetchCity(r.full_name, options);
  return { ...city, recent, ...describe(r, languages, people), analyzedAt: new Date((options.now ?? Date.now)()).toISOString() };
}

export function describe(r, languages, people) {
  return {
    repo: r.full_name,
    meta: {
      description: r.description ?? '', stars: r.stargazers_count, forks: r.forks_count, issues: r.open_issues_count,
      license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : null,
      branch: r.default_branch, created: r.created_at, pushed: r.pushed_at, sizeKB: r.size,
    },
    languages: Object.entries(languages).map(([name, bytes]) => ({ name, bytes })),
    contributors: Array.isArray(people) ? people.map((p) => ({ login: p.login, commits: p.contributions })) : [],
  };
}

export async function lastCommitFor(repo, path, options) {
  const { data } = await get(`/repos/${repo}/commits?per_page=1&path=${encodeURIComponent(path)}`, options);
  const c = data[0];
  return c ? { sha: c.sha.slice(0, 7), date: c.commit.committer?.date, message: c.commit.message.split('\n')[0] } : null;
}

/** Raw files do not count towards the API limit. Returns null when a file cannot be read. */
export async function readFile(repo, path, { fetch = globalThis.fetch.bind(globalThis), limit = 200_000 } = {}) {
  try {
    const url = `https://raw.githubusercontent.com/${repo}/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const text = await res.text();
    if (text.slice(0, 2000).includes('\0')) return null;
    return text.slice(0, limit);
  } catch { return null; }
}
