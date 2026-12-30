// Every setting is optional. A feature without its settings is switched off, and the rest still works.
export function readConfig(source = process.env) {
  // Pasted values often end with a space or a new line.
  const env = Object.fromEntries(Object.entries(source).map(([k, v]) => [k, v?.trim()]));
  const production = env.NODE_ENV === 'production';
  return {
    production,
    port: Number(env.PORT) || 3001,
    githubToken: env.GITHUB_TOKEN || '',
    mongoUri: env.MONGODB_URI || '',
    sessionSecret: env.SESSION_SECRET || '',
    oauth: { id: env.GITHUB_CLIENT_ID || '', secret: env.GITHUB_CLIENT_SECRET || '' },
    ai: { url: (env.AI_BASE_URL || '').replace(/\/$/, ''), key: env.AI_API_KEY || '', model: env.AI_MODEL || '' },
  };
}
