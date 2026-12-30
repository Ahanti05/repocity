// Where users, saved repos and history live. MongoDB in real use, plain memory in tests.
import { MongoClient } from 'mongodb';

const HISTORY = 30;
const DAY = 24 * 60 * 60;

export async function mongoStore(uri, dbName) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const db = client.db(dbName);
  const users = db.collection('users');
  const saved = db.collection('savedRepositories');
  const history = db.collection('analysisHistory');
  const repos = db.collection('repositories');
  await Promise.all([
    users.createIndex({ id: 1 }, { unique: true }),
    users.createIndex({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } }),
    saved.createIndex({ userId: 1, repo: 1 }, { unique: true }),
    history.createIndex({ userId: 1, repo: 1 }, { unique: true }),
    repos.createIndex({ key: 1 }, { unique: true }),
    repos.createIndex({ at: 1 }, { expireAfterSeconds: DAY }), // MongoDB deletes old analyses by itself.
  ]);
  const list = (c, userId, limit) => c.find({ userId }, { projection: { _id: 0, userId: 0 } }).sort({ at: -1 }).limit(limit).toArray();
  return {
    getUser: (id) => users.findOne({ id }, { projection: { _id: 0 } }),
    findEmail: (email) => users.findOne({ email }, { projection: { _id: 0 } }),
    /** Returns false when the email already has an account. */
    async addUser(user) {
      try { await users.insertOne({ ...user, version: 1, joined: new Date() }); return true; } catch (err) { if (err.code === 11000) return false; throw err; }
    },
    async upsertGithubUser({ id, name, avatar }) {
      await users.updateOne({ id }, { $set: { name, avatar }, $setOnInsert: { version: 1, joined: new Date() } }, { upsert: true });
      return users.findOne({ id }, { projection: { _id: 0 } });
    },
    async setPassword(id, hash) { await users.updateOne({ id }, { $set: { hash }, $inc: { version: 1 } }); },
    saved: (userId) => list(saved, userId, 100),
    save: (userId, repo, info) => saved.updateOne({ userId, repo }, { $set: { ...info, at: new Date() } }, { upsert: true }),
    unsave: (userId, repo) => saved.deleteOne({ userId, repo }),
    history: (userId) => list(history, userId, HISTORY),
    record: (userId, repo, info) => history.updateOne({ userId, repo }, { $set: { ...info, at: new Date() } }, { upsert: true }),
    async deleteUser(id) {
      await Promise.all([users.deleteOne({ id }), saved.deleteMany({ userId: id }), history.deleteMany({ userId: id })]);
    },
    getAnalysis: async (key) => (await repos.findOne({ key }))?.analysis ?? null,
    putAnalysis: (key, analysis) => repos.updateOne({ key }, { $set: { analysis, at: new Date() } }, { upsert: true }),
    close: () => client.close(),
  };
}

export function memoryStore() {
  const lists = { saved: new Map(), history: new Map() };
  const users = new Map();
  const analyses = new Map();
  let tick = 0;
  const put = (name, userId, repo, info) => {
    const mine = lists[name].get(userId) ?? new Map();
    mine.set(repo, { repo, ...info, at: new Date(Date.now() + tick++) });
    lists[name].set(userId, mine);
  };
  const list = (name, userId) => [...(lists[name].get(userId)?.values() ?? [])].sort((a, b) => b.at - a.at);
  return {
    getUser: async (id) => users.get(id) ?? null,
    findEmail: async (email) => [...users.values()].find((u) => u.email === email) ?? null,
    async addUser(u) {
      if ([...users.values()].some((x) => x.email === u.email)) return false;
      users.set(u.id, { ...u, version: 1 });
      return true;
    },
    async upsertGithubUser(u) { users.set(u.id, { version: 1, ...users.get(u.id), ...u }); return users.get(u.id); },
    async setPassword(id, hash) { const u = users.get(id); users.set(id, { ...u, hash, version: u.version + 1 }); },
    saved: async (id) => list('saved', id),
    save: async (id, repo, info) => put('saved', id, repo, info),
    unsave: async (id, repo) => { lists.saved.get(id)?.delete(repo); },
    history: async (id) => list('history', id).slice(0, HISTORY),
    record: async (id, repo, info) => put('history', id, repo, info),
    async deleteUser(id) { users.delete(id); lists.saved.delete(id); lists.history.delete(id); },
    getAnalysis: async (key) => analyses.get(key) ?? null,
    putAnalysis: async (key, a) => { analyses.set(key, a); },
    close: async () => {},
  };
}
