import { useState } from 'react';
import type { Zone } from '../lib/model';
import { attrColor, ZONE_BAND, ZONE_COLOR } from '../lib/colors';
import { useWidth } from '../lib/useWidth';

export interface RiskPoint {
  months: number; cal: number; zone: Zone; p2yr: number;
}
interface Props {
  points: RiskPoint[];
  zones: { low: number; high: number };
  xMax: number;
  event?: { months: number; progressed: boolean };
  heat?: { rows: string[]; values: number[][] };
  selected?: number | null;
  onSelect?: (i: number) => void;
  /** grey out assessments after this index (used by the explainer scrubber) */
  revealUntil?: number;
  trajHeight?: number;
  /** show the 2-year progression probability in the hover tooltip */
  showProbability?: boolean;
}

const ROW_H = 17;

/** Heat-map row labels on phone-width charts, so the plot gets the room. */
const SHORT_ROW: Record<string, string> = {
  'Involved FLC': 'Inv. FLC', 'Uninvolved FLC': 'Uninv. FLC',
  'Total protein': 'Total prot.', 'Hemoglobin': 'Hgb',
};

export function niceTicks(max: number, target = 8): number[] {
  const steps = [3, 6, 12, 24];
  const step = steps.find(s => max / s <= target) ?? 24;
  const out: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(v);
  return out;
}

export default function RiskChart({
  points, zones, xMax, event, heat, selected, onSelect, revealUntil,
  trajHeight = 250, showProbability = true,
}: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const narrow = width < 480;
  const ml = heat ? (narrow ? 76 : 104) : 52, mr = 46, mt = 10;
  const heatTop = mt + trajHeight + 14;
  const heatH = heat ? heat.rows.length * ROW_H : 0;
  const axisY = heat ? heatTop + heatH : mt + trajHeight;
  const H = axisY + 40;
  const W = Math.max(width, 260);
  const pw = W - ml - mr;

  const cals = points.map(p => p.cal);
  const lo = Math.min(...cals, zones.low - 1.1) - 0.15;
  const hi = Math.max(...cals, zones.high + 0.8) + 0.15;
  const x = (m: number) => ml + (m / xMax) * pw;
  const y = (v: number) => mt + (1 - (v - lo) / (hi - lo)) * trajHeight;

  const yTicks: number[] = [];
  for (let v = Math.ceil(lo * 2) / 2; v <= hi; v += 0.5) yTicks.push(v);

  // cell edges between assessments (like the manuscript's pcolormesh)
  const ms = points.map(p => p.months);
  const edges = ms.map((m, i) => [
    i === 0 ? Math.max(0, m - 1.5) : (ms[i - 1] + m) / 2,
    i === ms.length - 1 ? m + 1.5 : (m + ms[i + 1]) / 2,
  ]);

  const shown = revealUntil ?? points.length - 1;
  // Ignore indices left over from a longer trajectory.
  const inRange = (i: number | null | undefined) =>
    i != null && i >= 0 && i < points.length ? i : null;
  const hovered = inRange(hover);
  const active = hovered ?? inRange(selected);
  const tip = active !== null ? points[active] : null;

  const linePath = points.slice(0, shown + 1)
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.months)},${y(p.cal)}`).join('');

  return (
    <div ref={ref} className="relative w-full select-none">
      {onSelect && (
        <p className="mb-2 flex items-start gap-1.5 text-[13.5px] leading-snug text-muted">
          <svg aria-hidden width="14" height="14" viewBox="0 0 14 14" className="mt-[2px] shrink-0">
            <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <circle cx="7" cy="7" r="2.2" fill="currentColor" />
          </svg>
          Click or tap any point on the chart to see that assessment.
        </p>
      )}
      <svg width={W} height={H} role="img"
        aria-label="CALM risk trajectory with low, intermediate and high zones">
        {/* zone bands */}
        <rect x={ml} y={y(hi)} width={pw} height={y(zones.high) - y(hi)}
          fill={ZONE_BAND.High} />
        <rect x={ml} y={y(zones.high)} width={pw}
          height={y(zones.low) - y(zones.high)} fill={ZONE_BAND.Intermediate} />
        <rect x={ml} y={y(zones.low)} width={pw} height={y(lo) - y(zones.low)}
          fill={ZONE_BAND.Low} />
        {[zones.low, zones.high].map(v => (
          <line key={v} x1={ml} x2={ml + pw} y1={y(v)} y2={y(v)}
            stroke="#8a8a8a" strokeDasharray="3 3" strokeWidth={0.8} />
        ))}
        <text x={ml + pw + 6} y={(y(hi) + y(zones.high)) / 2 + 4}
          fontSize={12} fontWeight={700} fill={ZONE_COLOR.High}>High</text>
        <text x={ml + pw + 6} y={(y(zones.high) + y(zones.low)) / 2 + 4}
          fontSize={12} fontWeight={700} fill={ZONE_COLOR.Intermediate}>Int</text>
        <text x={ml + pw + 6} y={(y(zones.low) + y(lo)) / 2 + 4}
          fontSize={12} fontWeight={700} fill={ZONE_COLOR.Low}>Low</text>

        {/* y axis */}
        <line x1={ml} x2={ml} y1={mt} y2={mt + trajHeight} stroke="#333" />
        {yTicks.map(v => (
          <g key={v}>
            <line x1={ml - 4} x2={ml} y1={y(v)} y2={y(v)} stroke="#333" />
            <text x={ml - 7} y={y(v) + 4} fontSize={11} textAnchor="end"
              fill="#444">{v.toFixed(1).replace('-', '−')}</text>
          </g>
        ))}
        <text transform={`translate(${heat ? ml - 42 : 13},${mt + trajHeight / 2}) rotate(-90)`}
          fontSize={11.5} textAnchor="middle" fill="#333">
          Calibrated risk score
        </text>

        {/* selected / hovered cursor */}
        {active !== null && (
          <rect x={x(edges[active][0])} y={mt}
            width={Math.max(2, x(edges[active][1]) - x(edges[active][0]))}
            height={axisY - mt} fill="#0F6B62" fillOpacity={0.12} />
        )}

        {/* trajectory */}
        <path d={linePath} fill="none" stroke="#2b2b2b" strokeWidth={1.6} />
        {points.map((p, i) => i <= shown && (
          <circle key={i} cx={x(p.months)} cy={y(p.cal)}
            r={i === selected || (onSelect && i === hovered) ? 6 : 4.2} fill={ZONE_COLOR[p.zone]}
            stroke="white" strokeWidth={1.2} />
        ))}
        {/* ring around the selected assessment */}
        {onSelect && inRange(selected) !== null && (selected as number) <= shown && (
          <circle cx={x(points[selected as number].months)} cy={y(points[selected as number].cal)}
            r={10} fill="none" stroke="#1B1B1B" strokeWidth={1.6} />
        )}

        {/* event marker */}
        {event?.progressed && (
          <g>
            <line x1={x(event.months)} x2={x(event.months)} y1={mt} y2={axisY}
              stroke={ZONE_COLOR.High} strokeWidth={1.6} strokeDasharray="5 3" />
            <text x={x(event.months) - 6} y={mt + trajHeight - 8} fontSize={11.5}
              textAnchor="end" fill={ZONE_COLOR.High}>
              progression {Math.round(event.months)} mo
            </text>
          </g>
        )}

        {/* heat map */}
        {heat && heat.rows.map((r, ri) => (
          <g key={r}>
            <text x={ml - 8} y={heatTop + ri * ROW_H + ROW_H / 2 + 4}
              fontSize={11} textAnchor="end" fill="#333">{narrow ? SHORT_ROW[r] ?? r : r}</text>
            {heat.values.map((vals, i) => (
              <rect key={i} x={x(edges[i][0])} y={heatTop + ri * ROW_H}
                width={Math.max(0.5, x(edges[i][1]) - x(edges[i][0]) + 0.4)}
                height={ROW_H}
                fill={i <= shown ? attrColor(vals[ri]) : '#f3f3f3'} />
            ))}
          </g>
        ))}

        {/* x axis */}
        <line x1={ml} x2={ml + pw} y1={axisY} y2={axisY} stroke="#333" />
        {niceTicks(xMax).map(v => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={axisY} y2={axisY + 4} stroke="#333" />
            <text x={x(v)} y={axisY + 17} fontSize={11} textAnchor="middle"
              fill="#444">{v}</text>
          </g>
        ))}
        <text x={ml + pw / 2} y={axisY + 34} fontSize={11.5} textAnchor="middle"
          fill="#333">Months from diagnosis</text>

        {/* hit areas */}
        {points.map((p, i) => (
          <rect key={i} x={x(edges[i][0])} y={mt}
            width={Math.max(4, x(edges[i][1]) - x(edges[i][0]))}
            height={axisY - mt} fill="transparent"
            style={{ cursor: onSelect ? 'pointer' : 'default' }}
            // hover tooltip for a mouse only: on a phone a tap would leave it
            // stuck over the selected point, and the panel shows the same
            onPointerEnter={e => { if (e.pointerType === 'mouse') setHover(i); }}
            onPointerLeave={() => setHover(null)}
            onClick={() => onSelect?.(i)} />
        ))}
      </svg>

      {tip && hovered !== null && (
        <div className="pointer-events-none absolute z-10 rounded-[3px] border border-rule bg-white/95 px-2.5 py-1.5 text-[12.5px] shadow-sm"
          style={{
            left: Math.min(x(tip.months) + 10, W - 170),
            top: Math.max(0, y(tip.cal) - 64),
          }}>
          <p className="font-semibold">Month {Math.round(tip.months)}</p>
          <p>
            <span className="font-semibold" style={{ color: ZONE_COLOR[tip.zone] }}>
              {tip.zone}
            </span>{' '}· score {tip.cal.toFixed(2)}
          </p>
          {showProbability && <p>2-year progression: {(100 * tip.p2yr).toFixed(0)}%</p>}
          {heat && (
            <p className="text-muted">
              Top driver: {topDriver(heat.rows, heat.values[hovered])}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function topDriver(rows: string[], vals: number[]): string {
  let k = 0;
  vals.forEach((v, i) => { if (Math.abs(v) > Math.abs(vals[k])) k = i; });
  return `${rows[k]} (${vals[k] >= 0 ? 'raises' : 'lowers'})`;
}

export function HeatLegend() {
  const stops = Array.from({ length: 41 }, (_, i) => -3 + (6 * i) / 40);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
      <span>Contribution to risk score (cohort SD)</span>
      <span className="text-[#2F5FA8]">lowers</span>
      <span className="flex h-2.5 w-40 overflow-hidden rounded-sm">
        {stops.map(v => (
          <span key={v} className="flex-1" style={{ background: attrColor(v) }} />
        ))}
      </span>
      <span className="text-[#C4443C]">raises</span>
    </div>
  );
}
