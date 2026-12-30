import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { historyRepos, savedRepos, unsaveRepo } from '../api.js';
import { day, Page, Problem, short } from '../parts/ui.jsx';

function List({ items, empty, onRemove }) {
  if (!items) return <p role="status">Loading</p>;
  if (!items.length) return <p className="text-soft">{empty}</p>;
  return (
    <ul>{items.map((r) => (
      <li key={r.repo} className="flex items-center justify-between gap-3 border-t border-edge py-3">
        <div className="min-w-0"><Link className="link text-lg font-semibold [overflow-wrap:anywhere]" to={`/r/${r.repo}`}>{r.repo}</Link><p className="truncate text-soft">{r.description}</p><p className="text-soft">{[r.language, `${short(r.stars)} stars`, day(r.at)].filter(Boolean).join(', ')}</p></div>
        {onRemove && <button className="chip" aria-label={`Remove ${r.repo}`} onClick={() => onRemove(r.repo)}>Remove</button>}
      </li>
    ))}</ul>
  );
}

export default function Saved() {
  const { user, can } = useApp();
  const [saved, setSaved] = useState(null);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    const fail = (e) => current && setError(e.message);
    savedRepos(user).then((l) => current && setSaved(l), fail);
    historyRepos(user).then((l) => current && setHistory(l), fail);
    return () => { current = false; };
  }, [user]);
  const remove = (repo) => unsaveRepo(user, repo).then(() => { setError(''); setSaved((l) => l.filter((r) => r.repo !== repo)); }, (e) => setError(e.message));
  return (
    <Page title="Saved repos">
      <p className="mb-8 text-soft">{user ? 'This list is on your account, so you can open it on any device.' : <>This list is kept in your browser on this device.{can.login && <> <Link className="link text-ink" to="/login">Log in</Link> to use it on any device.</>}</>}</p>
      {error && <div className="mb-6 max-w-lg"><Problem text={error} /></div>}
      <div className="grid grid-cols-1 gap-12 md:grid-cols-2">
        <section className="min-w-0"><h2 className="mb-3 text-3xl">Saved</h2><List items={saved} empty="Nothing saved yet. Open a repo and press Save." onRemove={remove} /></section>
        <section className="min-w-0"><h2 className="mb-3 text-3xl">Opened before</h2><List items={history} empty="Repos you open will show up here." /></section>
      </div>
    </Page>
  );
}
