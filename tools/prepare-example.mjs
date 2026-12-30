// Makes a ready-to-load example city from a local clone.
// Use: node tools/prepare-example.mjs <path-to-clone> <owner/name> <output.json>
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { buildTimeline, pickEvenly } from '../shared/core.js';
import { get, describe } from '../shared/github.js';

const [clone, repo, out] = process.argv.slice(2);
if (!out) throw new Error('Use: node tools/prepare-example.mjs <path-to-clone> <owner/name> <output.json>');
const git = (...args) => execFileSync('git', ['-C', clone, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });

const commits = git('log', '--first-parent', '--reverse', '--format=%h%x09%cI%x09%s').trim().split('\n').map((l) => l.split('\t'));
const total = Number(git('rev-list', '--count', 'HEAD'));
const snapshots = pickEvenly(commits.length, 40).map((i) => {
  const [sha, date, message] = commits[i];
  const files = git('ls-tree', '-r', '-l', '-z', sha).split('\0').filter(Boolean).map((line) => {
    const [meta, path] = line.split('\t');
    const [, type, blob, size] = meta.split(/\s+/);
    return { type, path, sha: blob.slice(0, 12), size: Number(size) };
  }).filter((f) => f.type === 'blob');
  return { sha, date, message: message.slice(0, 90), files };
});
const city = buildTimeline(repo, snapshots, total);
const [info, languages, people] = await Promise.all(['', '/languages', '/contributors?per_page=10'].map((p) => get(`/repos/${repo}${p}`)));
const recent = commits.slice(-100).reverse().map(([sha, date, message]) => ({ sha, date, message: message.slice(0, 90) }));
writeFileSync(out, JSON.stringify({ ...city, truncated: false, left: null, recent, ...describe(info.data, languages.data, people.data), analyzedAt: new Date().toISOString() }));
console.log(`${repo}: ${city.files.length} files, ${snapshots.length} moments, ${total} commits`);
