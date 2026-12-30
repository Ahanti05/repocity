// City logic. No browser or 3D code here, so it can be tested with plain Node.

export const MAX_BUILDINGS = 1200;
export const CITY_SIZE = 200;
const SKIP = /(^|\/)(node_modules|\.git)\//;

/** Turns "owner/name" or any GitHub repo link into "owner/name". Returns null if it is not one. */
export function parseRepo(text) {
  const s = String(text ?? '').trim()
    .replace(/^git@github\.com:/i, '')
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '');
  const m = s.match(/^([a-z\d](?:[a-z\d-]{0,38}))\/([\w.-]{1,100})(?:[/?#].*)?$/i);
  if (!m) return null;
  const name = m[2].replace(/\.git$/i, '');
  if (!name || name === '.' || name === '..') return null;
  return `${m[1]}/${name}`;
}

/** Picks up to `want` evenly spaced numbers from 0..total-1, always with the first and last. */
export function pickEvenly(total, want) {
  if (total <= 0) return [];
  if (total <= want) return Array.from({ length: total }, (_, i) => i);
  if (want < 2) return [total - 1];
  return Array.from({ length: want }, (_, i) => Math.round((i * (total - 1)) / (want - 1)));
}

const KINDS = {
  code: 'js mjs cjs jsx ts tsx py java c h cc cpp hpp cs go rs rb php swift kt scala sh ps1 lua r dart vue svelte sql ipynb ex exs hs pl m',
  page: 'html htm css scss sass less ejs hbs jade pug jinja jinja2 tmpl',
  docs: 'md mdx rst txt adoc pdf',
  data: 'json yml yaml toml xml csv tsv ini cfg conf lock env',
  media: 'png jpg jpeg gif svg webp ico mp3 mp4 wav woff woff2 ttf otf',
};
const KIND_BY_EXT = new Map(Object.entries(KINDS).flatMap(([k, v]) => v.split(' ').map((e) => [e, k])));

export function kindOf(path) {
  const p = path.toLowerCase();
  if (/(^|\/)(tests?|__tests__|spec)\//.test(p) || /[._](test|spec)\.\w+$/.test(p) || /(^|\/)test_[^/]*$/.test(p)) return 'test';
  const name = p.slice(p.lastIndexOf('/') + 1);
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
  return KIND_BY_EXT.get(ext) ?? 'other';
}

/**
 * Compares snapshots of a repo, oldest first, and records only what changed.
 * snapshots: [{ date, message, sha, files: [{ path, size, sha }] }]
 * Each file gets events [snapshotIndex, size]. Size -1 means the file was removed.
 */
export function buildTimeline(repo, snapshots, totalCommits, limit = MAX_BUILDINGS) {
  const files = new Map();
  snapshots.forEach((snap, i) => {
    const seen = new Set();
    for (const f of snap.files) {
      if (SKIP.test(f.path)) continue;
      seen.add(f.path);
      let rec = files.get(f.path);
      if (!rec) files.set(f.path, (rec = { path: f.path, events: [], sha: null }));
      if (rec.sha !== f.sha) {
        rec.events.push([i, f.size ?? 0]);
        rec.sha = f.sha;
      }
    }
    for (const rec of files.values()) {
      if (rec.sha !== null && !seen.has(rec.path)) {
        rec.events.push([i, -1]);
        rec.sha = null;
      }
    }
  });
  const all = [...files.values()];
  // Too many files for one city: files that exist today come first, then the busiest, then the biggest.
  const rank = (r) => [r.sha !== null ? 1 : 0, r.events.length, Math.max(...r.events.map((e) => e[1]))];
  const kept = all.length <= limit ? all : all
    .map((r) => [r, rank(r)])
    .sort(([, a], [, b]) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])
    .slice(0, limit).map(([r]) => r);
  return {
    repo,
    totalCommits,
    totalFiles: all.length,
    snapshots: snapshots.map(({ date, message, sha }) => ({ date, message, sha })),
    files: kept.map(({ path, events }) => ({ path, events })).sort((a, b) => (a.path < b.path ? -1 : 1)),
  };
}

/** What one file looks like at one snapshot. Changes do not count the file's first appearance. */
export function fileAt(file, index) {
  let size = -1;
  let changes = 0;
  let last = -1;
  for (const [i, s] of file.events) {
    if (i > index) break;
    if (size >= 0 && s >= 0) changes++;
    size = s;
    last = i;
  }
  return { size, changes, exists: size >= 0, touched: last === index };
}

export function stateAt(city, index) {
  return city.files.map((f) => fileAt(f, index));
}

export function maxChanges(city) {
  const end = city.snapshots.length - 1;
  return Math.max(1, ...city.files.map((f) => fileAt(f, end).changes));
}

/** File sizes range from bytes to megabytes, so height grows with the logarithm of size. */
export function heightFor(size) {
  if (size < 0) return 0;
  return Math.min(46, 0.8 + 2.1 * Math.max(0, Math.log2(1 + size / 160)) ** 1.25);
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

// Bigger files get wider plots. Files that were later removed only keep a small one.
function plotWeight(file) {
  if (!file.events) return 1;
  const size = Math.max(...file.events.map((e) => e[1]), 0);
  const gone = file.events[file.events.length - 1][1] < 0;
  return (0.6 + Math.log2(1 + size / 400) / 6) * (gone ? 0.16 : 1);
}

function makeTree(files) {
  const root = { name: '', path: '', kids: new Map(), weight: 0 };
  files.forEach((f, index) => {
    const parts = f.path.split('/');
    let node = root;
    parts.forEach((part, i) => {
      const leaf = i === parts.length - 1;
      const key = leaf ? `f:${part}` : `d:${part}`;
      if (!node.kids.has(key)) {
        node.kids.set(key, leaf
          ? { name: part, path: f.path, index, weight: plotWeight(f) }
          : { name: part, path: parts.slice(0, i + 1).join('/'), kids: new Map(), weight: 0 });
      }
      node = node.kids.get(key);
    });
  });
  const weigh = (n) => {
    if (n.kids) n.weight = [...n.kids.values()].reduce((sum, k) => sum + weigh(k), 0) + 0.6;
    return n.weight;
  };
  weigh(root);
  return root;
}

/** Squarified treemap: splits a rectangle into parts that are as close to square as possible. */
export function squarify(items, rect) {
  const out = [];
  const list = items.filter((i) => i.weight > 0).sort((a, b) => b.weight - a.weight);
  const total = list.reduce((s, i) => s + i.weight, 0);
  let { x, z, w, d } = rect;
  const scale = total ? (w * d) / total : 0;
  const worst = (row, sum, side) => {
    const big = row[0].weight * scale;
    const small = row[row.length - 1].weight * scale;
    const s = sum * scale;
    return Math.max((side * side * big) / (s * s), (s * s) / (side * side * small));
  };
  let at = 0;
  while (at < list.length) {
    const side = Math.min(w, d);
    const row = [list[at++]];
    let sum = row[0].weight;
    while (at < list.length) {
      const next = list[at];
      if (worst([...row, next], sum + next.weight, side) > worst(row, sum, side)) break;
      row.push(next);
      sum += next.weight;
      at++;
    }
    const thick = (sum * scale) / side;
    let along = 0;
    for (const item of row) {
      const len = (item.weight * scale) / thick;
      out.push(w >= d
        ? { item, x, z: z + along, w: thick, d: len }
        : { item, x: x + along, z, w: len, d: thick });
      along += len;
    }
    if (w >= d) { x += thick; w -= thick; } else { z += thick; d -= thick; }
  }
  return out;
}

/** Gives every file a fixed plot and every folder a district. Plots never move during replay. */
export function layoutCity(files, size = CITY_SIZE) {
  const plots = new Array(files.length);
  const districts = [];
  const place = (node, rect, depth) => {
    for (const part of squarify([...node.kids.values()], rect)) {
      const { item, x, z, w, d } = part;
      const short = Math.min(w, d);
      if (item.kids) {
        const gap = depth === 0 ? Math.min(2.6, short * 0.12) : Math.min(0.7, short * 0.07);
        const r = { x: x + gap, z: z + gap, w: w - 2 * gap, d: d - 2 * gap };
        districts.push({ name: item.name, path: item.path, depth, files: 0, ...r });
        const mine = districts.length - 1;
        const before = plots.filter(Boolean).length;
        const pad = Math.min(0.8, short * 0.05);
        place(item, { x: r.x + pad, z: r.z + pad, w: r.w - 2 * pad, d: r.d - 2 * pad }, depth + 1);
        districts[mine].files = plots.filter(Boolean).length - before;
      } else {
        const bw = Math.min(w * 0.74, short * 1.15, 9);
        const bd = Math.min(d * 0.74, short * 1.15, 9);
        plots[item.index] = { x: x + w / 2, z: z + d / 2, w: bw, d: bd, y: 0.25 * depth };
      }
    }
  };
  if (files.length) place(makeTree(files), { x: -size / 2, z: -size / 2, w: size, d: size }, 0);
  return { plots, districts };
}

/** Nearest box hit by a ray. boxes: [{ x, y, z, w, d, h }] with x/z in the middle and y at the base. */
export function pickBox(origin, dir, boxes) {
  let best = -1;
  let bestT = Infinity;
  boxes.forEach((b, i) => {
    if (b.h < 0.05) return;
    const lo = [b.x - b.w / 2, b.y, b.z - b.d / 2];
    const hi = [b.x + b.w / 2, b.y + b.h, b.z + b.d / 2];
    let near = 0;
    let far = Infinity;
    for (let a = 0; a < 3; a++) {
      if (dir[a] === 0) {
        if (origin[a] < lo[a] || origin[a] > hi[a]) return;
        continue;
      }
      const t1 = (lo[a] - origin[a]) / dir[a];
      const t2 = (hi[a] - origin[a]) / dir[a];
      near = Math.max(near, Math.min(t1, t2));
      far = Math.min(far, Math.max(t1, t2));
    }
    if (near <= far && near < bestT) { bestT = near; best = i; }
  });
  return best;
}

/** A closed flying path around and over the city that always stays above nearby roofs. */
export function tourPath(boxes, steps = 160) {
  const points = Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    const r = 74 + 44 * Math.sin(a * 3 + 0.6);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  });
  const roof = points.map((p) => boxes.reduce((top, b) => (
    Math.abs(b.x - p.x) < b.w / 2 + 7 && Math.abs(b.z - p.z) < b.d / 2 + 7 ? Math.max(top, b.y + b.h) : top), 0));
  const around = (list, i, reach, fn) => {
    const near = [];
    for (let k = -reach; k <= reach; k++) near.push(list[(i + k + steps) % steps]);
    return fn(near);
  };
  // Taking the highest nearby roof first means smoothing can never drop the path into a building.
  const high = roof.map((_, i) => around(roof, i, 6, (n) => Math.max(...n)));
  return points.map((p, i) => ({ ...p, y: 7 + around(high, i, 6, (n) => n.reduce((s, v) => s + v, 0) / n.length) }));
}

/** Keeps a flying drone out of buildings. It slides along a wall instead of stopping dead. */
export function slideMove(from, to, boxes, room = 0.9) {
  const free = (p) => p.y >= 1.2 && !boxes.some((b) => b.h > 0.05
    && Math.abs(p.x - b.x) < b.w / 2 + room && Math.abs(p.z - b.z) < b.d / 2 + room && p.y < b.y + b.h + room);
  const y = Math.max(1.2, to.y);
  const tries = [{ x: to.x, y, z: to.z }, { x: to.x, y, z: from.z }, { x: from.x, y, z: to.z }, { x: from.x, y, z: from.z }];
  return tries.find(free) ?? { ...from };
}

/** The building closest to a point, or -1 when none is within reach. */
export function nearestBox(p, boxes, reach = 9) {
  let best = -1;
  let bestD = reach;
  boxes.forEach((b, i) => {
    if (b.h < 0.05) return;
    const d = Math.hypot(Math.max(0, Math.abs(p.x - b.x) - b.w / 2), Math.max(0, Math.abs(p.z - b.z) - b.d / 2), Math.max(0, p.y - b.y - b.h));
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
