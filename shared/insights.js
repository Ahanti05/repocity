// Numbers and suggestions worked out from an analysed repo.
import { fileAt, kindOf, formatSize } from './core.js';

export const extOf = (path) => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '(none)';
};

/** Files that exist at one moment, with their size and number of changes. */
export function filesAt(city, index = city.snapshots.length - 1) {
  return city.files.map((f, i) => ({ path: f.path, index: i, ...fileAt(f, index) })).filter((f) => f.exists);
}

function tally(items, keyOf, valueOf = () => 1) {
  const map = new Map();
  for (const item of items) map.set(keyOf(item), (map.get(keyOf(item)) ?? 0) + valueOf(item));
  return [...map].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value || (a.name < b.name ? -1 : 1));
}

export function statsOf(city) {
  const files = filesAt(city);
  const folders = new Set();
  let depth = 0;
  for (const f of files) {
    const parts = f.path.split('/').slice(0, -1);
    depth = Math.max(depth, parts.length);
    parts.forEach((_, i) => folders.add(parts.slice(0, i + 1).join('/')));
  }
  const top = (f) => (f.path.includes('/') ? f.path.split('/')[0] : '(top level)');
  return {
    files: files.length,
    folders: folders.size,
    depth,
    bytes: files.reduce((s, f) => s + f.size, 0),
    extensions: tally(files, (f) => extOf(f.path)),
    foldersByFiles: tally(files, top),
    foldersBySize: tally(files, top, (f) => f.size),
    kinds: tally(files, (f) => kindOf(f.path)),
    busiest: [...files].sort((a, b) => b.changes - a.changes || b.size - a.size).slice(0, 8),
    changesPerStep: city.snapshots.map((s, i) => ({
      date: s.date, changes: i ? city.files.filter((f) => f.events.some((e) => e[0] === i)).length : 0,
    })),
    filesPerStep: city.snapshots.map((s, i) => ({ date: s.date, files: city.files.filter((f) => fileAt(f, i).exists).length })),
  };
}

/** Contents of one folder: its direct folders first, then its files. */
export function listFolder(files, folder = '') {
  const start = folder ? `${folder}/` : '';
  const dirs = new Map();
  const here = [];
  for (const f of files) {
    if (!f.path.startsWith(start)) continue;
    const rest = f.path.slice(start.length);
    const cut = rest.indexOf('/');
    if (cut < 0) here.push({ ...f, name: rest });
    else {
      const name = rest.slice(0, cut);
      const d = dirs.get(name) ?? { name, path: start + name, files: 0, size: 0 };
      d.files++; d.size += f.size;
      dirs.set(name, d);
    }
  }
  const byName = (a, b) => a.name.localeCompare(b.name);
  return { dirs: [...dirs.values()].sort(byName), files: here.sort(byName) };
}

/** Suggestions, not judgements. Every tip lists the files behind it. */
export function healthTips(city) {
  const files = filesAt(city);
  const has = (re) => files.some((f) => re.test(f.path));
  const code = files.filter((f) => kindOf(f.path) === 'code');
  const tests = files.filter((f) => kindOf(f.path) === 'test');
  const tips = [];
  const add = (level, title, why, list = []) => tips.push({ level, title, why, files: list.slice(0, 6), count: list.length });

  if (has(/^readme(\.\w+)?$/i)) add('good', 'Has a README', 'New people can learn what the project does.');
  else add('look', 'No README at the top level', 'A short README helps new people start.');
  if (has(/^(licen[sc]e|copying)(\.\w+)?$/i)) add('good', 'Has a licence file', 'Others know how they may use the code.');
  else add('look', 'No licence file', 'Without one, others may not be allowed to use the code.');
  if (code.length) {
    if (!tests.length) add('look', 'No test files found', 'Tests make changes safer. This check only looks at file names.');
    else add('good', `${tests.length} test file${tests.length === 1 ? '' : 's'}`, `About ${(tests.length / code.length).toFixed(1)} for each code file.`);
  }
  if (has(/^\.github\/workflows\/.+\.ya?ml$|^\.gitlab-ci\.yml$|^\.travis\.yml$|^\.circleci\//)) add('good', 'Runs checks automatically', 'A CI setup file was found.');

  const big = code.filter((f) => f.size > 40 * 1024).sort((a, b) => b.size - a.size);
  if (big.length) add('look', 'Very large code files', 'Code files over 40 KB can be hard to read. Splitting them may help.', big.map((f) => ({ ...f, note: formatSize(f.size) })));
  const deep = files.filter((f) => f.path.split('/').length > 7);
  if (deep.length) add('look', 'Deep folders', 'These files are more than six folders down, so they are harder to find.', deep.map((f) => ({ ...f, note: `${f.path.split('/').length - 1} folders deep` })));
  const steps = city.snapshots.length - 1;
  const busy = code.filter((f) => steps >= 6 && f.size > 15 * 1024 && f.changes > steps * 0.5).sort((a, b) => b.changes - a.changes);
  if (busy.length) add('look', 'Large files that change often', 'Big files that keep changing are a common place for bugs.', busy.map((f) => ({ ...f, note: `changed in ${f.changes} of ${steps} steps` })));
  const secret = files.filter((f) => /(^|\/)(\.env(\.(local|production))?|id_rsa|.+\.pem)$/i.test(f.path) && kindOf(f.path) !== 'test');
  if (secret.length) add('warn', 'Files that often hold secrets', 'Check that these contain no real passwords or keys.', secret);
  const order = { warn: 0, look: 1, good: 2 };
  return tips.sort((a, b) => order[a.level] - order[b.level]);
}
