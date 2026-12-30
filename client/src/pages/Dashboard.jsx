import { formatSize } from '../../../shared/core.js';
import { Bars, Panel, TimeChart } from '../parts/charts.jsx';
import { baseName, day, num, short } from '../parts/ui.jsx';

export default function Dashboard({ city, stats, showFile }) {
  const { meta } = city;
  const bytes = city.languages.reduce((s, l) => s + l.bytes, 0) || 1;
  const month = (d) => new Date(d).toLocaleDateString('en', { month: 'short', year: 'numeric' });
  const facts = [['Files', num(stats.files)], ['Folders', num(stats.folders)], ['Commits', num(city.totalCommits)], ['Languages', city.languages.length], ['Size', formatSize(stats.bytes)], ['Stars', short(meta.stars)], ['Forks', short(meta.forks)], ['Licence', meta.license ?? 'None found']];
  return (
    <>
      <dl className="mb-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        {facts.map(([k, v]) => <div key={k} className="border-t border-edge pt-3"><dt className="text-soft">{k}</dt><dd className="text-2xl font-semibold">{v}</dd></div>)}
      </dl>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel title="Languages" note="Share of code, counted by GitHub"><Bars items={city.languages.map((l) => ({ name: l.name, value: (l.bytes / bytes) * 100 }))} format={(v) => (v < 0.1 ? 'under 0.1%' : `${v.toFixed(1)}%`)} limit={7} /></Panel>
        <Panel title="Files over time" note={`${city.snapshots.length} moments, evenly spaced by commit`}><TimeChart type="area" data={stats.filesPerStep.map((s) => ({ ...s, label: month(s.date) }))} dataKey="files" unit="files" /></Panel>
        <Panel title="Files changed at each step" note="Compared with the step before"><TimeChart data={stats.changesPerStep.slice(1).map((s) => ({ ...s, label: month(s.date) }))} dataKey="changes" unit="files" /></Panel>
        <Panel title="Top people" note="By number of commits">{city.contributors.length ? <Bars items={city.contributors.map((c) => ({ name: c.login, value: c.commits }))} limit={10} /> : <p>GitHub did not share this list.</p>}</Panel>
        <Panel title="Largest top folders" note="By total file size"><Bars items={stats.foldersBySize} format={formatSize} /></Panel>
        <Panel title="File endings" note="By number of files"><Bars items={stats.extensions.map((e) => ({ ...e, name: e.name === '(none)' ? 'no ending' : `.${e.name}` }))} /></Panel>
        <Panel title="Files that change most" note="Steps in which each file changed. Select one to see its building."><Bars items={stats.busiest.map((f) => ({ name: baseName(f.path), title: f.path, value: f.changes }))} onPick={(i) => showFile(i.title)} /></Panel>
        <Panel title="Latest commits"><ul className="grid grid-cols-1 gap-2">{city.recent.slice(0, 8).map((c) => <li key={c.sha} className="flex gap-3"><span className="w-24 shrink-0 text-soft">{day(c.date)}</span><a className="link min-w-0 truncate" href={`https://github.com/${city.repo}/commit/${c.sha}`} target="_blank" rel="noopener">{c.message}</a></li>)}</ul></Panel>
      </div>
      <p className="mt-6 text-soft">Data read on {day(city.analyzedAt)}. Created on GitHub {day(meta.created)}.</p>
    </>
  );
}
