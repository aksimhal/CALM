import { useMemo } from 'react';
import { calculateFeatures, MARKERS, type VisitSeries } from '../lib/features';
import type { ExamplePatient } from '../lib/examples';
import { CALM_TEAL } from '../lib/colors';
import { useWidth } from '../lib/useWidth';

const VIEWS = [
  { col: 0, title: 'Level', note: 'log of the value at each visit' },
  { col: 7, title: 'Change since baseline', note: 'versus the first visits' },
  { col: 14, title: 'Change from peak', note: 'below its highest value so far' },
  { col: 21, title: 'Change over 3 months', note: 'versus the visit 3+ months ago' },
];

/** The four ways CALM represents one lab, computed with the site's own
 *  feature code (the same code the calculator uses). */
export default function FourViews({ p }: { p: ExamplePatient }) {
  const feats = useMemo(() => {
    const series: VisitSeries = {
      days: p.visits.days,
      values: Object.fromEntries(MARKERS.map(m => [m, p.visits[m]])) as VisitSeries['values'],
    };
    return calculateFeatures(series);
  }, [p]);
  const months = p.visits.days.map(d => d / 30.44);
  const xMax = Math.ceil(months.at(-1)! / 12) * 12;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {VIEWS.map(v => (
        <Mini key={v.col} title={v.title} note={v.note} xMax={xMax}
          months={months} vals={feats.map(r => r[v.col])} zeroLine={v.col !== 0} />
      ))}
    </div>
  );
}

function Mini({ title, note, months, vals, xMax, zeroLine }: {
  title: string; note: string; months: number[]; vals: number[];
  xMax: number; zeroLine: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>(200);
  const W = Math.max(width, 110), H = 110, m = 8;
  const lo = Math.min(...vals, 0), hi = Math.max(...vals, 0);
  const pad = (hi - lo) * 0.1 || 0.5;
  const x = (t: number) => m + (t / xMax) * (W - 2 * m);
  const y = (v: number) => m + (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * (H - 2 * m);
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${x(months[i])},${y(v)}`).join('');
  return (
    <div ref={ref} className="rounded-lg border border-neutral-200 bg-white p-3">
      <p className="text-xs font-semibold text-neutral-800">{title}</p>
      <p className="text-[11px] text-neutral-500">{note}</p>
      <svg width={W} height={H} className="mt-1" role="img" aria-label={title}>
        {zeroLine && (
          <line x1={m} x2={W - m} y1={y(0)} y2={y(0)} stroke="#bbb" strokeDasharray="3 3" />
        )}
        <path d={d} fill="none" stroke={CALM_TEAL} strokeWidth={1.5} />
        {vals.map((v, i) => <circle key={i} cx={x(months[i])} cy={y(v)} r={2} fill={CALM_TEAL} />)}
      </svg>
    </div>
  );
}
