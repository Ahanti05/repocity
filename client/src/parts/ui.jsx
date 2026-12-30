import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { parseRepo } from '../../../shared/core.js';

export const num = (n) => n.toLocaleString('en');
export const short = (n) => Intl.NumberFormat('en', { notation: 'compact' }).format(n);
export const day = (d) => new Date(d).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' });
export const baseName = (p) => p.split('/').pop();
export const githubFile = (repo, path) => `https://github.com/${repo}/blob/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`;

export function RepoForm({ onRepo, button = 'Build city', start = '', label = 'Public GitHub repo link' }) {
  const [value, setValue] = useState(start);
  const [error, setError] = useState('');
  const go = useNavigate();
  const submit = (e) => {
    e.preventDefault();
    const repo = parseRepo(value);
    if (!repo) { setError('That does not look like a GitHub repo. Try something like github.com/pallets/flask'); return; }
    setError('');
    if (onRepo) onRepo(repo); else go(`/r/${repo}`);
  };
  return (
    <form onSubmit={submit} noValidate className="w-full">
      <div className="glass flex gap-1.5 p-1.5 focus-within:border-lamp">
        <input aria-label={label} aria-invalid={Boolean(error)} value={value} onChange={(e) => setValue(e.target.value)} placeholder="github.com/owner/name" autoCapitalize="none" autoComplete="off" spellCheck="false" enterKeyHint="go"
          className="min-w-0 flex-1 bg-transparent px-2.5 text-base outline-none" />
        <button className="main">{button}</button>
      </div>
      {error && <Problem text={error} />}
    </form>
  );
}

export function Problem({ text, children }) {
  return <div role="alert" className="mt-2 rounded-lg border border-[#ff8f78] bg-[#3b1410] px-3.5 py-2.5">{text}{children}</div>;
}

export function Progress({ part, text }) {
  return (
    <div role="status" className="w-full max-w-sm">
      <p className="mb-2">{text}</p>
      <div className="h-1 overflow-hidden rounded bg-edge"><div className="h-full origin-left bg-lamp transition-transform duration-300" style={{ transform: `scaleX(${part ?? 0.35})` }} /></div>
    </div>
  );
}

/** A small building site that grows with the real progress. */
export function Building({ part, text }) {
  const p = part ?? 0;
  return (
    <div role="status" className="max-w-xl">
      <div className={`site ${part == null ? 'site-wait' : ''}`} aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => <i key={i} style={{ '--h': `${28 + ((i * 47) % 72)}%`, '--on': Math.min(1, Math.max(0, p * 18 - i)), animationDelay: `${i * 90}ms` }} />)}
      </div>
      <p className="mt-4 text-xl">{text}</p>
      {part != null && <p className="text-soft tabular-nums">{Math.round(p * 100)}%</p>}
    </div>
  );
}

/** Runs an async job when `deps` change and ignores answers that arrive too late. */
export function useJob(job, deps) {
  const [state, setState] = useState({ busy: true });
  useEffect(() => {
    let current = true;
    setState({ busy: true });
    job((part, text) => current && setState({ busy: true, part, text }))
      .then((data) => current && setState({ data }), (err) => current && setState({ error: err.message }));
    return () => { current = false; };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

const TOWERS = Array.from({ length: 34 }, (_, i) => ({ x: i * 30, w: 20 + ((i * 7) % 11), h: 60 + ((i * 53) % 170) }));
function Skyline({ fill, lit }) {
  const row = (shift) => TOWERS.map((t, i) => (
    <g key={i + shift} transform={`translate(${t.x + shift} ${260 - t.h})`}>
      <rect width={t.w} height={t.h} fill={fill} />
      {lit && [0, 1, 2, 3].map((k) => <rect key={k} className={(i + k) % 3 ? undefined : 'blink'} style={{ animationDelay: `${-((i * 3 + k * 5) % 7)}s` }} x={4 + (k % 2) * 8} y={10 + ((i * 13 + k * 23) % Math.max(20, t.h - 20))} width="3" height="5" fill="#ff9a4d" opacity=".55" />)}
    </g>
  ));
  return <svg viewBox="0 0 2040 260" preserveAspectRatio="none" aria-hidden="true">{row(0)}{row(1020)}</svg>;
}
export const Dusk = () => <div className="dusk"><Skyline fill="#101a35" /><Skyline fill="#0a1124" lit /></div>;

export function Page({ title, children }) {
  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-24 sm:px-6">
      <Dusk />
      {title && <h1 className="mb-6 text-5xl">{title}</h1>}
      {children}
    </main>
  );
}

export function Field({ label, hint, name, ...rest }) {
  return (
    <div>
      <label htmlFor={`f-${name}`} className="font-semibold">{label}</label>
      <input id={`f-${name}`} name={name} required className="field mt-1 text-base" aria-describedby={hint && `h-${name}`} {...rest} />
      {hint && <p id={`h-${name}`} className="mt-1 text-soft">{hint}</p>}
    </div>
  );
}
