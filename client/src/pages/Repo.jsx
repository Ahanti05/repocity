import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { openRepo, saveRepo, savedRepos, unsaveRepo } from '../api.js';
import { statsOf } from '../../../shared/insights.js';
import { Building, Page, Problem, RepoForm, useJob } from '../parts/ui.jsx';
import CityTab from './CityTab.jsx';
import Dashboard from './Dashboard.jsx';
import { Connections, Health, Ask } from './Insights.jsx';

const TABS = [['', 'City'], ['dashboard', 'Dashboard'], ['links', 'Links'], ['health', 'Health'], ['ask', 'Ask']];

function SaveButton({ city }) {
  const { user } = useApp();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { savedRepos(user).then((l) => setSaved(l.some((r) => r.repo === city.repo)), () => {}); }, [user, city]);
  const toggle = async () => {
    try { if (saved) await unsaveRepo(user, city.repo); else await saveRepo(user, city); setSaved(!saved); setError(''); } catch (err) { setError(err.message); }
  };
  return <><button className="chip" aria-pressed={saved} onClick={toggle}>{saved ? 'Saved' : 'Save'}</button>{error && <span role="alert" className="text-[#ffb3a3]">{error}</span>}</>;
}

export default function Repo() {
  const { owner, name, tab = '' } = useParams();
  const repo = `${owner}/${name}`;
  const go = useNavigate();
  const [params] = useSearchParams();
  const { data: city, error, part, text } = useJob((onProgress) => openRepo(repo, onProgress), [repo]);
  const stats = useMemo(() => city && statsOf(city), [city]);
  useEffect(() => { document.title = `${repo} in RepoCity`; }, [repo]);
  useEffect(() => { scrollTo(0, 0); }, [tab]);

  if (error) {
    return (
      <Page title={repo}>
        <div className="max-w-lg"><Problem text={error} />
          <p className="mb-2 mt-6">Try another repo, or open <Link className="link" to="/r/expressjs/express">express</Link> or <Link className="link" to="/r/pallets/flask">flask</Link>.</p>
          <RepoForm start={`github.com/${repo}`} /></div>
      </Page>
    );
  }
  if (!city) return <Page title={repo}><Building part={part} text={text ?? 'Opening the repo'} /></Page>;

  const showFile = (path) => go(`/r/${repo}?file=${encodeURIComponent(path)}`);
  const base = `/r/${repo}`;
  const bar = (
    <nav aria-label="Views of this repo" className="scroll flex gap-1.5" style={{ scrollbarWidth: 'none' }}>
      {TABS.map(([id, label]) => <NavLink key={id} end to={id ? `${base}/${id}` : base} className={({ isActive }) => `chip tab ${isActive ? '!border-lamp !text-[#ffc193]' : ''}`}>{label}</NavLink>)}
    </nav>
  );
  if (!tab) return <CityTab key={city.repo} city={city} stats={stats} bar={bar} save={<SaveButton city={city} />} file={params.get('file')} />;
  const View = { dashboard: Dashboard, links: Connections, health: Health, ask: Ask }[tab];
  return (
    <Page>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0"><h1 className="text-5xl [overflow-wrap:anywhere]">{city.repo}</h1><p className="mt-2 max-w-2xl text-soft">{city.meta.description}</p></div>
        <SaveButton city={city} />
      </div>
      <div className="mb-7">{bar}</div>
      <div key={tab} className="enter">{View ? <View city={city} stats={stats} showFile={showFile} /> : <p>There is no view with this name.</p>}</div>
    </Page>
  );
}
