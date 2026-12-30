import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fileAt, formatSize, kindOf } from '../../../shared/core.js';
import { extOf, filesAt, listFolder } from '../../../shared/insights.js';
import { useApp } from '../App.jsx';
import { openFile, openLinks } from '../api.js';
import City from '../city/City.jsx';
import Joystick from '../city/Joystick.jsx';
import { Icon } from '../parts/icons.jsx';
import { canDraw3D } from '../city/support.js';
import { KIND_COLORS } from '../city/shaders.js';
import { baseName, day, githubFile, num, useJob } from '../parts/ui.jsx';

const KINDS = { code: 'Code', page: 'Pages, styles', docs: 'Writing', data: 'Data, settings', test: 'Tests', media: 'Images, fonts', other: 'Other' };
const MOVES = { KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyE: 'up', KeyQ: 'down', ShiftLeft: 'boost', ShiftRight: 'boost' };
const SKY = { clear: 'Clear night', rain: 'Rain', snow: 'Snow', sunrise: 'Sunrise' };
const FEW = 60;

function Explorer({ files, folder, setFolder, query, setQuery, filter, setFilter, stats, onFile }) {
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [folder, query]);
  const { dirs, files: here } = useMemo(() => listFolder(files, folder), [files, folder]);
  const words = query.trim().toLowerCase();
  const match = (f) => !filter || (filter.startsWith('kind:') ? kindOf(f.path) : extOf(f.path)) === filter.split(':')[1];
  const found = words || filter ? files.filter((f) => f.path.toLowerCase().includes(words) && match(f)).sort((a, b) => b.changes - a.changes || b.size - a.size) : null;
  const crumbs = folder ? folder.split('/') : [];
  const list = found ?? here;
  return (
    <>
      <input type="search" className="field" aria-label="Find a file" placeholder="Find a file" value={query} onChange={(e) => setQuery(e.target.value)} />
      <select className="field mt-2" aria-label="Show only" value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="">All kinds of file</option>
        <optgroup label="Kind">{stats.kinds.map((k) => <option key={k.name} value={`kind:${k.name}`}>{KINDS[k.name]} ({k.value})</option>)}</optgroup>
        <optgroup label="File ending">{stats.extensions.slice(0, 12).map((k) => <option key={k.name} value={`ext:${k.name}`}>{k.name === '(none)' ? 'no ending' : `.${k.name}`} ({k.value})</option>)}</optgroup>
      </select>
      {!found && (
        <p className="mt-3 flex flex-wrap items-center gap-x-1 px-2">
          <button className="link py-0.5" onClick={() => setFolder('')}>All files</button>
          {crumbs.map((c, i) => <span key={i}>/ <button className="link py-0.5" onClick={() => setFolder(crumbs.slice(0, i + 1).join('/'))}>{c}</button></span>)}
        </p>
      )}
      {found && <p className="mt-3 px-2 text-soft" role="status">{num(found.length)} found</p>}
      <ul className="mt-1">
        {!found && dirs.map((d) => <li key={d.path}><button className="row" onClick={() => setFolder(d.path)}><span className="truncate font-semibold">{d.name}/</span><span className="shrink-0 text-soft">{num(d.files)} files</span></button></li>)}
        {list.slice(0, all ? 1200 : FEW).map((f) => <li key={f.path}><button className="row" title={f.path} onClick={() => onFile(f.index)}><span className="truncate">{baseName(f.path)}</span><span className="shrink-0 text-soft">{formatSize(f.size)}</span></button></li>)}
      </ul>
      {!all && list.length > FEW && <button className="link px-2 py-2" onClick={() => setAll(true)}>Show all {num(list.length)} files</button>}
    </>
  );
}

/** One round button in the menu on the left. Its name shows beside it on hover or focus. */
function Tool({ icon, label, on, ...rest }) {
  return <button type="button" className="tool" aria-label={label} aria-pressed={on} {...rest}><Icon name={icon} /><span aria-hidden="true">{label}</span></button>;
}

function FileCard({ city, index, moment, onClose }) {
  const file = city.files[index];
  const now = fileAt(file, moment);
  const today = fileAt(file, city.snapshots.length - 1).exists;
  const { data, busy, error } = useJob(() => (today ? openFile(city, file.path) : Promise.resolve({})), [city, file.path]);
  const lines = data?.text ? data.text.split('\n').slice(0, 300) : null;
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <h2 className="pt-1 text-3xl [overflow-wrap:anywhere]">{baseName(file.path)}</h2>
        <button className="chip shrink-0" onClick={onClose}>Back</button>
      </div>
      <p className="mt-1 text-soft [overflow-wrap:anywhere]">{file.path}</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-soft">Kind</dt><dd>{KINDS[kindOf(file.path)]}</dd>
        <dt className="text-soft">Size</dt><dd>{now.exists ? formatSize(now.size) : 'Not here at this moment'}</dd>
        <dt className="text-soft">Changed</dt><dd>in {now.changes} of {moment} steps so far</dd>
        {data?.commit && <><dt className="text-soft">Last commit</dt><dd>{day(data.commit.date)}, {data.commit.message}</dd></>}
      </dl>
      {today && <a className="link mt-3 inline-block py-1" href={githubFile(city.repo, file.path)} target="_blank" rel="noopener">Open on GitHub</a>}
      {!today && <p className="mt-3">This file was removed later, so there is no preview.</p>}
      {busy && <p role="status" className="mt-2 text-soft">Loading preview</p>}
      {error && <p className="mt-2 text-soft">{error}</p>}
      {today && data && !lines && <p className="mt-2 text-soft">No text preview for this file.</p>}
      {lines && <pre tabIndex={0} aria-label="Code preview" className="scroll mt-2 max-h-80 rounded-lg bg-black/40 p-3 text-[13px] leading-relaxed"><code>{lines.join('\n')}</code></pre>}
      {lines?.length === 300 && <p className="text-soft">First 300 lines.</p>}
    </>
  );
}

export default function CityTab({ city, stats, bar, save, file }) {
  const { still, setStill } = useApp();
  const end = city.snapshots.length - 1;
  const [moment, setMoment] = useState(still || file ? end : 0);
  const [playing, setPlaying] = useState(!still && !file && end > 0);
  const [picked, setPicked] = useState(-1);
  const [folder, setFolder] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [touring, setTouring] = useState(false);
  const [panel, setPanel] = useState(false);
  const [drone, setDrone] = useState(false);
  const [near, setNear] = useState(-1);
  const [sky, setSky] = useState('clear');
  const [photo, setPhoto] = useState(false);
  const tip = useRef();
  const [links, setLinks] = useState({ on: false });
  const api = useRef(null);
  const momentNow = useRef(moment);
  momentNow.current = moment;
  const nearNow = useRef(-1);
  const drawable = canDraw3D();
  const files = useMemo(() => filesAt(city, playing ? end : moment), [city, moment, playing, end]);
  const snap = city.snapshots[moment];

  // Short histories play slower so each step can be seen.
  useEffect(() => {
    if (!playing) return undefined;
    if (moment >= end) { setPlaying(false); return undefined; }
    const t = setTimeout(() => setMoment(moment + 1), Math.min(1300, Math.max(420, 16000 / (end + 1))));
    return () => clearTimeout(t);
  }, [playing, moment, end]);
  useEffect(() => { if (still) { setPlaying(false); api.current?.stopTour(); } }, [still]);

  const pick = useCallback((index) => { setPicked(index); if (index >= 0) setPanel(true); }, []);
  // Written straight to the page, because it follows the pointer on every frame.
  const hover = useCallback((index, x, y) => {
    const t = tip.current;
    if (!t) return;
    t.style.opacity = index >= 0 ? 1 : 0;
    if (index < 0) return;
    const f = city.files[index];
    const s = fileAt(f, momentNow.current);
    t.firstChild.textContent = baseName(f.path);
    t.lastChild.textContent = `${s.exists ? formatSize(s.size) : 'removed'}, ${s.changes} changes`;
    t.style.transform = `translate(${Math.min(x + 16, innerWidth - 240)}px, ${y + 18}px)`;
  }, [city]);
  const droneNear = useCallback((index) => { nearNow.current = index; setNear(index); }, []);
  const droneOn = useCallback((on) => { setDrone(on); if (on) { setPicked(-1); setPanel(false); setPlaying(false); document.activeElement?.blur(); } }, []);
  const savePhoto = useCallback((blob) => {
    setPhoto(false);
    if (!blob) return;
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${city.repo.replace('/', '-')}-city.png` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, [city]);
  const visit = (index) => { pick(index); api.current?.visit(index); };
  useEffect(() => {
    const index = file ? city.files.findIndex((f) => f.path === file) : -1;
    if (index < 0) return undefined;
    pick(index);
    const t = setTimeout(() => api.current?.visit(index), 400); // The camera needs the scene to exist first.
    return () => clearTimeout(t);
  }, [file, city, pick]);

  useEffect(() => {
    const free = () => document.activeElement === document.body || document.activeElement.hasAttribute('data-city');
    const down = (e) => {
      if (e.key === 'Escape') { setPicked(-1); setPanel(false); api.current?.stopTour(); return; }
      if (e.key === 'Enter' && nearNow.current >= 0 && free()) { const i = nearNow.current; api.current?.stopDrone(); pick(i); return; }
      if (!free() || !MOVES[e.code] || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      api.current?.keys.add(MOVES[e.code]);
    };
    const up = (e) => api.current?.keys.delete(MOVES[e.code]);
    const clear = () => api.current?.keys.clear();
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', clear);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', clear); };
  }, [pick]);

  const toggleLinks = async () => {
    if (links.on) { setLinks({ ...links, on: false }); return; }
    setLinks({ ...links, on: true, busy: !links.list, error: null });
    try { const found = await openLinks(city); setLinks((l) => ({ ...l, busy: false, list: found.links })); } catch (err) { setLinks({ on: false, error: err.message }); }
  };
  const tops = Math.max(1, ...stats.changesPerStep.map((s) => s.changes));
  const visibleLinks = links.on && !playing ? links.list : null;

  return (
    <main className="fixed inset-0 top-14 overflow-hidden">
      {drawable
        ? <City city={city} moment={moment} picked={picked} filter={filter} links={visibleLinks} still={still} onPick={pick} onTour={setTouring} onDrone={droneOn} onNear={droneNear} onHover={hover} weather={sky} photo={photo} onPhoto={savePhoto} api={api}
            label="3D city. Use W A S D or the arrow keys to fly, Q and E to go down and up. The Files panel lists the same buildings as text." />
        : <p className="absolute inset-x-4 top-1/3 text-center text-xl">This browser cannot draw 3D because WebGL is off. The file list and the other views still work.</p>}

      <div className="pointer-events-none absolute left-4 right-4 top-3 sm:left-6 lg:right-88">
        <div className="pointer-events-auto max-w-full">{bar}</div>
        <h1 className="mt-3 text-3xl [overflow-wrap:anywhere] [text-shadow:0_0_14px_var(--color-night)] sm:text-5xl">{city.repo}</h1>
        <p className="mt-1 max-w-md [text-shadow:0_0_8px_var(--color-night)]">{num(stats.files)} files today, {num(city.totalCommits)} commits{city.totalFiles > city.files.length ? `. Showing ${num(city.files.length)} of ${num(city.totalFiles)} files` : ''}{city.truncated ? '. This repo is huge, so GitHub sent only part of it' : ''}</p>
        <div className="pointer-events-auto mt-2 flex w-fit items-center gap-1.5">{save}<button className="chip lg:hidden" aria-expanded={panel} aria-controls="files" onClick={() => setPanel(!panel)}>Files</button></div>
      </div>

      <div ref={tip} className="tip glass" aria-hidden="true"><b /><span /></div>

      <div role="toolbar" aria-label="City tools" aria-orientation="vertical" className={`tools ${drone ? 'tools-drone' : ''}`}>
        <Tool icon="drone" label={drone ? 'Land the drone' : 'Fly a drone'} on={drone} disabled={!drawable} onClick={() => (drone ? api.current.stopDrone() : api.current.startDrone())} />
        <Tool icon="fly" label={touring ? 'Stop the tour' : 'Take a tour'} on={touring} disabled={!drawable} onClick={() => (touring ? api.current.stopTour() : api.current.startTour())} />
        <Tool icon="links" label={links.busy ? 'Reading files' : 'Links between files'} on={links.on} disabled={!drawable || links.busy} onClick={toggleLinks} />
        <Tool icon={sky} label={`Sky: ${SKY[sky]}`} disabled={!drawable} onClick={() => { const all = Object.keys(SKY); setSky(all[(all.indexOf(sky) + 1) % all.length]); }} />
        <Tool icon="photo" label="Save a photo" disabled={!drawable || photo} onClick={() => setPhoto(true)} />
        <Tool icon="home" label="Whole city" disabled={!drawable} onClick={() => { setPicked(-1); api.current.home(); }} />
        <Tool icon={still ? 'move' : 'still'} label={still ? 'Allow motion' : 'Stop motion'} on={still} onClick={() => setStill(!still)} />
      </div>

      {drone && (
        <div className="hud" role="status">
          {near >= 0
            ? <><b>{baseName(city.files[near].path)}</b><span>{formatSize(fileAt(city.files[near], moment).size)}</span><button className="main" onClick={() => { api.current.stopDrone(); pick(near); }}>Open file</button></>
            : <span><span className="keys-only">W A S D to fly, E and Q for height, Shift for speed</span><span className="touch-only">Use the pad to fly close to a building</span></span>}
        </div>
      )}
      {drone && <Joystick api={api} />}

      <aside id="files" aria-label="Files in this city" className={`glass scroll absolute right-4 top-3 z-20 w-80 max-w-[calc(100%-2rem)] p-4 max-lg:bottom-32 max-lg:bg-night lg:right-6 lg:block lg:max-h-[calc(100%-9rem)] ${panel ? '' : 'hidden'} ${drone ? 'lg:!hidden' : ''}`}>
        <button className="chip mb-3 w-full lg:hidden" onClick={() => setPanel(false)}>Back to the city</button>
        {picked >= 0
          ? <FileCard city={city} index={picked} moment={moment} onClose={() => setPicked(-1)} />
          : <Explorer {...{ files, folder, setFolder, query, setQuery, filter, setFilter, stats }} onFile={visit} />}
        {picked < 0 && (
          <>
            <h3 className="mt-4 font-semibold">Building colours</h3>
            <ul className="mt-1 grid grid-cols-2 gap-x-3">{Object.entries(KINDS).map(([k, label]) => <li key={k}><i className="mr-2 inline-block h-3 w-2 rounded-[1px]" style={{ background: KIND_COLORS[k] }} />{label}</li>)}</ul>
          </>
        )}
      </aside>

      <section aria-label="History" className="glass absolute inset-x-4 bottom-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 px-4 py-3 sm:inset-x-6">
        <button className="play" disabled={!end || drone} aria-label={playing ? 'Pause' : 'Replay history'} onClick={() => { if (!playing && moment >= end) setMoment(0); setPlaying(!playing); }}><Icon name={playing ? 'still' : 'move'} /></button>
        <div className="min-w-0">
          <div className="flex h-7 items-end" aria-hidden="true">
            {stats.changesPerStep.map((s, i) => <i key={i} className="mx-px min-h-px flex-1 rounded-t-[1px]" style={{ height: `${Math.sqrt(s.changes / tops) * 100}%`, background: i <= moment ? 'var(--color-lamp)' : '#4b6289' }} />)}
          </div>
          <input type="range" className="block h-6 w-full cursor-pointer accent-lamp" min="0" max={Math.max(1, end)} value={moment} disabled={!end} aria-label="Moment in history" aria-valuetext={`${day(snap.date)}, step ${moment + 1} of ${end + 1}`}
            onChange={(e) => { setPlaying(false); setMoment(Number(e.target.value)); }} />
        </div>
        <p className="col-start-2 flex min-w-0 gap-3"><b className="whitespace-nowrap font-semibold tabular-nums">{day(snap.date)}</b><span className="truncate text-soft">{links.error ?? (links.on && links.list?.length === 0 ? 'No links between files were found.' : snap.message)}</span></p>
      </section>
    </main>
  );
}
