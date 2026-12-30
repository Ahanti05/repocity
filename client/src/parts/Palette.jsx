import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { parseRepo } from '../../../shared/core.js';
import { EXAMPLES, currentRepo } from '../api.js';
import { useApp } from '../App.jsx';
import { baseName } from './ui.jsx';

/** Quick search over pages, repos and the files of the open repo. Opens with Ctrl+K or the Search button. */
export default function Palette({ open, setOpen }) {
  const { still, setStill, can, user } = useApp();
  const go = useNavigate();
  const box = useRef();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);

  useEffect(() => {
    const key = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [setOpen]);
  useEffect(() => {
    if (open && !box.current.open) { setQuery(''); setAt(0); box.current.showModal(); } else if (!open && box.current.open) box.current.close();
  }, [open]);

  const items = useMemo(() => {
    if (!open) return [];
    const q = query.trim().toLowerCase();
    const city = currentRepo();
    const base = city && `/r/${city.repo}`;
    const typed = parseRepo(query);
    const all = [
      ...(city ? [['City', base], ['Dashboard', `${base}/dashboard`], ['Links', `${base}/links`], ['Health', `${base}/health`], ['Ask', `${base}/ask`]].map(([n, to]) => ({ name: n, note: city.repo, to })) : []),
      ...EXAMPLES.map((r) => ({ name: r, note: 'Example repo', to: `/r/${r}` })),
      { name: 'Compare two repos', note: 'Page', to: '/compare' }, { name: 'Saved repos', note: 'Page', to: '/saved' },
      ...(can.login ? [user ? { name: 'Your account', note: 'Page', to: '/account' } : { name: 'Log in', note: 'Page', to: '/login' }] : []),
      { name: still ? 'Allow motion' : 'Stop motion', note: 'Setting', run: () => setStill(!still) },
    ].filter((i) => i.name.toLowerCase().includes(q));
    const last = city ? city.snapshots.length : 0;
    const files = q && city ? city.files.filter((f) => f.events.at(-1)[1] >= 0 && f.path.toLowerCase().includes(q))
      .sort((a, b) => baseName(b.path).toLowerCase().startsWith(q) - baseName(a.path).toLowerCase().startsWith(q) || a.path.length - b.path.length)
      .slice(0, 7).map((f) => ({ name: baseName(f.path), note: f.path, to: `${base}?file=${encodeURIComponent(f.path)}`, last })) : [];
    return [...(typed ? [{ name: `Open ${typed}`, note: 'GitHub repo', to: `/r/${typed}` }] : []), ...files, ...all].slice(0, 10);
  }, [open, query, can, user, still, setStill]);

  const choose = (item) => { if (!item) return; setOpen(false); if (item.run) item.run(); else go(item.to); };
  const key = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(1, items.length)); }
    if (e.key === 'Enter') { e.preventDefault(); choose(items[at]); }
  };
  return (
    <dialog ref={box} className="palette glass" aria-label="Quick search" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === box.current) setOpen(false); }}>
      <div className="p-2">
        <input autoFocus role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[at] ? `p-${at}` : undefined} aria-label="Search files, pages or a GitHub repo"
          className="w-full bg-transparent px-3 py-3 text-xl outline-none" placeholder="Search files, pages or a GitHub repo" value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); }} onKeyDown={key} />
        <ul id="palette-list" role="listbox" aria-label="Results" className="border-t border-edge pt-2">
          {items.map((i, n) => (
            <li key={`${i.name}${i.note}`} id={`p-${n}`} role="option" aria-selected={n === at} onPointerMove={() => setAt(n)} onClick={() => choose(i)}
              className={`flex cursor-pointer items-center justify-between gap-4 rounded-md px-3 py-2.5 ${n === at ? 'bg-lamp text-[#1d0d02]' : ''}`}>
              <span className="shrink-0 font-semibold">{i.name}</span><span className={`truncate ${n === at ? '' : 'text-soft'}`}>{i.note}</span>
            </li>
          ))}
          {!items.length && <li className="px-3 py-3 text-soft">Nothing found. You can also paste a GitHub link.</li>}
        </ul>
      </div>
    </dialog>
  );
}
