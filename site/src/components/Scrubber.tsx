import { useEffect, useMemo, useState } from 'react';
import type { ExamplePatient } from '../lib/examples';
import type { Marker } from '../lib/features';
import type { CalmConfig } from '../lib/model';
import { ZONE_COLOR } from '../lib/colors';
import { trackEvent } from '../lib/analytics';
import RiskChart from './RiskChart';
import LabPanels from './LabPanels';

const DPM = 30.44;

/** Step through one synthetic-patient's follow-up and watch each assessment use only
 *  the labs available on that day. */
export default function Scrubber({ p, cfg }: { p: ExamplePatient; cfg: CalmConfig }) {
  const n = p.python.length;
  const [i, setI] = useState(Math.min(7, n - 1));
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setI(k => {
        if (k >= n - 1) { setPlaying(false); return k; }
        return k + 1;
      });
    }, 450);
    return () => clearInterval(t);
  }, [playing, n]);

  const points = useMemo(() => p.python.map(l => ({
    months: l.day / DPM, cal: l.cal, zone: l.zone, p2yr: l.p2yr,
  })), [p]);
  const endM = p.outcome.day / DPM;
  const xMax = Math.ceil((endM + 2) / 12) * 12;
  const l = p.python[i];
  const m = l.day / DPM;
  const seen = p.visits.days.filter(d => d <= l.day).length;
  const values = Object.fromEntries((['involved', 'uninvolved', 'Total Protein',
    'HGB', 'Albumin', 'total_spike'] as Marker[]).map(k => [k, p.visits[k]])) as
    Record<Marker, number[]>;

  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => {
          if (!playing) trackEvent('how CALM works: pressed play');
          if (i >= n - 1) setI(0); setPlaying(v => !v);
        }}
          className="min-w-16 rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-white sm:px-3 sm:py-1.5 sm:text-xs"
          aria-label={playing ? 'Pause' : 'Play through follow-up'}>
          {playing ? 'Pause' : i >= n - 1 ? 'Replay' : 'Play'}
        </button>
        <input type="range" min={0} max={n - 1} value={i}
          onChange={e => { setPlaying(false); setI(Number(e.target.value)); }}
          aria-label="Assessment" className="h-9 min-w-40 flex-1 accent-[#0F6B62] sm:h-auto" />
        <p className="w-full text-sm sm:w-auto">
          Month <strong>{Math.round(m)}</strong>: CALM has seen{' '}
          <strong>{seen}</strong> visits →{' '}
          <strong style={{ color: ZONE_COLOR[l.zone] }}>{l.zone}</strong>,{' '}
          {(100 * l.p2yr).toFixed(0)}% 2-year risk
        </p>
      </div>
      <div className="mt-3">
        <RiskChart points={points} zones={cfg.arms[p.arm].zones} xMax={xMax}
          event={{ months: endM, progressed: p.outcome.progressed }}
          revealUntil={i} selected={i} onSelect={k => { setPlaying(false); setI(k); }}
          trajHeight={210} />
      </div>
      <div className="mt-2">
        <LabPanels days={p.visits.days} values={values} xMax={xMax}
          revealMonths={m} cursorMonths={m}
          eventMonths={p.outcome.progressed ? endM : undefined} />
      </div>
    </div>
  );
}
