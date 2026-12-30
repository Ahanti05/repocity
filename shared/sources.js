// Reads source files, finds which file uses which, and finds passages that answer a question.
import { kindOf } from './core.js';
import { readFile } from './github.js';
import { filesAt, extOf } from './insights.js';

const LINKABLE = /\.(m?[jt]s|[cj]s|[jt]sx|vue|svelte|py|java|c|h|cc|cpp|hpp)$/i;
const READABLE = /\.(m?[jt]s|[cj]s|[jt]sx|vue|svelte|py|java|c|h|cc|cpp|hpp|go|rs|rb|php|cs|kt|swift|md|mdx|rst|txt|sql|sh)$/i;
const READ_LIMIT = 60 * 1024;

/** Chooses which files are worth reading, most useful first. */
export function chooseSources(city, limit = 160) {
  const score = (f) => {
    const kind = kindOf(f.path);
    if (/^readme/i.test(f.path)) return 1000;
    return { code: 100, docs: 40, test: 15 }[kind] - f.path.split('/').length * 4 + Math.min(20, f.changes)
      - (/(^|\/)(examples?|vendor|dist|build|locales?|i18n|migrations)\//i.test(f.path) ? 60 : 0);
  };
  return filesAt(city)
    .filter((f) => READABLE.test(f.path) && f.size > 0 && f.size <= READ_LIMIT && !/\.min\.\w+$/.test(f.path) && ['code', 'docs', 'test'].includes(kindOf(f.path)))
    .map((f) => [f, score(f)]).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([f]) => f.path);
}

export async function loadSources(city, { fetch, limit, onProgress = () => {} } = {}) {
  const paths = chooseSources(city, limit);
  const out = [];
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < paths.length) {
      const path = paths[next++];
      const text = await readFile(city.repo, path, { fetch });
      if (text) out.push({ path, text });
      onProgress(++done / paths.length);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return out.sort((a, b) => paths.indexOf(a.path) - paths.indexOf(b.path));
}

// ---------- links between files ----------

export function findImports(path, text) {
  const all = (re) => [...text.matchAll(re)].map((m) => m[1]);
  const ext = extOf(path);
  if (/^(m?[jt]s|[cj]s|[jt]sx|vue|svelte)$/.test(ext)) {
    return [
      ...all(/^\s*(?:import|export)\s[^'"`;]*?from\s*['"]([^'"\n]+)['"]/gm),
      ...all(/^\s*import\s*['"]([^'"\n]+)['"]/gm),
      ...all(/\b(?:require|import)\(\s*['"]([^'"\n]+)['"]\s*\)/g),
    ].filter((s) => s.startsWith('.'));
  }
  if (ext === 'py') {
    const found = [];
    for (const m of text.matchAll(/^\s*from\s+(\.*[\w.]*)\s+import\s+(\([^)]*\)|[^\n#]+)/gm)) {
      const base = m[1];
      const names = m[2].replace(/[()\\]/g, ' ').split(',').map((s) => s.trim().split(/\s+/)[0]).filter((s) => /^\w+$/.test(s));
      // "from . import views" may name files, so the longer path is tried first.
      for (const n of names) found.push(`${base}${base.endsWith('.') ? '' : '.'}${n}|${base}`);
    }
    for (const m of text.matchAll(/^\s*import\s+([\w., \t]+)/gm)) found.push(...m[1].split(',').map((s) => s.trim().split(/\s+/)[0]).filter(Boolean));
    return [...new Set(found)];
  }
  if (ext === 'java') return all(/^\s*import\s+(?:static\s+)?([\w.]+);/gm);
  if (/^(c|h|cc|cpp|hpp)$/.test(ext)) return all(/^\s*#\s*include\s*"([^"\n]+)"/gm);
  return [];
}

function joinPath(from, rel) {
  const out = from.split('/').slice(0, -1);
  for (const part of rel.split('/')) {
    if (part === '..') { if (!out.length) return null; out.pop(); } else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

export function resolveImport(from, spec, paths) {
  const ext = extOf(from);
  if (ext === 'py') {
    for (const option of spec.split('|')) {
      const dots = option.match(/^\.*/)[0].length;
      const rest = option.slice(dots).replaceAll('.', '/');
      const base = dots ? joinPath(from, `${'../'.repeat(dots - 1)}${rest}`) : rest;
      if (base === null) continue;
      const roots = dots ? [''] : ['', 'src/', 'lib/', `${from.split('/').slice(0, -1).join('/')}/`];
      for (const r of roots) for (const end of ['.py', '/__init__.py']) if (base && paths.has(r + base + end)) return r + base + end;
    }
    return null;
  }
  if (ext === 'java') {
    const end = `${spec.replaceAll('.', '/')}.java`;
    for (const p of paths) if (p === end || p.endsWith(`/${end}`)) return p;
    return null;
  }
  const base = joinPath(from, spec);
  if (base === null) return null;
  if (/^(c|h|cc|cpp|hpp)$/.test(ext)) return [base, `include/${spec}`, `src/${spec}`].find((p) => paths.has(p)) ?? null;
  const bare = base.replace(/\.[cm]?jsx?$/, ''); // TypeScript files are often imported with a .js ending.
  const ends = ['.js', '.ts', '.tsx', '.jsx', '.mjs', '.cjs', '.mts', '.vue', '.svelte', '.json'];
  const tries = [base, ...ends.map((e) => base + e), ...ends.map((e) => bare + e), ...ends.map((e) => `${base ? `${base}/` : ''}index${e}`)];
  return tries.find((p) => p && paths.has(p)) ?? null;
}

/** Links as [from, to] pairs of file paths. Only files that were read can be the "from" side. */
export function findLinks(sources, allPaths) {
  const paths = new Set(allPaths);
  const seen = new Set();
  const links = [];
  for (const { path, text } of sources) {
    if (!LINKABLE.test(path)) continue;
    for (const spec of findImports(path, text)) {
      const to = resolveImport(path, spec, paths);
      const key = `${path}\n${to}`;
      if (!to || to === path || seen.has(key)) continue;
      seen.add(key);
      links.push([path, to]);
    }
  }
  return links;
}

// ---------- search ----------

const STOP = new Set('a an and are as at be by can could do does file files find for from get has have how i in into is it its me of on or repo repository show tell that the their there this to use used uses what when where which who why will with work works you your handle handles implemented purpose contain contains project code folder'.split(' '));
const ALSO = {
  authentication: ['auth', 'login', 'session'], auth: ['login', 'session', 'authenticate'], login: ['auth', 'signin', 'session'],
  database: ['db', 'sql', 'mongo', 'model'], db: ['database', 'sql'], route: ['router', 'endpoint', 'url'], api: ['route', 'endpoint'],
  test: ['spec'], config: ['settings', 'options'], setting: ['config'], error: ['exception'], install: ['setup'], start: ['run', 'install'], run: ['start', 'install'],
};

const stem = (w) => (w.length > 4 ? w.replace(/(ies)$/, 'y').replace(/(?<=[^s])s$/, '') : w);

export function words(text) {
  return (text.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z][a-z\d]+/g) ?? []).map(stem);
}

export function makeIndex(sources, size = 36, step = 28) {
  const chunks = [];
  for (const { path, text } of sources) {
    const lines = text.split('\n');
    for (let at = 0; at < lines.length; at += step) {
      const part = lines.slice(at, at + size);
      if (part.join('').trim().length < 30) continue;
      const counts = new Map();
      const count = (w, n) => counts.set(w, (counts.get(w) ?? 0) + n);
      const body = words(part.join('\n'));
      body.forEach((w) => count(w, 1));
      words(path).forEach((w) => count(w, 3)); // A match in the file name matters more.
      chunks.push({ path, from: at + 1, to: at + part.length, text: part.join('\n'), counts, length: body.length });
      if (at + size >= lines.length) break;
    }
  }
  const seenIn = new Map();
  for (const c of chunks) for (const w of c.counts.keys()) seenIn.set(w, (seenIn.get(w) ?? 0) + 1);
  return { chunks, seenIn, average: chunks.reduce((s, c) => s + c.length, 0) / (chunks.length || 1) };
}

/** Ranks passages with BM25, a standard keyword-search formula. At most two passages per file. */
export function searchIndex(index, question, limit = 5) {
  const terms = new Map();
  const overview = /\b(purpose|about|overview|what (is|does) (this|it)|summary)\b/i.test(question);
  for (const w of words(question)) {
    if (STOP.has(w)) continue;
    terms.set(w, 1);
    for (const other of ALSO[w] ?? []) if (!terms.has(other)) terms.set(other, 0.45);
  }
  const total = index.chunks.length;
  const scored = index.chunks.map((c) => {
    let score = overview && /^readme/i.test(c.path) && c.from === 1 ? 12 : 0;
    for (const [w, weight] of terms) {
      const n = c.counts.get(w);
      if (!n) continue;
      const df = index.seenIn.get(w);
      const idf = Math.log(1 + (total - df + 0.5) / (df + 0.5));
      score += weight * idf * ((n * 2.3) / (n + 1.3 * (0.3 + (0.7 * c.length) / index.average)));
    }
    if (kindOf(c.path) === 'test') score *= 0.6;
    return { path: c.path, from: c.from, to: c.to, text: c.text, score };
  }).filter((c) => c.score > 0.5).sort((a, b) => b.score - a.score);
  const per = {};
  return scored.filter((c) => (per[c.path] = (per[c.path] ?? 0) + 1) <= 2).slice(0, limit);
}
