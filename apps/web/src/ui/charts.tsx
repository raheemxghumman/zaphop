import { useState } from 'react';

export interface Point { day: string; value: number }
const plain = (n: number) => n.toLocaleString();
const date = (d: string) => new Date(`${d}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** One measure per day. Hover, touch or arrow keys read out any day. */
export function Columns({ title, data, format = plain }: { title: string; data: Point[]; format?: (n: number) => string }) {
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const top = Math.max(...data.map((d) => d.value), 1);
  const total = data.reduce((n, d) => n + d.value, 0);
  const W = 420, H = 130, slot = W / data.length, w = Math.min(24, Math.max(1.5, slot - 2));
  const point = at === null ? null : data[at];
  return (
    <section className="block chart">
      <header><h2>{title}</h2><button className="textlink" onClick={() => setTable(!table)}>{table ? 'Chart' : 'Table'}</button></header>
      <p className="reading" aria-live="polite"><b>{format(point ? point.value : total)}</b> {point ? date(point.day) : `in ${data.length} days`}</p>
      {table ? (
        <div className="scroll tall"><table><thead><tr><th>Day</th><th>{title}</th></tr></thead><tbody>{[...data].reverse().map((d) => <tr key={d.day}><td>{date(d.day)}</td><td>{format(d.value)}</td></tr>)}</tbody></table></div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H + 20}`} tabIndex={0} role="img" aria-label={`${title}: ${format(total)} in ${data.length} days. Use the arrow keys to read each day.`}
          onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(data.length - 1, Math.floor(((e.clientX - r.left) / r.width) * data.length)))); }}
          onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
          onKeyDown={(e) => { const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (step) { e.preventDefault(); setAt((a) => Math.max(0, Math.min(data.length - 1, (a ?? data.length) + step))); } }}>
          <line x1="0" x2={W} y1={H} y2={H} className="axis" />
          {at !== null && <rect x={at * slot} y="0" width={slot} height={H} className="hover" />}
          {data.map((d, i) => {
            const h = d.value ? Math.max(3, (d.value / top) * (H - 6)) : 0, r = Math.min(4, w / 2, h), x = i * slot + (slot - w) / 2;
            return h > 0 && <path key={d.day} className={at !== null && at !== i ? 'dim' : ''} d={`M${x} ${H}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} />;
          })}
          <text x="0" y={H + 16}>{date(data[0]!.day)}</text><text x={W} y={H + 16} textAnchor="end">{date(data.at(-1)!.day)}</text>
        </svg>
      )}
    </section>
  );
}

/** Ranked amounts, each labelled directly, so no legend is needed. */
export function Bars({ title, data }: { title: string; data: [string, number][] }) {
  const rows = [...data].sort((a, b) => b[1] - a[1]);
  const top = Math.max(...rows.map((r) => r[1]), 1);
  return (
    <section className="block">
      <h2>{title}</h2>
      {rows.length ? <dl className="bars">{rows.map(([k, n]) => <div key={k}><dt>{k}</dt><dd><i style={{ width: `${(n / top) * 100}%` }} /><b>{plain(n)}</b></dd></div>)}</dl> : <p className="muted">No devices yet.</p>}
    </section>
  );
}
