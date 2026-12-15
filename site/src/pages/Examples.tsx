import { useEffect, useMemo, useState } from 'react';
import RiskChart, { HeatLegend } from '../components/RiskChart';
import LabPanels from '../components/LabPanels';
import { handoff, loadExamples, type ExamplePatient } from '../lib/examples';
import { ARM_LABEL, loadConfig, type CalmConfig } from '../lib/model';
import { MAYO_LABEL } from '../lib/labs';
import { ZONE_COLOR } from '../lib/colors';
import { go } from '../lib/router';
import { trackEvent } from '../lib/analytics';
import type { Marker } from '../lib/features';

const DPM = 30.44;

export function outcomeText(p: ExamplePatient): string {
  const m = Math.round(p.outcome.day / DPM);
  return p.outcome.progressed
    ? `Progressed at month ${m}`
    : `No progression over ${(p.outcome.day / 365.25).toFixed(1)} years`;
}

export function ZoneStrip({ p, className = '' }:
  { p: ExamplePatient; className?: string }) {
  return (
    <div className={`flex h-2.5 overflow-hidden rounded-sm ${className}`}
      aria-label="Zone at each assessment">
      {p.python.map((l, i) => (
        <span key={i} className="flex-1" style={{ background: ZONE_COLOR[l.zone] }} />
      ))}
    </div>
  );
}

export default function Examples({ id }: { id?: string }) {
  const [pats, setPats] = useState<ExamplePatient[] | null>(null);
  const [cfg, setCfg] = useState<CalmConfig | null>(null);
  // The picked assessment is stored with its patient, so switching patients
  // can never apply one patient's index to another (that crashed the page).
  const [pick, setPick] = useState<{ id: string; i: number } | null>(null);

  useEffect(() => {
    loadExamples().then(setPats);
    loadConfig().then(setCfg);
  }, []);

  const p = pats?.find(x => x.id === id) ?? pats?.[0] ?? null;
  const sel = p ? (pick?.id === p.id ? pick.i : p.python.length - 1) : null;
  const setSel = (i: number) => { if (p) setPick({ id: p.id, i }); };

  const view = useMemo(() => {
    if (!p) return null;
    const points = p.python.map(l => ({
      months: l.day / DPM, cal: l.cal, zone: l.zone, p2yr: l.p2yr,
    }));
    const endM = p.outcome.day / DPM;
    const xMax = Math.ceil((Math.max(endM, points.at(-1)!.months) + 2) / 12) * 12;
    const values = Object.fromEntries(
      (['involved', 'uninvolved', 'Total Protein', 'HGB', 'Albumin',
        'total_spike'] as Marker[]).map(m => [m, p.visits[m]]),
    ) as Record<Marker, number[]>;
    return { points, endM, xMax, values };
  }, [p]);

  if (!pats || !p || !cfg || !view) {
    return <div className="p-10 text-sm text-neutral-500">Loading examples…</div>;
  }
  const ac = cfg.arms[p.arm];
  const l = sel !== null ? p.python[sel] : null;
  const nVisits = l ? p.visits.days.filter(d => d <= l.day).length : 0;
  const drivers = l
    ? p.heat_rows.map((r, i) => ({ r, v: l.attr[i] }))
      .sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 3)
    : [];

  const openInCalculator = () => {
    trackEvent('examples: opened a synthetic-patient in the calculator');
    handoff.set(p); go('calculator');
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">Example synthetic-patients</h1>
      <p className="mt-2 max-w-3xl text-sm text-neutral-600">
        Each page below is the CALM dashboard for one synthetic-patient: the risk score
        every 3 months, which labs pushed it up or down, and the labs
        themselves. <strong className="text-neutral-800">These are
        synthetic-patients.</strong> Their labs were generated to show common courses of
        smoldering myeloma and then scored by the real CALM model; their
        outcomes are part of the simulation.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-6">
        {pats.map(x => (
          <a key={x.id} href={`#/examples/${x.id}`}
            aria-current={x.id === p.id ? 'true' : undefined}
            className={`rounded-lg border bg-white p-3 text-left transition-shadow hover:shadow-sm ${
              x.id === p.id ? 'border-accent ring-1 ring-accent' : 'border-neutral-200'}`}>
            <p className="text-[13px] font-semibold leading-snug text-neutral-800">{x.title}</p>
            <p className="mt-1 text-[11px] text-neutral-500">
              Mayo {MAYO_LABEL[x.mayo].toLowerCase()}
              {x.bmpc === null ? ' · blood only' : ''}
            </p>
            <ZoneStrip p={x} className="mt-2" />
            <p className="mt-1.5 text-[11px] text-neutral-500">{outcomeText(x)}</p>
          </a>
        ))}
      </div>

      <section className="mt-8 rounded-xl border border-neutral-200 bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{p.title}</h2>
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
              <span className="rounded-full bg-neutral-800 px-2 py-0.5 text-white">Synthetic-patient</span>
              {p.arm === 'calm' && (
                <span className="rounded-full bg-neutral-100 px-2 py-0.5">
                  Mayo 20/2/20 at diagnosis: {MAYO_LABEL[p.mayo].toLowerCase()}
                </span>
              )}
              <span className="rounded-full bg-neutral-100 px-2 py-0.5">
                {p.bmpc !== null ? `Bone marrow plasma cells ${p.bmpc}%`
                  : 'No bone marrow result'}
              </span>
              <span className="rounded-full bg-neutral-100 px-2 py-0.5">
                Model: {ARM_LABEL[p.arm]}
              </span>
              <span className={`rounded-full px-2 py-0.5 ${p.outcome.progressed
                ? 'bg-red-50 text-red-800' : 'bg-neutral-100'}`}>
                {outcomeText(p)}
              </span>
            </div>
          </div>
          <button onClick={openInCalculator}
            className="rounded-md border border-accent px-3 py-1.5 text-sm font-medium text-accent hover:bg-accent-soft">
            Edit these labs in the calculator →
          </button>
        </div>
        <p className="mt-3 max-w-3xl text-sm text-neutral-600">{p.story}</p>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="min-w-0">
            <RiskChart points={view.points} zones={ac.zones} xMax={view.xMax}
              event={{ months: view.endM, progressed: p.outcome.progressed }}
              heat={{ rows: p.heat_rows, values: p.python.map(r => r.attr) }}
              selected={sel} onSelect={setSel} />
            <div className="mt-1 sm:pl-[104px]"><HeatLegend /></div>
          </div>

          {l && (
            <aside className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-sm">
              <div className="flex items-center justify-between">
                <p className="text-xs text-neutral-500">
                  Assessment at month {Math.round(l.day / DPM)}
                </p>
                <div className="flex gap-1">
                  <button aria-label="Previous assessment"
                    disabled={sel === 0}
                    onClick={() => setSel(Math.max(0, (sel ?? 0) - 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-md border border-neutral-300 bg-white text-lg leading-none hover:bg-neutral-50 disabled:opacity-40 sm:h-7 sm:w-7 sm:text-base">‹</button>
                  <button aria-label="Next assessment"
                    disabled={sel === p.python.length - 1}
                    onClick={() => setSel(Math.min(p.python.length - 1, (sel ?? 0) + 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-md border border-neutral-300 bg-white text-lg leading-none hover:bg-neutral-50 disabled:opacity-40 sm:h-7 sm:w-7 sm:text-base">›</button>
                </div>
              </div>
              <p className="mt-2 text-2xl font-bold" style={{ color: ZONE_COLOR[l.zone] }}>
                {l.zone}
              </p>
              <p className="text-neutral-700">
                2-year progression probability{' '}
                <strong>{(100 * l.p2yr).toFixed(0)}%</strong>
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Uses all {nVisits} visits up to this point. Calibrated score{' '}
                {l.cal.toFixed(2)}.
              </p>
              <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Largest contributions
              </p>
              <ul className="mt-1.5 space-y-1">
                {drivers.map(d => (
                  <li key={d.r} className="flex justify-between gap-2">
                    <span>{d.r}</span>
                    <span className={d.v >= 0 ? 'text-[#C4443C]' : 'text-[#2F5FA8]'}>
                      {d.v >= 0 ? 'raises' : 'lowers'} {Math.abs(d.v).toFixed(1)} SD
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[11px] text-neutral-500">
                Click any assessment on the chart to inspect it.
              </p>
            </aside>
          )}
        </div>

        <h3 className="mt-8 text-sm font-semibold">The six labs CALM reads</h3>
        <div className="mt-3">
          <LabPanels days={p.visits.days} values={view.values} xMax={view.xMax}
            eventMonths={p.outcome.progressed ? view.endM : undefined}
            cursorMonths={l ? l.day / DPM : null} />
        </div>
      </section>

      <section className="mt-8 grid gap-6 text-sm text-neutral-600 md:grid-cols-3">
        <div>
          <h3 className="font-semibold text-neutral-800">The risk trajectory</h3>
          <p className="mt-1">
            One dot every 3 months. Each dot is CALM's calibrated risk score using
            only the labs available on that day. The shaded bands are the risk
            zones; their boundaries are set so each zone's 2-year progression rate
            matches the corresponding Mayo 20/2/20 group at diagnosis.
          </p>
        </div>
        <div>
          <h3 className="font-semibold text-neutral-800">The heat map</h3>
          <p className="mt-1">
            Each column explains the dot above it: red labs pushed that score up,
            blue labs pulled it down. Contributions come from integrated gradients
            and are shown in units of their spread across the MSK cohort, so
            colors compare across synthetic-patients.
          </p>
        </div>
        <div>
          <h3 className="font-semibold text-neutral-800">The lab panels</h3>
          <p className="mt-1">
            The raw values CALM saw, in the units it was trained on. The shaded
            line marks the assessment selected above; a dashed red line marks
            progression.
          </p>
        </div>
      </section>
    </div>
  );
}
