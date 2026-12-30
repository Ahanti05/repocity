import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  parseRepo, pickEvenly, kindOf, buildTimeline, fileAt, heightFor, squarify, layoutCity, pickBox, maxChanges, tourPath, slideMove, nearestBox,
} from '../shared/core.js';
import { fetchCity, lastPage, readCache, writeCache } from '../shared/github.js';

test('reads many shapes of repo link and refuses bad ones', () => {
  for (const ok of ['a/b', 'https://github.com/a/b', 'github.com/a/b/', 'https://github.com/a/b.git', 'git@github.com:a/b.git', ' https://www.github.com/a/b/tree/main/src?x=1 ']) {
    assert.equal(parseRepo(ok), 'a/b', ok);
  }
  assert.equal(parseRepo('vercel/next.js'), 'vercel/next.js');
  for (const bad of ['', null, 'hello', 'https://gitlab.com/a/b', 'https://github.com/a', 'a/..', 'a/b c', '<script>/x']) {
    assert.equal(parseRepo(bad), null, String(bad));
  }
});

test('picks evenly spaced moments with both ends', () => {
  assert.deepEqual(pickEvenly(3, 10), [0, 1, 2]);
  assert.deepEqual(pickEvenly(101, 5), [0, 25, 50, 75, 100]);
  assert.deepEqual(pickEvenly(0, 5), []);
});

test('sorts files into kinds', () => {
  assert.equal(kindOf('src/App.jsx'), 'code');
  assert.equal(kindOf('tests/app.py'), 'test');
  assert.equal(kindOf('a/b.test.js'), 'test');
  assert.equal(kindOf('README.md'), 'docs');
  assert.equal(kindOf('Makefile'), 'other');
  assert.equal(kindOf('contest/app.js'), 'code');
});

const f = (path, sha, size = 100) => ({ path, sha, size });
const snaps = [
  { files: [f('a.js', '1', 10), f('b.js', '1')] },
  { files: [f('a.js', '2', 20), f('node_modules/x.js', '9')] },
  { files: [f('a.js', '2', 20), f('b.js', '1'), f('src/c.js', '1')] },
];

test('timeline records adds, edits, removals and returns', () => {
  const city = buildTimeline('x/y', snaps, 3);
  assert.deepEqual(city.files.map((x) => x.path), ['a.js', 'b.js', 'src/c.js']);
  const [a, b] = city.files;
  assert.deepEqual(a.events, [[0, 10], [1, 20]]);
  assert.deepEqual(b.events, [[0, 100], [1, -1], [2, 100]]);
  assert.deepEqual(fileAt(a, 0), { size: 10, changes: 0, exists: true, touched: true });
  assert.deepEqual(fileAt(a, 2), { size: 20, changes: 1, exists: true, touched: false });
  assert.equal(fileAt(b, 1).exists, false);
  assert.equal(fileAt(b, 2).changes, 0);
  assert.equal(maxChanges(city), 1);
});

test('very large repos keep files that still exist', () => {
  const city = buildTimeline('x/y', [{ files: [f('old.js', '1', 9999)] }, { files: [f('new.js', '1', 1)] }], 2, 1);
  assert.deepEqual(city.files.map((x) => x.path), ['new.js']);
  assert.equal(city.totalFiles, 2);
});

test('bigger files are taller, removed files are flat', () => {
  assert.equal(heightFor(-1), 0);
  let last = 0;
  for (const s of [0, 200, 2000, 20000, 200000]) { assert.ok(heightFor(s) > last); last = heightFor(s); }
  assert.ok(heightFor(1e12) <= 46);
});

test('treemap fills the rectangle by weight', () => {
  const parts = squarify([5, 3, 1, 1].map((weight) => ({ weight })), { x: 0, z: 0, w: 10, d: 5 });
  for (const p of parts) assert.ok(Math.abs(p.w * p.d - p.item.weight * 5) < 1e-6);
});

test('no two buildings overlap, and each stays in its district', () => {
  const files = Array.from({ length: 300 }, (_, i) => ({ path: `${['src/a', 'src/b/c', 'docs', 'test'][i % 4]}/f${i}.js` }));
  files.push({ path: 'README.md' });
  const { plots, districts } = layoutCity(files);
  assert.equal(plots.filter(Boolean).length, 301);
  assert.equal(districts.find((d) => d.path === 'src').files, 150);
  for (let i = 0; i < plots.length; i++) {
    const p = plots[i];
    assert.ok(p.w > 0 && p.d > 0);
    for (let j = i + 1; j < plots.length; j++) {
      const q = plots[j];
      assert.ok(Math.abs(p.x - q.x) >= (p.w + q.w) / 2 - 1e-6 || Math.abs(p.z - q.z) >= (p.d + q.d) / 2 - 1e-6, `${i} and ${j}`);
    }
    const home = districts.find((d) => d.path === files[i].path.split('/').slice(0, -1).join('/'));
    if (home) assert.ok(p.x - p.w / 2 >= home.x && p.x + p.w / 2 <= home.x + home.w && p.z - p.d / 2 >= home.z && p.z + p.d / 2 <= home.z + home.d);
  }
});

test('pointer picks the nearest building', () => {
  const box = (z, h = 5) => ({ x: 0, y: 0, z, w: 2, d: 2, h });
  assert.equal(pickBox([0, 1, 20], [0, 0, -1], [box(0), box(10), box(15, 0)]), 1);
  assert.equal(pickBox([0, 9, 20], [0, 0, -1], [box(0)]), -1);
});

test('the flying tour never enters a building', () => {
  const boxes = Array.from({ length: 400 }, (_, i) => ({ x: (i % 20) * 10 - 95, z: Math.floor(i / 20) * 10 - 95, y: 0, w: 7, d: 7, h: (i * 37) % 46 }));
  for (const p of tourPath(boxes)) {
    assert.ok(p.y >= 7);
    for (const b of boxes) assert.ok(Math.abs(b.x - p.x) > b.w / 2 || Math.abs(b.z - p.z) > b.d / 2 || p.y > b.h + 5);
  }
});

test('the drone slides along walls and never enters a building', () => {
  const boxes = [{ x: 0, y: 0, z: 0, w: 10, d: 10, h: 20 }];
  assert.deepEqual(slideMove({ x: 0, y: 5, z: 7 }, { x: 1, y: 5, z: 4 }, boxes), { x: 1, y: 5, z: 7 });
  assert.equal(slideMove({ x: 0, y: 30, z: 0 }, { x: 0, y: 10, z: 0 }, boxes).y, 30);
  assert.equal(slideMove({ x: 50, y: 3, z: 0 }, { x: 50, y: -9, z: 0 }, boxes).y, 1.2);
  let p = { x: 30, y: 6, z: 30 };
  for (let i = 0; i < 400; i++) {
    p = slideMove(p, { x: p.x + Math.sin(i) * 3 - p.x * 0.05, y: 6, z: p.z + Math.cos(i * 1.3) * 3 - p.z * 0.05 }, boxes);
    assert.ok(Math.abs(p.x) >= 5 || Math.abs(p.z) >= 5);
  }
  assert.equal(nearestBox({ x: 8, y: 5, z: 0 }, boxes), 0);
  assert.equal(nearestBox({ x: 40, y: 5, z: 0 }, boxes), -1);
});

// A small pretend GitHub, so the tests never use the real request limit.
function fakeGitHub(total) {
  const calls = [];
  const commit = (age) => ({ sha: `c${total - age}`.padEnd(9, '0'), commit: { message: `m${total - age}\n\nmore`, committer: { date: '2024-01-01T00:00:00Z' }, tree: { sha: `t${total - age}` } } });
  const fetch = async (url) => {
    calls.push(url);
    const u = new URL(url);
    if (u.pathname.includes('/git/trees/')) return Response.json({ tree: [{ type: 'blob', path: 'a.js', sha: u.pathname.split('/').pop(), size: 5 }, { type: 'tree', path: 'src' }] }, { headers: { 'x-ratelimit-remaining': '40' } });
    const per = Number(u.searchParams.get('per_page'));
    const page = Number(u.searchParams.get('page') ?? 1);
    const data = [];
    for (let a = (page - 1) * per; a < Math.min(total, page * per); a++) data.push(commit(a));
    const pages = Math.ceil(total / per);
    return Response.json(data, { headers: pages > 1 ? { link: `<${API}?per_page=${per}&page=2>; rel="next", <${API}?per_page=${per}&page=${pages}>; rel="last"` } : {} });
  };
  return { fetch, calls };
}
const API = 'https://api.github.com/x';

test('small and large repos stay inside the request budget, oldest first', async () => {
  for (const [total, moments, budget] of [[5, 5, 6], [100, 13, 14], [6000, 10, 22]]) {
    const gh = fakeGitHub(total);
    const city = await fetchCity('x/y', gh);
    assert.equal(city.snapshots.length, moments);
    assert.equal(city.snapshots[0].message, 'm1');
    assert.equal(city.snapshots.at(-1).message, `m${total}`);
    assert.equal(city.totalCommits, total);
    assert.ok(gh.calls.length <= budget, `${total}: ${gh.calls.length}`);
  }
  assert.equal(lastPage(null), 1);
});

test('errors are explained in plain words', async () => {
  const reply = (status, headers = {}) => ({ fetch: async () => new Response('{}', { status, headers }), now: () => 0 });
  await assert.rejects(fetchCity('x/y', reply(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '600' })), (e) => e.code === 'limit' && /10 minutes/.test(e.message));
  await assert.rejects(fetchCity('x/y', reply(404)), { code: 'missing' });
  await assert.rejects(fetchCity('x/y', reply(409)), { code: 'empty' });
  await assert.rejects(fetchCity('x/y', { fetch: async () => { throw new TypeError(); } }), { code: 'offline' });
});

test('saved cities expire after a day and only a few are kept', () => {
  const map = new Map();
  const store = { get length() { return map.size; }, key: (i) => [...map.keys()][i], getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
  for (let i = 0; i < 7; i++) writeCache(store, { repo: `X/r${i}` }, 1000 + i);
  assert.equal(map.size, 4);
  assert.equal(readCache(store, 'x/R6', 2000).repo, 'X/r6');
  assert.equal(readCache(store, 'x/r0', 2000), null);
  assert.equal(readCache(store, 'x/r6', 1e9), null);
  assert.equal(writeCache({ get length() { throw new Error('blocked'); } }, { repo: 'a/b' }), false);
});

test('bundled example cities are complete', () => {
  const dir = new URL('../client/public/data/', import.meta.url);
  const names = readdirSync(dir);
  assert.ok(names.length === 2);
  for (const n of names) {
    const city = JSON.parse(readFileSync(new URL(n, dir)));
    assert.equal(city.snapshots.length, 40);
    assert.ok(city.meta.stars > 0 && city.languages.length && city.contributors.length && city.recent.length);
    assert.ok(city.files.length > 100);
    assert.ok(layoutCity(city.files).plots.every((p) => p.w > 0 && p.d > 0));
  }
});
