import { useEffect, useMemo, useRef, useState } from 'react';
import { MARKERS, type Marker, type VisitSeries } from '../lib/features';
import {
  ARM_LABEL, armFor, attributeTrajectory, loadConfig, mayoOf, scoreTrajectory,
  type CalmConfig,
  type LandmarkResult,
} from '../lib/model';
import { LAB_LABEL, LAB_ORDER, MAYO_LABEL, UNIT_OPTIONS } from '../lib/labs';
import { handoff, type ExamplePatient } from '../lib/examples';
import { ZONE_COLOR } from '../lib/colors';
import RiskChart, { HeatLegend } from './RiskChart';
import Contributions from './Contributions';
import LabPanels from './LabPanels';
import DateOrderChoice from './DateOrderChoice';
import {
  DAY_MS, needsOrder, parseDate, scanDates, toISO, type DateOrder,
} from '../lib/dates';
import { trackEvent } from '../lib/analytics';

/** `date` is always YYYY-MM-DD (from the date picker, or converted on paste)
 *  or empty. */
interface Row { date: string; vals: Record<Marker, string>; }

const emptyRow = (): Row => ({
  date: '', vals: Object.fromEntries(MARKERS.map(m => [m, ''])) as Row['vals'],
});
const EXAMPLE_DX = '2020-01-01';

export default function PatientMode() {
  const [cfg, setCfg] = useState<CalmConfig | null>(null);
  const [rows, setRows] = useState<Row[]>([emptyRow(), emptyRow(), emptyRow()]);
  const [dxDate, setDxDate] = useState('');
  const [bmpc, setBmpc] = useState('');
  const [units, setUnits] = useState<Record<Marker, number>>(
    Object.fromEntries(MARKERS.map(m => [m, 0])) as Record<Marker, number>);
  const [results, setResults] = useState<LandmarkResult[] | null>(null);
  // lab contributions and the inspected assessment, each tied to the results
  // they belong to, so a new score never shows a stale column or index
  const [attr, setAttr] =
    useState<{ res: LandmarkResult[]; values: number[][] | null } | null>(null);
  const [pick, setPick] = useState<{ res: LandmarkResult[]; i: number } | null>(null);
  const runId = useRef(0);
  const [source, setSource] = useState<ExamplePatient | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // pasted rows waiting for the user to say how to read dates like 03/04/2020
  const [pendingPaste, setPendingPaste] =
    useState<{ rows: Row[]; example: string } | null>(null);

  useEffect(() => {
    loadConfig().then(setCfg).catch(e => setError(String(e)));
    const ex = handoff.take();
    if (ex) loadPatient(ex);
  }, []);

  function loadPatient(ex: ExamplePatient) {
    const d0 = parseDate(EXAMPLE_DX);
    setDxDate(EXAMPLE_DX);
    setBmpc(ex.bmpc === null ? '' : String(ex.bmpc));
    setUnits(Object.fromEntries(MARKERS.map(m => [m, 0])) as Record<Marker, number>);
    setRows(ex.visits.days.map((day, i) => ({
      date: toISO(d0 + Math.round(day) * DAY_MS),
      vals: Object.fromEntries(
        MARKERS.map(m => [m, String(ex.visits[m][i])])) as Row['vals'],
    })));
    setSource(ex);
    setResults(null);
  }

  const handlePaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text.includes('\t') && !text.includes('\n')) return;
    e.preventDefault();
    const parsed = text.trim().split(/\r?\n/).map(line => {
      // spreadsheets paste tab-separated cells (so "Jan 5, 2020" stays whole);
      // plain CSV text falls back to commas
      const cells = (line.includes('\t') ? line.split('\t') : line.split(','))
        .map(c => c.trim());
      const r = emptyRow();
      r.date = cells[0] ?? '';
      LAB_ORDER.forEach((m, j) => { r.vals[m] = cells[j + 1] ?? ''; });
      return r;
    }).filter(r => /\d/.test(r.date));
    if (!parsed.length) return;
    const scan = scanDates(parsed.map(r => r.date));
    if (scan.conflict) {
      setError(`The pasted dates mix month-first (${scan.mdyExample}) and ` +
        `day-first (${scan.dmyExample}) formats. Paste dates in one format, ` +
        'ideally YYYY-MM-DD.');
      return;
    }
    if (needsOrder(scan)) {
      setPendingPaste({ rows: parsed, example: scan.ambiguousExample! });
      setError(null);
      return;
    }
    applyPaste(parsed, scan.forced);
  };

  /** Convert pasted dates to YYYY-MM-DD; unreadable ones are left blank for
   *  the date picker. */
  const applyPaste = (parsed: Row[], order: DateOrder | null) => {
    const bad: string[] = [];
    setRows(parsed.map(r => {
      const t = parseDate(r.date, order);
      if (Number.isFinite(t)) return { ...r, date: toISO(t) };
      bad.push(r.date);
      return { ...r, date: '' };
    }));
    setSource(null); setResults(null); setPendingPaste(null);
    trackEvent('calculator: pasted visits');
    setError(bad.length
      ? `${bad.length} pasted date${bad.length > 1 ? 's' : ''} could not be read ` +
        `(for example "${bad[0]}"). Fill ${bad.length > 1 ? 'them' : 'it'} in ` +
        'with the date picker.'
      : null);
  };

  const setCell = (i: number, field: 'date' | Marker, v: string) => {
    setSource(null);
    setRows(rs => rs.map((r, j) => j !== i ? r
      : field === 'date' ? { ...r, date: v }
        : { ...r, vals: { ...r.vals, [field]: v } }));
  };

  const bm = bmpc.trim() === '' ? null : parseFloat(bmpc);
  const bmValue = bm !== null && Number.isFinite(bm) ? bm : null;

  const series = useMemo((): VisitSeries | null => {
    const dx = parseDate(dxDate);
    if (!Number.isFinite(dx)) return null;
    const parsed = rows
      .filter(r => r.date)
      .map(r => ({
        day: Math.round((parseDate(r.date) - dx) / DAY_MS),
        vals: Object.fromEntries(MARKERS.map(m => {
          const raw = parseFloat(r.vals[m]);
          const f = UNIT_OPTIONS[m][units[m]].factor;
          return [m, Number.isFinite(raw) ? raw * f : null];
        })) as Record<Marker, number | null>,
      }))
      .filter(r => Number.isFinite(r.day) && r.day >= 0)
      .sort((a, b) => a.day - b.day);
    if (parsed.length < 2) return null;
    return {
      days: parsed.map(p => p.day),
      values: Object.fromEntries(MARKERS.map(m =>
        [m, parsed.map(p => p.vals[m])])) as VisitSeries['values'],
    };
  }, [rows, dxDate, units]);

  const rangeWarnings = useMemo(() => {
    if (!cfg || !series) return [];
    const out: string[] = [];
    for (const m of LAB_ORDER) {
      const [lo, hi] = cfg.plausible_ranges[m];
      const bad = series.values[m].filter(
        v => v !== null && (v < lo || v > hi)).length;
      if (bad) {
        out.push(`${LAB_LABEL[m]}: ${bad} value(s) outside ${lo}-${hi} ` +
          `${UNIT_OPTIONS[m][0].label} after unit conversion. Check the units.`);
      }
    }
    return out;
  }, [cfg, series]);

  const run = async () => {
    if (!series) {
      setError('Enter a diagnosis date and at least two dated visits on or after it.');
      return;
    }
    setBusy(true);
    setError(null);
    const id = ++runId.current;
    try {
      const res = await scoreTrajectory(series, bmValue);
      setResults(res);
      // which kind of input, never the values themselves
      trackEvent(source
        ? 'calculator: scored an unedited example synthetic-patient'
        : 'calculator: scored entered or edited values');
      // lab contributions: after the scores are on screen, so scoring stays
      // as fast as before (the attribution file loads on first use)
      attributeTrajectory(series, bmValue, res,
        { cancelled: () => runId.current !== id })
        .then(values => setAttr({ res, values }))
        .catch(() => { if (runId.current === id) setAttr({ res, values: null }); });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const arm = armFor(bmValue);
  const mayo = series ? mayoOf(series, bmValue) : null;
  const last = results?.at(-1);
  const staleDays = series && last ? last.day - last.lastLabDay : 0;

  const heatValues = results && attr?.res === results ? attr.values : null;
  const heat = cfg && heatValues
    ? { rows: cfg.heat_rows.map(([r]) => r), values: heatValues } : undefined;
  const attrPending = !!results && attr?.res !== results;
  const attrFailed = !!results && attr?.res === results && attr.values === null;
  const sel = results ? (pick?.res === results ? pick.i : results.length - 1) : null;
  const setSel = (i: number) => { if (results) setPick({ res: results, i }); };
  const selRes = results && sel !== null ? results[sel] : null;

  const xMax = series && results?.length
    ? Math.ceil((Math.max(series.days.at(-1)!, last!.day) / 30.44 + 2) / 12) * 12
    : 12;

  return (
    // At xl the input column is just wide enough for the visits table (date +
    // six labs) to fit without sideways scrolling; the results take the rest.
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,52%)_minmax(0,1fr)]">
      <section className="min-w-0 space-y-4">
        <div className="space-y-3 bg-band p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-[22px] font-medium">Patient</h2>
            <a href="#/examples" className="text-[13.5px] text-accent hover:underline">
              Start from an example synthetic-patient ›
            </a>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-40 flex-1 text-[13px] text-muted">
              SMM diagnosis date
              <input type="date" value={dxDate}
                onChange={e => { setDxDate(e.target.value); setSource(null); }}
                className="mt-1 w-full rounded-[3px] border border-[#CFCFCB] bg-white px-2 py-1.5 text-[15px] text-ink" />
            </label>
            <label className="w-56 text-[13px] text-muted">
              Bone marrow plasma cells, % <span className="text-muted/70">(optional)</span>
              <input type="number" value={bmpc} placeholder="blank = blood only"
                onChange={e => { setBmpc(e.target.value); setSource(null); }}
                className="mt-1 w-full rounded-[3px] border border-[#CFCFCB] bg-white px-2 py-1.5 text-[15px] text-ink" />
            </label>
          </div>
          <p className="text-[12.5px] text-muted">
            Model: <strong>{ARM_LABEL[arm]}</strong>
            {arm === 'calm' ? ' (uses the baseline marrow result)'
              : ' (no marrow result: the blood-only model)'}
            {mayo !== null && arm === 'calm' &&
              ` · Mayo 20/2/20 from first visit: ${MAYO_LABEL[mayo].toLowerCase()}`}
          </p>
        </div>

        <div className="bg-band p-4 sm:p-5" onPaste={handlePaste}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-[22px] font-medium">Visits</h2>
            <span className="text-[12.5px] text-muted">
              Paste rows from a spreadsheet: date, then the six labs in this order
            </span>
          </div>
          {pendingPaste && (
            <div className="mb-3 border-l-2 border-[#C9813F] bg-[#FDF4EC] p-3 text-[13px] text-[#6B3410]">
              <p>
                Pasted dates such as <strong>{pendingPaste.example}</strong> can
                be read two ways. Which order do they use?
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <DateOrderChoice example={pendingPaste.example} value={null}
                  onChange={o => applyPaste(pendingPaste.rows, o)} />
                <button type="button" onClick={() => setPendingPaste(null)}
                  className="px-1 text-accent hover:underline">
                  Cancel paste
                </button>
              </div>
            </div>
          )}
          <p className="mb-2 text-[12.5px] text-muted sm:hidden">
            Swipe the table sideways to see all six labs.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-muted">
                  {/* on phones the date column stays put while the labs scroll */}
                  <th className="pb-1.5 pr-1.5 align-bottom font-medium max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:bg-band">Date</th>
                  {LAB_ORDER.map(m => (
                    <th key={m} className="pb-1 pr-1 align-bottom font-medium">
                      <div className="text-[11px] leading-tight">{LAB_LABEL[m]}</div>
                      <span className="relative mt-0.5 inline-block">
                        <select value={units[m]} aria-label={`${LAB_LABEL[m]} units`}
                          onChange={e => { setUnits(u => ({ ...u, [m]: Number(e.target.value) })); setSource(null); }}
                          className="cursor-pointer appearance-none rounded-[3px] border border-[#B9B9B4] bg-white py-px pr-4 pl-1 text-[11.5px] font-normal text-ink hover:border-ink/60 max-sm:py-1 max-sm:pr-5">
                          {UNIT_OPTIONS[m].map((u, i) =>
                            <option key={u.label} value={i}>{u.label}</option>)}
                        </select>
                        <span aria-hidden className="pointer-events-none absolute top-1/2 right-1 -translate-y-1/2 text-[8px] text-ink/70">▼</span>
                      </span>
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td className="py-0.5 pr-1.5 max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:bg-band">
                      <input type="date" value={r.date} aria-label={`Visit ${i + 1} date`}
                        onChange={e => setCell(i, 'date', e.target.value)}
                        className="w-28 rounded-[3px] border border-[#D6D6D2] bg-white px-1 py-0.5 max-sm:w-32" />
                    </td>
                    {LAB_ORDER.map(m => (
                      <td key={m} className="py-0.5 pr-1">
                        <input value={r.vals[m]} inputMode="decimal"
                          aria-label={`Visit ${i + 1} ${LAB_LABEL[m]}`}
                          onChange={e => setCell(i, m, e.target.value)}
                          className="w-14 rounded-[3px] border border-[#D6D6D2] bg-white px-1 py-0.5 tabular-nums max-sm:w-[4.25rem] max-sm:py-1.5" />
                      </td>
                    ))}
                    <td>
                      <button aria-label={`Remove visit ${i + 1}`}
                        onClick={() => { setRows(rs => rs.filter((_, j) => j !== i)); setSource(null); }}
                        className="px-1 text-[16px] leading-none text-ink/60 hover:text-[#A8322B] max-sm:px-3 max-sm:py-2">×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => setRows(rs => [...rs, emptyRow()])}
              className="rounded-[3px] border border-[#CFCFCB] bg-white px-3 py-1.5 text-[14px] hover:border-ink/40 max-sm:py-2 max-sm:text-[15px]">
              + Add visit
            </button>
            <button onClick={() => { setRows([emptyRow(), emptyRow(), emptyRow()]); setResults(null); setSource(null); }}
              className="rounded-[3px] border border-[#CFCFCB] bg-white px-3 py-1.5 text-[14px] hover:border-ink/40 max-sm:py-2 max-sm:text-[15px]">
              Clear
            </button>
            <button onClick={run} disabled={busy}
              className="ml-auto rounded-[3px] bg-accent px-5 py-1.5 text-[14px] font-bold text-white hover:bg-[#1557AD] disabled:opacity-50 max-sm:py-2 max-sm:text-[15px]">
              {busy ? 'Scoring…' : 'Score patient'}
            </button>
          </div>
          {rangeWarnings.map(w => (
            <p key={w} className="mt-2 border-l-2 border-[#C9813F] bg-[#FDF4EC] px-2 py-1 text-[12.5px] text-[#6B3410]">
              ⚠ {w}
            </p>
          ))}
          {error && <p className="mt-2 text-[13px] text-[#A8322B]">{error}</p>}
        </div>
      </section>

      <section className="min-w-0 space-y-4">
        {results && last && cfg && series ? (
          <>
            <div className="grid grid-cols-2 gap-4 sm:gap-6">
              <div className="border-t border-ink/80 pt-3">
                <p className="text-[12.5px] text-muted">Current zone</p>
                <p className="mt-1 font-serif text-[30px] font-medium leading-none sm:text-[36px]" style={{ color: ZONE_COLOR[last.zone] }}>
                  {last.zone}
                </p>
                <p className="mt-1.5 text-[12.5px] text-muted">month {Math.round(last.months)}</p>
              </div>
              <div className="border-t border-ink/80 pt-3">
                <p className="text-[12.5px] text-muted">Assessments</p>
                <p className="mt-1 font-serif text-[30px] font-medium leading-none sm:text-[36px]">{results.length}</p>
                <p className="mt-1.5 text-[12.5px] text-muted">every 3 months</p>
              </div>
            </div>
            {staleDays > 90 && (
              <p className="border-l-2 border-[#C9813F] bg-[#FDF4EC] px-3 py-2 text-[13px] text-[#6B3410]">
                ⚠ The latest assessment is {Math.round(staleDays)} days after the
                most recent lab. CALM still scores it from the last available
                labs, but estimates are most reliable with labs drawn within 3
                months.
              </p>
            )}
            <div className="pt-2">
              <h2 className="mb-2 font-serif text-[22px] font-medium">Risk trajectory</h2>
              <RiskChart xMax={xMax} zones={cfg.arms[arm].zones}
                points={results.map(r => ({
                  months: r.months, cal: r.calibrated, zone: r.zone, p2yr: r.p2yr,
                }))}
                heat={heat} selected={heat ? sel : null} showProbability={false}
                onSelect={heat ? setSel : undefined} />
              {heat && <div className="mt-1"><HeatLegend /></div>}
              {attrPending && (
                <p className="mt-1 text-[12.5px] text-muted">Computing lab contributions…</p>
              )}
              {attrFailed && (
                <p className="mt-1 text-[12.5px] text-muted">
                  Lab contributions could not be computed. The scores above are
                  unaffected.
                </p>
              )}
            </div>
            {heat && selRes && sel !== null && (
              <div className="bg-band p-4 text-[15px] sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[14px] text-muted">
                    Assessment at month {Math.round(selRes.months)}
                    {' · '}<span style={{ color: ZONE_COLOR[selRes.zone] }}>{selRes.zone}</span>
                  </p>
                  <div className="flex shrink-0 gap-1">
                    <button aria-label="Previous assessment" disabled={sel === 0}
                      onClick={() => setSel(Math.max(0, sel - 1))}
                      className="flex h-9 w-9 items-center justify-center rounded-[3px] border border-[#CFCFCB] bg-white text-lg leading-none hover:border-ink/40 disabled:opacity-40 sm:h-8 sm:w-8 sm:text-base">‹</button>
                    <button aria-label="Next assessment" disabled={sel === results.length - 1}
                      onClick={() => setSel(Math.min(results.length - 1, sel + 1))}
                      className="flex h-9 w-9 items-center justify-center rounded-[3px] border border-[#CFCFCB] bg-white text-lg leading-none hover:border-ink/40 disabled:opacity-40 sm:h-8 sm:w-8 sm:text-base">›</button>
                  </div>
                </div>
                <p className="mt-3 text-[14px] font-bold">Largest contributions</p>
                <Contributions rows={heat.rows} values={heat.values[sel]} />
                <p className="mt-3 text-[12.5px] leading-snug text-muted">
                  Red labs pushed this assessment's score up and blue labs pulled
                  it down, measured from a cohort-average patient in units of
                  their spread across the MSK cohort (integrated gradients, as on
                  the example pages).
                </p>
              </div>
            )}
            <div className="border-t border-rule pt-5">
              <h2 className="mb-3 font-serif text-[22px] font-medium">Labs (model units)</h2>
              <LabPanels days={series.days} values={series.values} xMax={xMax} />
            </div>
          </>
        ) : (
          <div className="flex h-36 items-center justify-center border border-dashed border-[#CFCFCB] px-6 text-center text-[15px] text-muted sm:h-64">
            Enter a diagnosis date and at least two visits, then score.
            Or start from an example synthetic-patient and change their labs.
          </div>
        )}
      </section>
    </div>
  );
}
