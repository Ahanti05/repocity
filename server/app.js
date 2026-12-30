import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cookieSession from 'cookie-session';
import { rateLimit } from 'express-rate-limit';
import { parseRepo } from '../shared/core.js';
import { analyzeRepo, lastCommitFor, readFile, CityError } from '../shared/github.js';
import { statsOf, healthTips } from '../shared/insights.js';
import { hashPassword, checkPassword } from './passwords.js';
import { makeAssistant } from './assistant.js';

const STATUS = { missing: 404, empty: 422, limit: 503, offline: 502, github: 502 };
const HOURS = 60 * 60 * 1000;
const MEMORY_REPOS = 40;

export function createApp({ config, store = null, fetch = globalThis.fetch, staticDir = null }) {
  const app = express();
  const loginOn = Boolean(store && config.sessionSecret);
  const githubOn = Boolean(loginOn && config.oauth.id && config.oauth.secret);
  const assistant = makeAssistant({ ai: config.ai, fetch });
  app.disable('x-powered-by');
  if (config.production) app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], fontSrc: ["'self'", 'data:'],
        imgSrc: ["'self'", 'data:', 'https://avatars.githubusercontent.com'],
        connectSrc: ["'self'", 'https://api.github.com', 'https://raw.githubusercontent.com'],
        upgradeInsecureRequests: config.production ? [] : null,
      },
    },
  }));
  app.use(compression());
  app.use(express.json({ limit: '10kb' }));
  if (loginOn) {
    app.use(cookieSession({ name: 'repocity', keys: [config.sessionSecret], maxAge: 14 * 24 * HOURS, httpOnly: true, sameSite: 'lax', secure: config.production }));
  }

  const limiter = (limit, error) => rateLimit({ windowMs: 15 * 60 * 1000, limit, standardHeaders: 'draft-8', legacyHeaders: false, message: { error } });
  const analyzeLimit = limiter(60, 'Too many repos in a short time. Please wait a few minutes.');
  const askLimit = limiter(30, 'Too many questions in a short time. Please wait a few minutes.');
  const readLimit = limiter(300, 'Too many requests. Please wait a few minutes.');

  // ---------- repositories ----------

  const memory = new Map();
  const running = new Map();
  async function analysisFor(repo) {
    const key = repo.toLowerCase();
    const hit = memory.get(key);
    if (hit && Date.now() - hit.at < 6 * HOURS) return hit.analysis;
    // Two people asking for the same repo at once share one job.
    if (!running.has(key)) {
      running.set(key, (async () => {
        let analysis = await store?.getAnalysis(key).catch(() => null);
        if (!analysis) {
          analysis = await analyzeRepo(repo, { fetch, token: config.githubToken || undefined });
          analysis.left = null;
          store?.putAnalysis(key, analysis).catch((err) => console.warn('Could not save the analysis:', err.message));
        }
        memory.set(key, { at: Date.now(), analysis });
        if (memory.size > MEMORY_REPOS) memory.delete(memory.keys().next().value);
        return analysis;
      })().finally(() => running.delete(key)));
    }
    return running.get(key);
  }

  const repoParam = (req, res, next) => {
    req.repo = parseRepo(`${req.params.owner}/${req.params.name}`);
    if (!req.repo) return res.status(400).json({ error: 'That is not a valid repo name.' });
    next();
  };
  const summary = (a) => ({ description: a.meta.description.slice(0, 200), stars: a.meta.stars, language: a.languages[0]?.name ?? null });

  app.get('/api/health', (req, res) => res.json({ ok: true, ai: assistant.enabled, login: loginOn, github: githubOn }));

  app.post('/api/repositories/analyze', analyzeLimit, async (req, res) => {
    const repo = parseRepo(req.body?.url);
    if (!repo) return res.status(400).json({ error: 'That does not look like a GitHub repo. Try something like github.com/pallets/flask' });
    const analysis = await analysisFor(repo);
    const user = await currentUser(req);
    if (user) store.record(user.id, analysis.repo, summary(analysis)).catch((err) => console.warn('Could not save history:', err.message));
    res.json(analysis);
  });

  const one = '/api/repositories/:owner/:name';
  const view = (path, pick) => app.get(one + path, readLimit, repoParam, async (req, res) => res.json(pick(await analysisFor(req.repo))));
  view('', (a) => ({ repo: a.repo, meta: a.meta, contributors: a.contributors, totalCommits: a.totalCommits, stats: statsOf(a) }));
  view('/tree', (a) => ({ repo: a.repo, truncated: a.truncated, snapshots: a.snapshots, files: a.files }));
  view('/languages', (a) => a.languages);
  view('/activity', (a) => ({ recent: a.recent, steps: statsOf(a).changesPerStep }));
  view('/tips', (a) => healthTips(a));

  app.get(`${one}/file`, readLimit, repoParam, async (req, res) => {
    const path = String(req.query.path ?? '');
    const analysis = await analysisFor(req.repo);
    if (!analysis.files.some((f) => f.path === path)) return res.status(404).json({ error: 'This file is not in the repo.' });
    const [text, commit] = await Promise.all([
      readFile(analysis.repo, path, { fetch }),
      lastCommitFor(analysis.repo, path, { fetch, token: config.githubToken || undefined }).catch(() => null),
    ]);
    res.json({ text, commit });
  });

  app.post('/api/ask', askLimit, async (req, res) => {
    const repo = parseRepo(req.body?.repo);
    const question = String(req.body?.question ?? '').trim();
    if (!repo || question.length < 3 || question.length > 300) return res.status(400).json({ error: 'Ask a question between 3 and 300 letters long.' });
    res.json(await assistant.ask(await analysisFor(repo), question));
  });

  // ---------- login ----------

  const fromHere = (req, res, next) => {
    // Other websites cannot add this header, so they cannot make changes in your name.
    if (req.method !== 'GET' && req.get('X-Requested-With') !== 'repocity') return res.status(403).json({ error: 'This request did not come from RepoCity.' });
    next();
  };
  const loginReady = (req, res, next) => (loginOn ? next() : res.status(503).json({ error: 'Login is not set up on this server.' }));
  // The cookie holds only an id and a version. A new password raises the version, which logs out other devices.
  const currentUser = async (req) => {
    const s = loginOn && req.session?.user;
    const user = s ? await store.getUser(s.id) : null;
    return user && user.version === s.version ? user : null;
  };
  const needLogin = [loginReady, async (req, res, next) => {
    req.user = await currentUser(req);
    if (!req.user) { req.session = null; return res.status(401).json({ error: 'Please log in first.' }); }
    next();
  }, fromHere];
  const publicUser = (u) => u && { name: u.name, avatar: u.avatar ?? null, email: u.email ?? null };
  const start = (req, user) => { req.session = { user: { id: user.id, version: user.version } }; };
  const loginLimit = limiter(20, 'Too many tries. Please wait a few minutes.');
  const text = (v) => (typeof v === 'string' ? v : '');
  const passwordProblem = (p) => (p.length < 8 ? 'Use a password with at least 8 characters.' : p.length > 200 ? 'That password is too long.' : null);

  app.post('/api/auth/signup', loginReady, fromHere, loginLimit, async (req, res) => {
    const name = text(req.body?.name).trim();
    const email = text(req.body?.email).trim().toLowerCase();
    const password = text(req.body?.password);
    const problem = (!name || name.length > 60) ? 'Enter your name, up to 60 letters.'
      : (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) ? 'Enter a valid email address.' : passwordProblem(password);
    if (problem) return res.status(400).json({ error: problem });
    const user = { id: `e:${crypto.randomUUID()}`, name, email, hash: await hashPassword(password) };
    if (!(await store.addUser(user))) return res.status(409).json({ error: 'This email already has an account. Try logging in.' });
    start(req, { ...user, version: 1 });
    res.status(201).json({ user: publicUser(user) });
  });

  app.post('/api/auth/login', loginReady, fromHere, loginLimit, async (req, res) => {
    const user = await store.findEmail(text(req.body?.email).trim().toLowerCase());
    if (!(await checkPassword(text(req.body?.password).slice(0, 200), user?.hash))) return res.status(401).json({ error: 'The email or password is wrong.' });
    start(req, user);
    res.json({ user: publicUser(user) });
  });

  app.post('/api/auth/password', needLogin, loginLimit, async (req, res) => {
    if (!req.user.hash) return res.status(400).json({ error: 'You log in with GitHub, so there is no password here.' });
    if (!(await checkPassword(text(req.body?.current).slice(0, 200), req.user.hash))) return res.status(403).json({ error: 'Your current password is wrong.' });
    const problem = passwordProblem(text(req.body?.next));
    if (problem) return res.status(400).json({ error: problem });
    await store.setPassword(req.user.id, await hashPassword(req.body.next));
    start(req, { id: req.user.id, version: req.user.version + 1 });
    res.json({ ok: true });
  });

  const siteUrl = (req) => `${req.protocol}://${req.get('host')}`;

  app.get('/api/auth/github', loginReady, (req, res) => {
    if (!githubOn) return res.status(503).json({ error: 'GitHub login is not set up on this server.' });
    req.session.state = crypto.randomBytes(16).toString('hex');
    // No scope is requested, so RepoCity can only see the public profile.
    res.redirect(`https://github.com/login/oauth/authorize?${new URLSearchParams({ client_id: config.oauth.id, state: req.session.state, redirect_uri: `${siteUrl(req)}/api/auth/github/callback` })}`);
  });

  app.get('/api/auth/github/callback', readLimit, async (req, res) => {
    if (!githubOn) return res.redirect('/');
    const expected = req.session.state;
    req.session.state = undefined;
    if (!expected || req.query.state !== expected || typeof req.query.code !== 'string') return res.redirect('/#/login?github=failed');
    try {
      const signal = AbortSignal.timeout(15000);
      const got = await (await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST', signal, headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: config.oauth.id, client_secret: config.oauth.secret, code: req.query.code }),
      })).json();
      if (!got.access_token) throw new Error(got.error ?? 'no token');
      const profile = await fetch('https://api.github.com/user', { signal, headers: { Authorization: `Bearer ${got.access_token}`, 'User-Agent': 'repocity' } });
      if (!profile.ok) throw new Error(`profile ${profile.status}`);
      const p = await profile.json();
      start(req, await store.upsertGithubUser({ id: `g:${p.id}`, name: p.login, avatar: p.avatar_url })); // The GitHub token is used once and never stored.
      res.redirect('/#/saved');
    } catch (err) {
      console.warn('GitHub login failed:', err.message);
      res.redirect('/#/login?github=failed');
    }
  });

  app.get('/api/me', async (req, res) => res.json({ user: publicUser(await currentUser(req)) }));
  app.post('/api/auth/logout', loginReady, fromHere, (req, res) => { req.session = null; res.json({ ok: true }); });
  app.delete('/api/me', needLogin, async (req, res) => { await store.deleteUser(req.user.id); req.session = null; res.json({ ok: true }); });

  app.get('/api/users/saved', needLogin, async (req, res) => res.json(await store.saved(req.user.id)));
  app.get('/api/users/history', needLogin, async (req, res) => res.json(await store.history(req.user.id)));
  // The example repos open without the analyze call, so the page reports them here.
  app.post('/api/users/history', needLogin, readLimit, async (req, res) => {
    const repo = parseRepo(req.body?.repo);
    if (!repo) return res.status(400).json({ error: 'That is not a valid repo name.' });
    await store.record(req.user.id, repo, {
      description: text(req.body.description).slice(0, 200), stars: Number(req.body.stars) || 0, language: text(req.body.language).slice(0, 40) || null,
    });
    res.json({ ok: true });
  });
  app.post('/api/repositories/save', needLogin, readLimit, async (req, res) => {
    const repo = parseRepo(req.body?.repo);
    if (!repo) return res.status(400).json({ error: 'That is not a valid repo name.' });
    const analysis = await analysisFor(repo);
    await store.save(req.user.id, analysis.repo, summary(analysis));
    res.json({ ok: true });
  });
  app.delete(`/api/repositories/save/:owner/:name`, needLogin, repoParam, async (req, res) => { await store.unsave(req.user.id, req.repo); res.json({ ok: true }); });

  app.use('/api', (req, res) => res.status(404).json({ error: 'There is nothing at this address.' }));
  if (staticDir) app.use(express.static(staticDir, { setHeaders: (res, path) => { if (/[\\/]assets[\\/]/.test(path)) res.set('Cache-Control', 'public, max-age=31536000, immutable'); } }));

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof CityError) return res.status(STATUS[err.code] ?? 502).json({ error: err.message, code: err.code });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'The request could not be read.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
  });
  return app;
}
