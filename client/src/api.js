// Talks to the RepoCity server when there is one. On a static host such as GitHub Pages
// there is none, so the same shared code runs in the browser instead.
import { analyzeRepo, lastCommitFor, readCache, readFile, writeCache } from '../../shared/github.js';
import { loadSources, makeIndex, searchIndex, findLinks } from '../../shared/sources.js';
import { filesAt } from '../../shared/insights.js';

export const EXAMPLES = ['expressjs/express', 'pallets/flask'];
const store = (() => { try { return localStorage; } catch { return null; } })();
const opened = new Map();
const sources = new Map();

async function call(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers: { 'X-Requested-With': 'repocity', ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  } catch { throw new Error('Could not reach the server. Check your internet and try again.'); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? 'The server had a problem. Please try again.');
  return data;
}

let health;
/** { server, ai, login }: what this copy of RepoCity can do. */
export function abilities() {
  if (import.meta.env.MODE === 'pages') return Promise.resolve({ server: false, ai: false, login: false }); // Built for a static host.
  health ??= fetch('/api/health').then((r) => (r.ok ? r.json() : null)).then((h) => ({ server: Boolean(h?.ok), ai: Boolean(h?.ai), login: Boolean(h?.login), github: Boolean(h?.github) }))
    .catch(() => ({ server: false, ai: false, login: false }));
  return health;
}

let current = null;
/** The repo that was opened last, for the quick search. */
export const currentRepo = () => current;

/** quiet: used by the start page, which shows an example without "opening" it. */
export async function openRepo(repo, onProgress = () => {}, { quiet = false } = {}) {
  const key = repo.toLowerCase();
  if (opened.has(key)) { if (!quiet) note(opened.get(key)); return opened.get(key); }
  const example = EXAMPLES.find((e) => e.toLowerCase() === key);
  let city;
  if (example) {
    const res = await fetch(`./data/${example.replace('/', '__')}.json`);
    if (!res.ok) throw new Error('The example repo could not be loaded. Refresh the page to try again.');
    city = await res.json();
  } else if ((await abilities()).server) {
    onProgress(null, 'Reading the repo');
    city = await call('/repositories/analyze', { method: 'POST', body: { url: repo } });
  } else {
    city = readCache(store, repo);
    if (!city) { city = await analyzeRepo(repo, { onProgress }); writeCache(store, city); }
  }
  opened.set(key, city);
  opened.set(city.repo.toLowerCase(), city);
  if (!quiet) note(city);
  return city;
}

function note(city) {
  current = city;
  if (EXAMPLES.includes(city.repo)) me().then((user) => user && call('/users/history', { method: 'POST', body: brief(city) })).catch(() => {}); // Missing history is not worth an error.
  remember(city);
}

export async function openFile(city, path) {
  if ((await abilities()).server && !EXAMPLES.includes(city.repo)) return call(`/repositories/${city.repo}/file?path=${encodeURIComponent(path)}`);
  const [text, commit] = await Promise.all([readFile(city.repo, path), lastCommitFor(city.repo, path).catch(() => null)]);
  return { text, commit };
}

function readSources(city, onProgress) {
  if (!sources.has(city.repo)) {
    const job = loadSources(city, { onProgress }).then((list) => {
      if (!list.length) throw new Error('Could not read the files from GitHub. Please try again.');
      return list;
    });
    job.catch(() => sources.delete(city.repo));
    sources.set(city.repo, job);
  }
  return sources.get(city.repo);
}

export async function openLinks(city, onProgress) {
  if (city.links) return city.links; // The example repos carry their links with them.
  const list = await readSources(city, onProgress);
  return { read: list.length, links: findLinks(list, filesAt(city).map((f) => f.path)) };
}

export async function ask(city, question, onProgress) {
  if ((await abilities()).ai) return call('/ask', { method: 'POST', body: { repo: city.repo, question } });
  const list = await readSources(city, onProgress);
  list.index ??= makeIndex(list);
  return { answer: null, passages: searchIndex(list.index, question) };
}

// ---------- saved repos: on the account when logged in, otherwise in this browser ----------

const read = (name) => { try { return JSON.parse(store.getItem(name)) ?? []; } catch { return []; } };
const write = (name, value) => { try { store.setItem(name, JSON.stringify(value)); } catch { /* storage is full or blocked */ } };
const brief = (c) => ({ repo: c.repo, description: c.meta.description, stars: c.meta.stars, language: c.languages[0]?.name ?? null, at: new Date().toISOString() });
const put = (name, city, limit) => write(name, [brief(city), ...read(name).filter((r) => r.repo !== city.repo)].slice(0, limit));
const remember = (city) => put('repocity-history', city, 30);

export const me = async () => ((await abilities()).login ? (await call('/me')).user : null);
export const signup = async (form) => (await call('/auth/signup', { method: 'POST', body: form })).user;
export const login = async (form) => (await call('/auth/login', { method: 'POST', body: form })).user;
export const changePassword = (form) => call('/auth/password', { method: 'POST', body: form });
export const logout = () => call('/auth/logout', { method: 'POST', body: {} });
export const deleteAccount = () => call('/me', { method: 'DELETE' });
export const savedRepos = async (user) => (user ? call('/users/saved') : read('repocity-saved'));
export const historyRepos = async (user) => (user ? call('/users/history') : read('repocity-history'));
export async function saveRepo(user, city) {
  if (user) await call('/repositories/save', { method: 'POST', body: { repo: city.repo } }); else put('repocity-saved', city, 100);
}
export async function unsaveRepo(user, repo) {
  if (user) await call(`/repositories/save/${repo}`, { method: 'DELETE' }); else write('repocity-saved', read('repocity-saved').filter((r) => r.repo !== repo));
}
