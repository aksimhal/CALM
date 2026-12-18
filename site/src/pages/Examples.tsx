import { useEffect, useMemo, useState } from 'react';
import RiskChart, { HeatLegend } from '../components/RiskChart';
import LabPanels from '../components/LabPanels';
import Contributions from '../components/Contributions';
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
    return <div className="mx-auto max-w-6xl px-5 py-10 text-[15px] text-muted">Loading examples…</div>;
  }
  const ac = cfg.arms[p.arm];
  const l = sel !== null ? p.python[sel] : null;
  const nVisits = l ? p.visits.days.filter(d => d <= l.day).length : 0;

  const openInCalculator = () => {
    trackEvent('examples: opened a synthetic-patient in the calculator');
    handoff.set(p); go('calculator');
  };

  return (
    <div className="mx-auto max-w-6xl px-5 pt-10 pb-16 sm:pt-14">
      <h1 className="font-serif text-[38px] font-medium leading-[1.1] sm:text-[48px]">Example <span className="whitespace-nowrap">synthetic-patients</span></h1>
      <p className="mt-4 max-w-[720px] text-[17px] leading-[1.6] text-ink/90">
        Each page below is the CALM dashboard for one synthetic-patient: the risk score
        every 3 months, which labs pushed it up or down, and the labs
        themselves. <strong>These are
        synthetic-patients.</strong> Their labs were generated to show common courses of
        smoldering myeloma and then scored by the real CALM model; their
        outcomes are part of the simulation.
      </p>

      <p className="mt-8 font-serif text-[19px] italic text-ink/70">Choose a synthetic-patient</p>
      <nav aria-label="Example synthetic-patients"
        className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 md:grid-cols-3 lg:grid-cols-6">
        {pats.map(x => (
          <a key={x.id} href={`#/examples/${x.id}`}
            aria-current={x.id === p.id ? 'page' : undefined}
            className={`group block border-t-[3px] px-2.5 pt-2.5 pb-3 text-left transition-colors ${
              x.id === p.id ? 'border-accent bg-band' : 'border-rule hover:border-accent/50 hover:bg-band'}`}>
            <p className={`text-[15px] font-bold leading-snug ${x.id === p.id ? 'text-ink' : 'text-accent group-hover:underline'}`}>{x.title}</p>
            <p className="mt-1 text-[12.5px] text-muted">
              Mayo {MAYO_LABEL[x.mayo].toLowerCase()}
              {x.bmpc === null ? ' · blood only' : ''}
            </p>
            <ZoneStrip p={x} className="mt-2" />
            <p className="mt-1.5 text-[12.5px] text-muted">{outcomeText(x)}</p>
          </a>
        ))}
      </nav>

      <section className="mt-12 border-t border-rule pt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
          <h2 className="font-serif text-[30px] font-medium leading-tight sm:text-[34px]">{p.title}</h2>
          <button onClick={openInCalculator}
            className="rounded-[3px] border border-accent px-4 py-2 text-[15px] font-bold text-accent transition-colors hover:bg-accent hover:text-white">
            Edit these labs in the calculator ›
          </button>
        </div>
        <p className="mt-2 flex flex-wrap gap-x-2 text-[14px] text-muted">
          <span className="font-bold text-ink">Synthetic-patient</span>
          {p.arm === 'calm' && (
            <><span aria-hidden>·</span><span>Mayo 20/2/20 at diagnosis: {MAYO_LABEL[p.mayo].toLowerCase()}</span></>
          )}
          <span aria-hidden>·</span>
          <span>{p.bmpc !== null ? `Bone marrow plasma cells ${p.bmpc}%` : 'No bone marrow result'}</span>
          <span aria-hidden>·</span>
          <span>Model: {ARM_LABEL[p.arm]}</span>
          <span aria-hidden>·</span>
          <span className={p.outcome.progressed ? 'text-[#A8322B]' : ''}>{outcomeText(p)}</span>
        </p>
        <p className="mt-4 max-w-[720px] text-[17px] leading-[1.6]">{p.story}</p>

        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_270px]">
          <div className="min-w-0">
            <RiskChart points={view.points} zones={ac.zones} xMax={view.xMax}
              event={{ months: view.endM, progressed: p.outcome.progressed }}
              heat={{ rows: p.heat_rows, values: p.python.map(r => r.attr) }}
              selected={sel} onSelect={setSel} />
            <div className="mt-1 sm:pl-[104px]"><HeatLegend /></div>
          </div>

          {l && (
            <aside className="self-start bg-band p-5 text-[15px]">
              <div className="flex items-center justify-between">
                <p className="text-[14px] text-muted">
                  Assessment at month {Math.round(l.day / DPM)}
                </p>
                <div className="flex gap-1">
                  <button aria-label="Previous assessment"
                    disabled={sel === 0}
                    onClick={() => setSel(Math.max(0, (sel ?? 0) - 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-[3px] border border-[#CFCFCB] bg-white text-lg leading-none hover:border-ink/40 disabled:opacity-40 sm:h-8 sm:w-8 sm:text-base">‹</button>
                  <button aria-label="Next assessment"
                    disabled={sel === p.python.length - 1}
                    onClick={() => setSel(Math.min(p.python.length - 1, (sel ?? 0) + 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-[3px] border border-[#CFCFCB] bg-white text-lg leading-none hover:border-ink/40 disabled:opacity-40 sm:h-8 sm:w-8 sm:text-base">›</button>
                </div>
              </div>
              <p className="mt-2 font-serif text-[34px] font-medium leading-none" style={{ color: ZONE_COLOR[l.zone] }}>
                {l.zone}
              </p>
              <p className="mt-2">
                2-year progression probability{' '}
                <strong>{(100 * l.p2yr).toFixed(0)}%</strong>
              </p>
              <p className="mt-1 text-[13px] text-muted">
                Uses all {nVisits} visits up to this point. Calibrated score{' '}
                {l.cal.toFixed(2)}.
              </p>
              <p className="mt-5 border-t border-rule pt-3 text-[14px] font-bold">
                Largest contributions
              </p>
              <Contributions rows={p.heat_rows} values={l.attr} />
            </aside>
          )}
        </div>

        <h3 className="mt-12 font-serif text-[24px] font-medium">The six labs CALM reads</h3>
        <div className="mt-4">
          <LabPanels days={p.visits.days} values={view.values} xMax={view.xMax}
            eventMonths={p.outcome.progressed ? view.endM : undefined}
            cursorMonths={l ? l.day / DPM : null} />
        </div>
      </section>

      <section className="mt-14 grid gap-x-10 gap-y-6 text-[15px] leading-[1.6] text-ink/85 md:grid-cols-3">
        <div>
          <h3 className="border-t border-ink/80 pt-3 text-[16px] font-bold text-ink">The risk trajectory</h3>
          <p className="mt-1.5">
            One dot every 3 months. Each dot is CALM's calibrated risk score using
            only the labs available on that day. The shaded bands are the risk
            zones; their boundaries are set so each zone's 2-year progression rate
            matches the corresponding Mayo 20/2/20 group at diagnosis.
          </p>
        </div>
        <div>
          <h3 className="border-t border-ink/80 pt-3 text-[16px] font-bold text-ink">The heat map</h3>
          <p className="mt-1.5">
            Each column explains the dot above it: red labs pushed that score up,
            blue labs pulled it down. Contributions come from integrated gradients
            and are shown in units of their spread across the MSK cohort, so
            colors compare across synthetic-patients.
          </p>
        </div>
        <div>
          <h3 className="border-t border-ink/80 pt-3 text-[16px] font-bold text-ink">The lab panels</h3>
          <p className="mt-1.5">
            The raw values CALM saw, in the units it was trained on. The shaded
            line marks the assessment selected above; a dashed red line marks
            progression.
          </p>
        </div>
      </section>
    </div>
  );
}
