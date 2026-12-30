import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatSize, parseRepo } from '../../../shared/core.js';
import { statsOf } from '../../../shared/insights.js';
import { openRepo } from '../api.js';
import { Bars, TimeChart } from '../parts/charts.jsx';
import { day, num, Page, Problem, Progress, RepoForm, short, useJob } from '../parts/ui.jsx';

function Side({ slug, state, onRepo, label }) {
  const { data: city, error, part, text } = state;
  const stats = useMemo(() => city && statsOf(city), [city]);
  const bytes = city?.languages.reduce((s, l) => s + l.bytes, 0) || 1;
  return (
    <section className="min-w-0" aria-label={label}>
      <RepoForm key={slug} start={`github.com/${slug}`} button="Change" label={label} onRepo={onRepo} />
      <h2 className="mt-6 text-4xl [overflow-wrap:anywhere]">{city?.repo ?? slug}</h2>
      {error && <Problem text={error} />}
      {!city && !error && <div className="mt-4"><Progress part={part} text={text ?? 'Opening the repo'} /></div>}
      {city && (
        <>
          <p className="mt-1 min-h-12 text-soft">{city.meta.description}</p>
          <Link className="link inline-block py-2" to={`/r/${city.repo}`}>See the city</Link>
          <h3 className="mb-2 mt-5 text-lg font-semibold">Languages</h3>
          <Bars items={city.languages.map((l) => ({ name: l.name, value: (l.bytes / bytes) * 100 }))} format={(v) => (v < 0.1 ? 'under 0.1%' : `${v.toFixed(1)}%`)} limit={4} />
          <h3 className="mt-7 text-lg font-semibold">Files over time</h3>
          <p className="mb-2 text-soft">{city.snapshots.length} moments, evenly spaced by commit</p>
          <TimeChart type="area" data={stats.filesPerStep.map((s) => ({ ...s, label: new Date(s.date).toLocaleDateString('en', { month: 'short', year: 'numeric' }) }))} dataKey="files" unit="files" />
        </>
      )}
    </section>
  );
}

export default function Compare() {
  const [params, setParams] = useSearchParams();
  const a = parseRepo(params.get('a')) ?? 'expressjs/express';
  const b = parseRepo(params.get('b')) ?? 'pallets/flask';
  const left = useJob((p) => openRepo(a, p), [a]);
  const right = useJob((p) => openRepo(b, p), [b]);
  const rows = useMemo(() => {
    if (!left.data || !right.data) return [];
    const line = (c) => {
      const s = statsOf(c);
      const tests = s.kinds.find((k) => k.name === 'test')?.value ?? 0;
      return [short(c.meta.stars), num(s.files), num(s.folders), formatSize(s.bytes), num(c.totalCommits), num(tests), `${s.depth} deep`, day(c.meta.created), day(c.meta.pushed), c.meta.license ?? 'None found'];
    };
    const [x, y] = [line(left.data), line(right.data)];
    return ['Stars', 'Files', 'Folders', 'Size of files', 'Commits', 'Test files', 'Deepest folder', 'Created', 'Last push', 'Licence'].map((name, i) => [name, x[i], y[i]]);
  }, [left.data, right.data]);
  return (
    <Page title="Compare two repos">
      <div className="grid grid-cols-1 gap-10 md:grid-cols-2">
        <Side slug={a} state={left} label="First repo" onRepo={(r) => setParams({ a: r, b })} />
        <Side slug={b} state={right} label="Second repo" onRepo={(r) => setParams({ a, b: r })} />
      </div>
      {rows.length > 0 && (
        <table className="mt-12 w-full table-fixed text-left text-lg">
          <thead><tr className="border-b border-edge"><th className="w-1/3 py-2"><span className="sr-only">Fact</span></th><th className="py-2 pr-2 [overflow-wrap:anywhere]" scope="col">{left.data.repo}</th><th className="py-2 [overflow-wrap:anywhere]" scope="col">{right.data.repo}</th></tr></thead>
          <tbody>{rows.map(([n, x, y]) => <tr key={n} className="border-b border-edge"><th scope="row" className="py-2.5 pr-2 font-normal text-soft">{n}</th><td className="pr-2 tabular-nums">{x}</td><td className="tabular-nums">{y}</td></tr>)}</tbody>
        </table>
      )}
    </Page>
  );
}
