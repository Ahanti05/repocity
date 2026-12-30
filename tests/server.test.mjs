import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { readConfig } from '../server/config.js';
import { memoryStore } from '../server/store.js';

const on = { SESSION_SECRET: 'test-only', GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'sec', GITHUB_TOKEN: 'tok', AI_BASE_URL: 'https://ai.test/v1', AI_API_KEY: 'k', AI_MODEL: 'm' };

// A pretend internet: GitHub, raw files and an AI service.
function world() {
  const calls = [];
  const w = { calls, aiStatus: 200 };
  w.fetch = async (url, init = {}) => {
    calls.push({ url, init });
    const u = new URL(url);
    if (u.host === 'ai.test') return w.aiStatus === 200 ? Response.json({ choices: [{ message: { content: 'Login is in auth.js [1]. Also [9].' } }] }) : new Response('', { status: w.aiStatus });
    if (u.host === 'raw.githubusercontent.com') return new Response(u.pathname.endsWith('auth.js') ? 'export function login(user) { return session.start(user) }' : 'A demo app for the tests, nothing more to say.');
    if (u.pathname === '/login/oauth/access_token') return Response.json(JSON.parse(init.body).code === 'good' ? { access_token: 'secret-token' } : { error: 'bad_code' });
    if (u.pathname === '/user') return Response.json({ id: 7, login: 'sam', avatar_url: 'https://avatars.githubusercontent.com/u/7' });
    if (u.pathname.startsWith('/repos/no/pe')) return new Response('{}', { status: 404 });
    if (u.pathname.endsWith('/languages')) return Response.json({ JavaScript: 9 });
    if (u.pathname.endsWith('/contributors')) return Response.json([{ login: 'sam', contributions: 2 }]);
    if (u.pathname.endsWith('/commits')) return Response.json([{ sha: 'abcdefghij', commit: { message: 'first', committer: { date: '2024-01-01' }, tree: { sha: 't' } } }]);
    if (u.pathname.includes('/trees/')) return Response.json({ tree: [{ type: 'blob', path: 'README.md', sha: '1', size: 40 }, { type: 'blob', path: 'src/auth.js', sha: '2', size: 60 }] });
    return Response.json({ full_name: 'a/b', description: 'Demo', stargazers_count: 3, default_branch: 'main' });
  };
  return w;
}

async function run(options, fn) {
  const w = world();
  const app = createApp({ config: readConfig(options.env ?? {}), store: options.store ?? null, fetch: w.fetch });
  const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (path, { method = 'GET', body, headers = {} } = {}) => {
    const res = await fetch(base + path, { method, redirect: 'manual', headers: { cookie, ...(body && { 'Content-Type': 'application/json' }), ...headers }, body: body && JSON.stringify(body) });
    const jar = new Map(cookie.split('; ').filter(Boolean).map((c) => c.split(/=(.*)/s)));
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split(/=(.*)/s); jar.set(k, v); }
    cookie = [...jar].map((p) => p.join('=')).join('; ');
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: /json/.test(res.headers.get('content-type')) ? JSON.parse(text) : text };
  };
  try { await fn(call, w); } finally { server.close(); server.closeAllConnections(); }
}
const mine = { 'X-Requested-With': 'repocity' };

test('analyses a repo once and then uses the saved copy', () => run({ env: { GITHUB_TOKEN: 'tok' } }, async (call, w) => {
  const ask = () => call('/api/repositories/analyze', { method: 'POST', body: { url: 'https://github.com/a/b' } });
  const [first, second] = await Promise.all([ask(), ask()]);
  assert.equal(first.status, 200);
  assert.equal(second.body.repo, 'a/b');
  const used = w.calls.length;
  assert.equal(used, 5);
  assert.equal(w.calls[0].init.headers.Authorization, 'Bearer tok');
  assert.ok(!JSON.stringify(first.body).includes('tok"'));
  assert.equal((await call('/api/repositories/a/b')).body.stats.files, 2);
  assert.equal((await call('/api/repositories/a/b/tree')).body.files.length, 2);
  assert.deepEqual((await call('/api/repositories/a/b/languages')).body, [{ name: 'JavaScript', bytes: 9 }]);
  assert.equal((await call('/api/repositories/a/b/activity')).body.recent.length, 1);
  assert.equal(w.calls.length, used);
}));

test('refuses bad input with a clear message', () => run({}, async (call) => {
  const bad = await call('/api/repositories/analyze', { method: 'POST', body: { url: 'https://evil.test/a/b' } });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /GitHub repo/);
  assert.equal((await call('/api/repositories/analyze', { method: 'POST', body: { url: 'no/pe' } })).status, 404);
  assert.equal((await call('/api/repositories/a/b/file?path=../../etc/passwd')).status, 404);
  assert.equal((await call('/api/ask', { method: 'POST', body: { repo: 'a/b', question: 'x' } })).status, 400);
  assert.equal((await call('/api/nothing')).status, 404);
  assert.equal((await call('/api/health')).body.login, false);
  assert.equal((await call('/api/users/saved')).status, 503);
}));

test('shows a file with its last commit', () => run({}, async (call) => {
  const { body } = await call('/api/repositories/a/b/file?path=src/auth.js');
  assert.match(body.text, /login/);
  assert.equal(body.commit.sha, 'abcdefg');
}));

test('answers with sources, drops made-up citations, and copes when the AI fails', () => run({ env: on }, async (call, w) => {
  const ask = () => call('/api/ask', { method: 'POST', body: { repo: 'a/b', question: 'Where is the login code?' } });
  const { body } = await ask();
  assert.equal(body.passages[0].path, 'src/auth.js');
  assert.equal(body.answer, 'Login is in auth.js [1]. Also .');
  w.aiStatus = 500;
  const later = (await ask()).body;
  assert.equal(later.answer, null);
  assert.ok(later.passages.length && later.note);
}));

const post = (body) => ({ method: 'POST', body, headers: mine });
const sam = { name: 'Sam', email: ' Sam@Example.com ', password: 'long enough' };

test('sign up, log out, log in, save and see history', () => run({ env: { SESSION_SECRET: 'test-only' }, store: memoryStore() }, async (call) => {
  assert.deepEqual((await call('/api/health')).body, { ok: true, ai: false, login: true, github: false });
  assert.equal((await call('/api/users/saved')).status, 401);
  assert.equal((await call('/api/auth/signup', { method: 'POST', body: sam })).status, 403);
  assert.equal((await call('/api/auth/signup', post({ ...sam, password: 'short' }))).status, 400);
  assert.equal((await call('/api/auth/signup', post({ ...sam, email: 'nope' }))).status, 400);
  const made = await call('/api/auth/signup', post(sam));
  assert.equal(made.status, 201);
  assert.deepEqual(made.body.user, { name: 'Sam', avatar: null, email: 'sam@example.com' });
  assert.match(made.headers.getSetCookie().join(), /httponly/i);
  await call('/api/repositories/analyze', { method: 'POST', body: { url: 'a/b' } });
  assert.equal((await call('/api/users/history')).body[0].repo, 'a/b');
  await call('/api/users/history', post({ repo: 'c/d', stars: 'x', description: { bad: 1 } }));
  assert.deepEqual((await call('/api/users/history')).body.map((r) => [r.repo, r.stars, r.description]), [['c/d', 0, ''], ['a/b', 3, 'Demo']]);
  assert.equal((await call('/api/repositories/save', { method: 'POST', body: { repo: 'a/b' } })).status, 403);
  assert.equal((await call('/api/repositories/save', post({ repo: 'a/b' }))).status, 200);
  assert.equal((await call('/api/auth/logout', post({}))).status, 200);
  assert.equal((await call('/api/me')).body.user, null);
  assert.equal((await call('/api/users/saved')).status, 401);
  assert.equal((await call('/api/auth/signup', post(sam))).status, 409);
  assert.equal((await call('/api/auth/login', post({ email: sam.email, password: 'wrong one' }))).status, 401);
  assert.equal((await call('/api/auth/login', post({ email: { $gt: '' }, password: { $gt: '' } }))).status, 401);
  assert.equal((await call('/api/auth/login', post(sam))).status, 200);
  assert.equal((await call('/api/users/saved')).body.length, 1);
  await call('/api/repositories/save/a/b', { method: 'DELETE', headers: mine });
  assert.equal((await call('/api/users/saved')).body.length, 0);
}));

test('a new password logs out other devices, and deleting removes the account', async () => {
  const store = memoryStore();
  const options = { env: { SESSION_SECRET: 'test-only' }, store };
  await run(options, async (call) => {
    await call('/api/auth/signup', post(sam));
    await run(options, async (other) => {
      await other('/api/auth/login', post(sam));
      assert.equal((await call('/api/auth/password', post({ current: 'bad', next: 'brand new one' }))).status, 403);
      assert.equal((await call('/api/auth/password', post({ current: sam.password, next: 'brand new one' }))).status, 200);
      assert.equal((await call('/api/me')).body.user.name, 'Sam');
      assert.equal((await other('/api/me')).body.user, null);
      assert.equal((await other('/api/auth/login', post(sam))).status, 401);
    });
    assert.ok(!JSON.stringify(await store.findEmail('sam@example.com')).includes('brand new one'));
    assert.equal((await call('/api/me', { method: 'DELETE', headers: mine })).status, 200);
    assert.equal(await store.findEmail('sam@example.com'), null);
  });
});

test('password guessing is slowed down', () => run({ env: { SESSION_SECRET: 'test-only' }, store: memoryStore() }, async (call) => {
  let status;
  for (let i = 0; i < 21; i++) status = (await call('/api/auth/login', post({ email: 'a@b.co', password: 'x' }))).status;
  assert.equal(status, 429);
}));

test('GitHub login checks state and code', () => run({ env: on, store: memoryStore() }, async (call) => {
  const begin = async () => new URL((await call('/api/auth/github')).headers.get('location')).searchParams.get('state');
  await begin();
  assert.match((await call('/api/auth/github/callback?code=good&state=wrong')).headers.get('location'), /failed/);
  assert.match((await call(`/api/auth/github/callback?code=bad&state=${await begin()}`)).headers.get('location'), /failed/);
  assert.equal((await call('/api/me')).body.user, null);
  assert.equal((await call(`/api/auth/github/callback?code=good&state=${await begin()}`)).headers.get('location'), '/#/saved');
  assert.equal((await call('/api/me')).body.user.name, 'sam');
}));

test('settings ignore spaces around pasted values', () => {
  assert.equal(readConfig({ MONGODB_URI: ' mongodb://x/y\n' }).mongoUri, 'mongodb://x/y');
  assert.equal(readConfig({}).mongoUri, '');
});
