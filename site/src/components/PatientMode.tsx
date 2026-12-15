import { useEffect, useMemo, useState } from 'react';
import { MARKERS, type Marker, type VisitSeries } from '../lib/features';
import {
  ARM_LABEL, armFor, loadConfig, mayoOf, scoreTrajectory, type CalmConfig,
  type LandmarkResult,
} from '../lib/model';
import { LAB_LABEL, LAB_ORDER, MAYO_LABEL, UNIT_OPTIONS } from '../lib/labs';
import { handoff, type ExamplePatient } from '../lib/examples';
import { ZONE_COLOR } from '../lib/colors';
import RiskChart from './RiskChart';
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
    try {
      setResults(await scoreTrajectory(series, bmValue));
      // which kind of input, never the values themselves
      trackEvent(source
        ? 'calculator: scored an unedited example synthetic-patient'
        : 'calculator: scored entered or edited values');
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
  const parity = useMemo(() => {
    if (!results || !source || source.python.length !== results.length) return null;
    return Math.max(...results.map((r, i) =>
      Math.abs(r.calibrated - source.python[i].cal)));
  }, [results, source]);

  const xMax = series && results?.length
    ? Math.ceil((Math.max(series.days.at(-1)!, last!.day) / 30.44 + 2) / 12) * 12
    : 12;

  return (
    // At xl the input column is just wide enough for the visits table (date +
    // six labs) to fit without sideways scrolling; the results take the rest.
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,52%)_minmax(0,1fr)]">
      <section className="min-w-0 space-y-4">
        <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Patient</h2>
            <a href="#/examples" className="text-xs text-accent underline underline-offset-2">
              Start from an example synthetic-patient
            </a>
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="min-w-40 flex-1 text-xs text-neutral-600">
              SMM diagnosis date
              <input type="date" value={dxDate}
                onChange={e => { setDxDate(e.target.value); setSource(null); }}
                className="mt-1 w-full rounded border border-neutral-300 px-2 py-1 text-sm" />
            </label>
            <label className="w-44 text-xs text-neutral-600">
              Bone marrow plasma cells, % <span className="text-neutral-400">(optional)</span>
              <input type="number" value={bmpc} placeholder="blank = blood only"
                onChange={e => { setBmpc(e.target.value); setSource(null); }}
                className="mt-1 w-full rounded border border-neutral-300 px-2 py-1 text-sm" />
            </label>
          </div>
          <p className="text-[11px] text-neutral-500">
            Model: <strong>{ARM_LABEL[arm]}</strong>
            {arm === 'calm' ? ' (uses the baseline marrow result)'
              : ' (no marrow result: the blood-only model)'}
            {mayo !== null && arm === 'calm' &&
              ` · Mayo 20/2/20 from first visit: ${MAYO_LABEL[mayo].toLowerCase()}`}
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4" onPaste={handlePaste}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Visits</h2>
            <span className="text-[11px] text-neutral-500">
              Paste rows from a spreadsheet: date, then the six labs in this order
            </span>
          </div>
          {pendingPaste && (
            <div className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <p>
                Pasted dates such as <strong>{pendingPaste.example}</strong> can
                be read two ways. Which order do they use?
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <DateOrderChoice example={pendingPaste.example} value={null}
                  onChange={o => applyPaste(pendingPaste.rows, o)} />
                <button type="button" onClick={() => setPendingPaste(null)}
                  className="px-1 text-neutral-600 underline underline-offset-2">
                  Cancel paste
                </button>
              </div>
            </div>
          )}
          <p className="mb-2 text-[11px] text-neutral-500 sm:hidden">
            Swipe the table sideways to see all six labs.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-neutral-500">
                  {/* on phones the date column stays put while the labs scroll */}
                  <th className="pb-1 pr-1.5 font-medium max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:bg-white">Date</th>
                  {LAB_ORDER.map(m => (
                    <th key={m} className="pb-1 pr-1 align-top font-medium">
                      <div className="text-[11px] leading-tight">{LAB_LABEL[m]}</div>
                      <select value={units[m]} aria-label={`${LAB_LABEL[m]} units`}
                        onChange={e => { setUnits(u => ({ ...u, [m]: Number(e.target.value) })); setSource(null); }}
                        className="mt-0.5 rounded border border-neutral-200 text-[11px] font-normal text-neutral-600 max-sm:py-1">
                        {UNIT_OPTIONS[m].map((u, i) =>
                          <option key={u.label} value={i}>{u.label}</option>)}
                      </select>
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td className="py-0.5 pr-1.5 max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:bg-white">
                      <input type="date" value={r.date} aria-label={`Visit ${i + 1} date`}
                        onChange={e => setCell(i, 'date', e.target.value)}
                        className="w-28 rounded border border-neutral-200 px-1 py-0.5 max-sm:w-32" />
                    </td>
                    {LAB_ORDER.map(m => (
                      <td key={m} className="py-0.5 pr-1">
                        <input value={r.vals[m]} inputMode="decimal"
                          aria-label={`Visit ${i + 1} ${LAB_LABEL[m]}`}
                          onChange={e => setCell(i, m, e.target.value)}
                          className="w-14 rounded border border-neutral-200 px-1 py-0.5 tabular-nums max-sm:w-[4.25rem] max-sm:py-1.5" />
                      </td>
                    ))}
                    <td>
                      <button aria-label={`Remove visit ${i + 1}`}
                        onClick={() => { setRows(rs => rs.filter((_, j) => j !== i)); setSource(null); }}
                        className="px-1 text-neutral-400 hover:text-red-600 max-sm:px-3 max-sm:py-2 max-sm:text-base">×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={() => setRows(rs => [...rs, emptyRow()])}
              className="rounded border border-neutral-300 px-2 py-1 text-xs hover:bg-neutral-50 max-sm:px-3 max-sm:py-2 max-sm:text-sm">
              + Add visit
            </button>
            <button onClick={() => { setRows([emptyRow(), emptyRow(), emptyRow()]); setResults(null); setSource(null); }}
              className="rounded border border-neutral-300 px-2 py-1 text-xs hover:bg-neutral-50 max-sm:px-3 max-sm:py-2 max-sm:text-sm">
              Clear
            </button>
            <button onClick={run} disabled={busy}
              className="ml-auto rounded bg-accent px-4 py-1 text-xs font-semibold text-white disabled:opacity-50 max-sm:py-2 max-sm:text-sm">
              {busy ? 'Scoring…' : 'Score patient'}
            </button>
          </div>
          {rangeWarnings.map(w => (
            <p key={w} className="mt-2 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
              ⚠ {w}
            </p>
          ))}
          {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
        </div>
      </section>

      <section className="min-w-0 space-y-4">
        {results && last && cfg && series ? (
          <>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-neutral-200 bg-white p-4">
                <p className="text-[11px] text-neutral-500">Current zone</p>
                <p className="text-xl font-bold" style={{ color: ZONE_COLOR[last.zone] }}>
                  {last.zone}
                </p>
                <p className="text-[11px] text-neutral-400">month {Math.round(last.months)}</p>
              </div>
              <div className="rounded-xl border border-neutral-200 bg-white p-4">
                <p className="text-[11px] text-neutral-500">2-year progression probability</p>
                <p className="text-xl font-bold">{(100 * last.p2yr).toFixed(0)}%</p>
              </div>
              <div className="rounded-xl border border-neutral-200 bg-white p-4">
                <p className="text-[11px] text-neutral-500">Assessments</p>
                <p className="text-xl font-bold">{results.length}</p>
                <p className="text-[11px] text-neutral-400">every 3 months</p>
              </div>
            </div>
            {staleDays > 90 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                ⚠ The latest assessment is {Math.round(staleDays)} days after the
                most recent lab. CALM still scores it from the last available
                labs, but estimates are most reliable with labs drawn within 3
                months.
              </p>
            )}
            <div className="rounded-xl border border-neutral-200 bg-white p-4">
              <h2 className="mb-1 text-sm font-semibold">Risk trajectory</h2>
              <RiskChart xMax={xMax} zones={cfg.arms[arm].zones}
                points={results.map(r => ({
                  months: r.months, cal: r.calibrated, zone: r.zone, p2yr: r.p2yr,
                }))} />
              {parity !== null && (
                <p className="mt-1 text-[11px] text-neutral-500">
                  Scored live in this browser. Matches the precomputed example
                  page to within {parity < 1e-4 ? '0.0001' : parity.toFixed(4)}.
                </p>
              )}
            </div>
            <div className="rounded-xl border border-neutral-200 bg-white p-4">
              <h2 className="mb-2 text-sm font-semibold">Labs (model units)</h2>
              <LabPanels days={series.days} values={series.values} xMax={xMax} />
            </div>
            <p className="text-[11px] text-neutral-500">
              The lab-contribution heat map is shown for example synthetic-patients only:
              it needs model gradients, which this in-browser version of CALM
              does not compute.
            </p>
          </>
        ) : (
          <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-white px-6 text-center text-sm text-neutral-500 sm:h-64">
            Enter a diagnosis date and at least two visits, then score.
            Or start from an example synthetic-patient and change their labs.
          </div>
        )}
      </section>
    </div>
  );
}
