import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

// One measure per chart, so one colour is enough and names are written as text.
const HUE = '#3fa98b';
const TEXT = { fill: '#a9bad3', fontSize: 13 };
const GRID = '#24314f';

export function Panel({ title, note, children, className = '' }) {
  return (
    <section className={`glass min-w-0 p-5 ${className}`}>
      <h3 className="text-lg font-semibold">{title}</h3>
      {note && <p className="text-soft">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Plain HTML bars: readable by screen readers without a second table. */
export function Bars({ items, format, limit = 8, onPick }) {
  const top = Math.max(1, ...items.map((i) => i.value));
  const rest = items.slice(limit);
  const shown = rest.length > 1 ? [...items.slice(0, limit), { name: `${rest.length} others`, value: rest.reduce((s, i) => s + i.value, 0), rest: true }] : items;
  return (
    <ul className="grid grid-cols-1 gap-2">
      {shown.map((i) => (
        <li key={i.name} className="grid grid-cols-[minmax(0,8.5rem)_1fr] items-center gap-3">
          {onPick && !i.rest ? <button className="link truncate text-left" title={i.title ?? i.name} onClick={() => onPick(i)}>{i.name}</button> : <span className="truncate" title={i.title ?? i.name}>{i.name}</span>}
          <span className="flex items-center gap-2">
            <span className="h-3.5 rounded-r" style={{ width: `${Math.min(100, (i.value / top) * 100) * 0.68}%`, minWidth: 2, background: i.rest ? '#51617f' : HUE }} />
            <span className="whitespace-nowrap text-soft tabular-nums">{format ? format(i.value) : i.value.toLocaleString('en')}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Tip({ active, payload, unit }) {
  if (!active || !payload?.length) return null;
  return <div className="glass px-3 py-2"><b className="font-semibold">{payload[0].value.toLocaleString('en')} {unit}</b><br /><span className="text-soft">{payload[0].payload.label}</span></div>;
}

export function TimeChart({ data, dataKey, unit, type = 'bar' }) {
  const parts = [
    <CartesianGrid key="g" vertical={false} stroke={GRID} />,
    <XAxis key="x" dataKey="label" tick={TEXT} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={50} />,
    <YAxis key="y" tick={TEXT} tickLine={false} axisLine={false} width={42} allowDecimals={false} />,
    <Tooltip key="t" content={<Tip unit={unit} />} cursor={type === 'bar' ? { fill: 'rgb(150 180 220 / .1)' } : { stroke: '#a9bad3' }} />,
  ];
  return (
    <>
      <div className="h-52" aria-hidden="true">
        <ResponsiveContainer>
          {type === 'bar'
            ? <BarChart data={data} margin={{ top: 6, right: 4 }}>{parts}<Bar dataKey={dataKey} fill={HUE} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} /></BarChart>
            : <AreaChart data={data} margin={{ top: 6, right: 4 }}>{parts}<Area dataKey={dataKey} stroke={HUE} strokeWidth={2} fill={HUE} fillOpacity={0.1} isAnimationActive={false} /></AreaChart>}
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-soft">
        <summary>Show as a table</summary>
        <div className="scroll mt-2 max-h-48"><table className="w-full text-left"><tbody>{data.map((d, i) => <tr key={i}><td className="pr-4">{d.label}</td><td className="tabular-nums text-ink">{d[dataKey]} {unit}</td></tr>)}</tbody></table></div>
      </details>
    </>
  );
}
