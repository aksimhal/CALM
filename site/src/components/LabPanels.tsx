import type { Marker } from '../lib/features';
import { LAB_LABEL, LAB_ORDER, MODEL_UNIT } from '../lib/labs';
import { CALM_TEAL, ZONE_COLOR } from '../lib/colors';
import { useWidth } from '../lib/useWidth';
import { niceTicks } from './RiskChart';

interface Props {
  days: number[];
  values: Record<Marker, (number | null)[]>;
  xMax: number;
  eventMonths?: number;
  cursorMonths?: number | null;
  /** fade visits after this month (explainer scrubber) */
  revealMonths?: number;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
    if (m * p >= v) return m * p;
  }
  return 10 * p;
}

function Panel({ marker, months, vals, xMax, eventMonths, cursorMonths,
  revealMonths }: {
  marker: Marker; months: number[]; vals: (number | null)[]; xMax: number;
  eventMonths?: number; cursorMonths?: number | null; revealMonths?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>(200);
  const W = Math.max(width, 110), H = 128;
  const ml = 34, mr = 8, mt = 6, mb = 22;
  const pw = W - ml - mr, ph = H - mt - mb;
  const finite = vals.filter((v): v is number => v !== null);
  const ymax = niceMax(Math.max(...finite, 0) * 1.08);
  const x = (m: number) => ml + (m / xMax) * pw;
  const y = (v: number) => mt + (1 - v / ymax) * ph;
  const pts = months.map((m, i) => ({ m, v: vals[i] }))
    .filter((p): p is { m: number; v: number } => p.v !== null);
  const seen = pts.filter(p => revealMonths === undefined || p.m <= revealMonths);
  const path = seen.map((p, i) => `${i ? 'L' : 'M'}${x(p.m)},${y(p.v)}`).join('');
  const ticks = niceTicks(xMax, 4);
  return (
    <div ref={ref} className="min-w-0">
      <p className="text-xs font-semibold text-neutral-700">
        {LAB_LABEL[marker]} <span className="font-normal text-neutral-500">
          ({MODEL_UNIT[marker]})</span>
      </p>
      <svg width={W} height={H} role="img"
        aria-label={`${LAB_LABEL[marker]} over time`}>
        {[0, ymax / 2, ymax].map(v => (
          <g key={v}>
            <line x1={ml - 3} x2={ml} y1={y(v)} y2={y(v)} stroke="#333" />
            <text x={ml - 5} y={y(v) + 3.5} fontSize={11} textAnchor="end"
              fill="#555">{+v.toPrecision(3)}</text>
          </g>
        ))}
        <line x1={ml} x2={ml} y1={mt} y2={mt + ph} stroke="#333" />
        <line x1={ml} x2={ml + pw} y1={mt + ph} y2={mt + ph} stroke="#333" />
        {ticks.map(v => (
          <text key={v} x={x(v)} y={H - 6} fontSize={11} textAnchor="middle"
            fill="#555">{v}</text>
        ))}
        {cursorMonths != null && (
          <line x1={x(cursorMonths)} x2={x(cursorMonths)} y1={mt} y2={mt + ph}
            stroke={CALM_TEAL} strokeOpacity={0.3} strokeWidth={6} />
        )}
        {revealMonths !== undefined && pts.length > seen.length && (
          <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.m)},${y(p.v)}`).join('')}
            fill="none" stroke="#d4d4d4" strokeWidth={1.2} />
        )}
        <path d={path} fill="none" stroke={CALM_TEAL} strokeWidth={1.5} />
        {pts.map((p, i) => (
          <circle key={i} cx={x(p.m)} cy={y(p.v)} r={2.4}
            fill={revealMonths === undefined || p.m <= revealMonths
              ? CALM_TEAL : '#d4d4d4'} />
        ))}
        {eventMonths !== undefined && (
          <line x1={x(eventMonths)} x2={x(eventMonths)} y1={mt} y2={mt + ph}
            stroke={ZONE_COLOR.High} strokeDasharray="4 3" strokeWidth={1.3} />
        )}
      </svg>
    </div>
  );
}

export default function LabPanels({ days, values, xMax, eventMonths,
  cursorMonths, revealMonths }: Props) {
  const months = days.map(d => d / 30.44);
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-3">
      {LAB_ORDER.map(m => (
        <Panel key={m} marker={m} months={months} vals={values[m]} xMax={xMax}
          eventMonths={eventMonths} cursorMonths={cursorMonths}
          revealMonths={revealMonths} />
      ))}
    </div>
  );
}
