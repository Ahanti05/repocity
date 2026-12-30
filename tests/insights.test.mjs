import test from 'node:test';
import assert from 'node:assert/strict';
import { statsOf, listFolder, healthTips, filesAt, extOf } from '../shared/insights.js';
import { findImports, resolveImport, findLinks, makeIndex, searchIndex, chooseSources, loadSources } from '../shared/sources.js';
import { analyzeRepo } from '../shared/github.js';

const cityOf = (files, steps = 1) => ({
  repo: 'x/y', totalCommits: steps, totalFiles: files.length,
  snapshots: Array.from({ length: steps }, () => ({ date: '2024-01-01', message: 'm', sha: 'a' })),
  files: files.map(([path, ...sizes]) => ({ path, events: sizes.map((s, i) => [i, s]) })),
});

test('counts files, folders, depth and extensions', () => {
  const s = statsOf(cityOf([['README.md', 10], ['src/a.js', 5], ['src/ui/b.js', 7], ['old.js', 3, -1]], 2));
  assert.deepEqual([s.files, s.folders, s.depth, s.bytes], [3, 2, 2, 22]);
  assert.deepEqual(s.extensions[0], { name: 'js', value: 2 });
  assert.deepEqual(s.foldersBySize[0], { name: 'src', value: 12 });
  assert.equal(s.changesPerStep[1].changes, 1);
  assert.equal(extOf('.gitignore'), '(none)');
});

test('lists one folder at a time', () => {
  const files = filesAt(cityOf([['src/a.js', 5], ['src/ui/b.js', 7], ['src/ui/c.js', 1], ['srcx/z.js', 1]]));
  const { dirs, files: here } = listFolder(files, 'src');
  assert.deepEqual(dirs, [{ name: 'ui', path: 'src/ui', files: 2, size: 8 }]);
  assert.deepEqual(here.map((f) => f.name), ['a.js']);
});

test('health tips point at real files', () => {
  const titles = (c) => healthTips(c).map((t) => `${t.level}:${t.title}`);
  const bad = titles(cityOf([['big.js', 90000], ['.env', 10]]));
  assert.ok(bad[0].startsWith('warn:'));
  for (const t of ['look:No README at the top level', 'look:No licence file', 'look:No test files found', 'look:Very large code files']) assert.ok(bad.includes(t), t);
  const good = titles(cityOf([['README.md', 9], ['LICENSE', 9], ['a.js', 9], ['test/a.js', 9], ['.env.example', 1]]));
  assert.ok(good.every((t) => t.startsWith('good:')), good.join());
});

test('finds imports in JavaScript, Python, Java and C', () => {
  assert.deepEqual(findImports('a.ts', "import x, {\n y } from './x.js';\nimport './s.css'\nconst z = require('../z');\nimport r from 'react';\nexport * from './e'"), ['./x.js', './e', './s.css', '../z']);
  const js = new Set(['src/x.ts', 'src/ui/index.js', 'z.js', 'index.js']);
  assert.equal(resolveImport('src/a.ts', './x.js', js), 'src/x.ts');
  assert.equal(resolveImport('src/a.ts', './ui', js), 'src/ui/index.js');
  assert.equal(resolveImport('src/a.ts', '../z', js), 'z.js');
  assert.equal(resolveImport('src/a.ts', '..', js), 'index.js');
  assert.equal(resolveImport('a.js', '../../nope', js), null);
  const py = new Set(['src/app/models.py', 'src/app/__init__.py', 'src/app/db/core.py']);
  const src = [{ path: 'src/app/views.py', text: 'from . import models\nfrom .db.core import (\n  Base,\n)\nimport os\nfrom app import thing' }];
  assert.deepEqual(findLinks(src, py).map((l) => l[1]), ['src/app/models.py', 'src/app/db/core.py', 'src/app/__init__.py']);
  assert.equal(resolveImport('m/A.java', 'com.x.B', new Set(['src/com/x/B.java'])), 'src/com/x/B.java');
  assert.equal(resolveImport('src/a.c', 'b.h', new Set(['src/b.h'])), 'src/b.h');
});

test('search finds the right passage and gives line numbers', () => {
  const filler = Array.from({ length: 60 }, (_, i) => `const value${i} = compute(${i}); // plain arithmetic helper`).join('\n');
  const index = makeIndex([
    { path: 'README.md', text: 'A small shop. It sells books online and ships them to readers around the world.' },
    { path: 'src/math.js', text: filler },
    { path: 'src/loginController.js', text: `${filler}\nfunction checkPassword(user, password) {\n return session.start(user);\n}` },
  ]);
  const [hit] = searchIndex(index, 'Where is authentication implemented?');
  assert.equal(hit.path, 'src/loginController.js');
  assert.ok(hit.from > 1 && hit.to >= 63);
  assert.equal(searchIndex(index, 'What is the purpose of this repository?')[0].path, 'README.md');
  assert.deepEqual(searchIndex(index, 'zebra quantum'), []);
});

test('reads useful files only and survives failed downloads', async () => {
  const city = cityOf([['README.md', 50], ['src/a.js', 50], ['huge.js', 9e6], ['pic.png', 50], ['x.min.js', 50], ['gone.js', 50]]);
  assert.deepEqual(chooseSources(city).slice(0, 1), ['README.md']);
  const got = await loadSources(city, { fetch: async (u) => (u.endsWith('gone.js') ? new Response('', { status: 404 }) : new Response('hello')) });
  assert.deepEqual(got.map((s) => s.path), ['README.md', 'src/a.js']);
});

test('full analysis keeps going when contributors are refused', async () => {
  const fetch = async (url) => {
    const p = new URL(url).pathname;
    if (p.endsWith('/contributors')) return new Response('{}', { status: 403 });
    if (p.endsWith('/languages')) return Response.json({ Go: 5 });
    if (p.endsWith('/commits')) return Response.json([{ sha: 'abcdefghij', commit: { message: 'first', committer: { date: '2024-01-01' }, tree: { sha: 't' } } }]);
    if (p.includes('/trees/')) return Response.json({ tree: [{ type: 'blob', path: 'a.go', sha: '1', size: 4 }] });
    return Response.json({ full_name: 'X/Y', stargazers_count: 3, default_branch: 'main' });
  };
  const a = await analyzeRepo('x/y', { fetch });
  assert.equal(a.repo, 'X/Y');
  assert.deepEqual(a.languages, [{ name: 'Go', bytes: 5 }]);
  assert.deepEqual(a.contributors, []);
  assert.equal(a.recent[0].sha, 'abcdefg');
});
