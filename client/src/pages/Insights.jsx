import { useMemo, useState } from 'react';
import { healthTips } from '../../../shared/insights.js';
import { useApp } from '../App.jsx';
import { ask, openLinks } from '../api.js';
import { Bars, Panel } from '../parts/charts.jsx';
import { githubFile, num, Problem, Progress, useJob } from '../parts/ui.jsx';

export function Connections({ city, showFile }) {
  const { data, error, part } = useJob((onProgress) => openLinks(city, onProgress), [city]);
  const [chosen, setChosen] = useState('');
  const { used, uses, names } = useMemo(() => {
    const count = (side) => {
      const m = new Map();
      for (const l of data?.links ?? []) m.set(l[side], (m.get(l[side]) ?? 0) + 1);
      return [...m].map(([path, value]) => ({ name: path.split('/').slice(-2).join('/'), title: path, value })).sort((a, b) => b.value - a.value);
    };
    return { used: count(1), uses: count(0), names: [...new Set((data?.links ?? []).flat())].sort() };
  }, [data]);
  if (error) return <Problem text={error} />;
  if (!data) return <Progress part={part} text="Reading the source files to see which file uses which" />;
  if (!data.links.length) return <p className="max-w-xl text-lg">No links were found in the {num(data.read)} files read. RepoCity understands imports in JavaScript, TypeScript, Python, Java and C or C++.</p>;
  const path = chosen || used[0].title;
  const side = (from, to) => data.links.filter((l) => l[from] === path).map((l) => l[to]);
  const List = ({ title, items }) => (
    <div><h4 className="font-semibold">{title}</h4>{items.length ? <ul>{items.map((p) => <li key={p}><button className="row" onClick={() => setChosen(p)}><span className="[overflow-wrap:anywhere]">{p}</span></button></li>)}</ul> : <p className="px-2 py-1 text-soft">None</p>}</div>
  );
  return (
    <>
      <p className="mb-5 max-w-2xl text-lg">Found {num(data.links.length)} links between files after reading {num(data.read)} files. Open the City view and press Links to see them as light.</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel title="Used by the most files" note="A change here can affect many places"><Bars items={used.slice(0, 10)} limit={10} onPick={(i) => setChosen(i.title)} /></Panel>
        <Panel title="Uses the most files" note="These files depend on many others"><Bars items={uses.slice(0, 10)} limit={10} onPick={(i) => setChosen(i.title)} /></Panel>
        <Panel title="Look at one file" className="md:col-span-2">
          <select className="field max-w-xl" aria-label="File" value={path} onChange={(e) => setChosen(e.target.value)}>{names.map((n) => <option key={n}>{n}</option>)}</select>
          <button className="link ml-1 mt-2 block py-1" onClick={() => showFile(path)}>Show its building</button>
          <div className="mt-3 grid gap-6 sm:grid-cols-2"><List title="It uses" items={side(0, 1)} /><List title="Used by" items={side(1, 0)} /></div>
        </Panel>
      </div>
    </>
  );
}

const LEVEL = { warn: ['Check this', 'text-[#ff9d8a]'], look: ['Worth a look', 'text-[#ffc193]'], good: ['Good', 'text-mint'] };
export function Health({ city, showFile }) {
  const tips = useMemo(() => healthTips(city), [city]);
  return (
    <>
      <p className="mb-5 max-w-2xl text-lg">These are suggestions based on file names, sizes and history. They do not prove that code is good or bad.</p>
      <ul className="max-w-3xl">
        {tips.map((t) => (
          <li key={t.title} className="grid gap-x-6 gap-y-1 border-t border-edge py-4 sm:grid-cols-[7.5rem_1fr]">
            <span className={`font-semibold ${LEVEL[t.level][1]}`}>{LEVEL[t.level][0]}</span>
            <div className="min-w-0">
              <h3 className="text-xl font-semibold">{t.title}{t.count > 1 ? ` (${t.count})` : ''}</h3>
              <p className="text-soft">{t.why}</p>
              {t.files.length > 0 && <ul className="mt-2">{t.files.map((f) => <li key={f.path}><button className="row !px-0" onClick={() => showFile(f.path)}><span className="link [overflow-wrap:anywhere]">{f.path}</span><span className="shrink-0 text-soft">{f.note}</span></button></li>)}</ul>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

const IDEAS = ['What is the purpose of this repo?', 'Where are routes handled?', 'How do I run the tests?', 'Where are errors handled?'];
export function Ask({ city }) {
  const { can } = useApp();
  const [question, setQuestion] = useState('');
  const [state, setState] = useState({});
  const send = async (text) => {
    const q = text.trim();
    if (q.length < 3 || state.busy) return;
    setQuestion(q);
    setState({ busy: true, q });
    try { setState({ q, ...(await ask(city, q, (part) => setState((s) => (s.busy ? { ...s, part } : s)))) }); } catch (error) { setState({ q, error: error.message }); }
  };
  return (
    <div className="max-w-3xl">
      <p className="mb-4 text-lg">{can.ai ? 'Ask in plain English. The answer uses only files from this repo and shows where it came from.' : 'Ask in plain English. RepoCity searches the files and shows the lines that match best. It does not write an answer on this site, because no AI service is connected.'}</p>
      <form className="glass flex gap-1.5 p-1.5 focus-within:border-lamp" onSubmit={(e) => { e.preventDefault(); send(question); }}>
        <input aria-label="Your question" maxLength={300} className="min-w-0 flex-1 bg-transparent px-2.5 text-base outline-none" placeholder="Where is authentication implemented?" value={question} onChange={(e) => setQuestion(e.target.value)} />
        <button className="main" disabled={state.busy}>Ask</button>
      </form>
      <div className="mt-3 flex flex-wrap gap-1.5">{IDEAS.map((i) => <button key={i} className="chip" disabled={state.busy} onClick={() => send(i)}>{i}</button>)}</div>
      <div className="mt-7" aria-live="polite">
        {state.busy && <Progress part={state.part} text="Reading the files" />}
        {state.error && <Problem text={state.error} />}
        {state.answer && <p className="mb-6 whitespace-pre-wrap text-lg">{state.answer}</p>}
        {state.note && <p className="mb-4 text-soft">{state.note}</p>}
        {state.passages?.length === 0 && <p>Nothing in the files matches “{state.q}”. Try other words, such as a file or function name.</p>}
        {state.passages?.length > 0 && <h2 className="mb-3 text-3xl">{state.answer ? 'Sources' : 'Best matches'}</h2>}
        <ol className="grid grid-cols-1 gap-4">
          {state.passages?.map((p, i) => (
            <li key={`${p.path}${p.from}`}>
              <a className="link py-1 [overflow-wrap:anywhere]" href={`${githubFile(city.repo, p.path)}#L${p.from}-L${p.to}`} target="_blank" rel="noopener">[{i + 1}] {p.path}, lines {p.from} to {p.to}</a>
              <pre tabIndex={0} aria-label={`Lines from ${p.path}`} className="glass scroll mt-1 max-h-56 p-3 text-[13px] leading-relaxed"><code>{p.text}</code></pre>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
