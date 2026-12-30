// Adds the links between files to an example city, so the example needs no downloads.
// Use: node tools/add-links.mjs <path-to-clone> <example.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chooseSources, findLinks } from '../shared/sources.js';
import { filesAt } from '../shared/insights.js';

const [clone, file] = process.argv.slice(2);
const city = JSON.parse(readFileSync(file, 'utf8'));
const sha = city.snapshots.at(-1).sha;
const sources = chooseSources(city).map((path) => ({ path, text: execFileSync('git', ['-C', clone, 'show', `${sha}:${path}`], { encoding: 'utf8' }) }));
city.links = { read: sources.length, links: findLinks(sources, filesAt(city).map((f) => f.path)) };
writeFileSync(file, JSON.stringify(city));
console.log(`${city.repo}: ${city.links.links.length} links from ${sources.length} files`);
