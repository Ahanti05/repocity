import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { readConfig } from './config.js';
import { mongoStore } from './store.js';

const config = readConfig();
let store = null;
if (config.mongoUri) {
  try { store = await mongoStore(config.mongoUri, 'repocity'); } catch (err) { console.warn('MongoDB is not reachable, so accounts are off:', err.message); }
}
const dist = fileURLToPath(new URL('../client/dist', import.meta.url));
const server = createApp({ config, store, staticDir: existsSync(dist) ? dist : null }).listen(config.port, () => {
  const on = (x) => (x ? 'on' : 'off');
  console.log(`RepoCity is running on port ${config.port}. GitHub token ${on(config.githubToken)}, database ${on(store)}, login ${on(store && config.sessionSecret)}, GitHub login ${on(store && config.sessionSecret && config.oauth.id && config.oauth.secret)}, AI ${on(config.ai.key)}.`);
});
process.on('SIGTERM', () => server.close(() => { store?.close(); process.exit(0); }));
