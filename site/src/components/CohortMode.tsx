import { useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import type { Marker, VisitSeries } from '../lib/features';
import {
  ARM_LABEL, asset, ensureModel, loadConfig, mayoOf, scoreFullHistory, scoreTrajectory,
  type Arm, type LandmarkResult, type Zone,
} from '../lib/model';
import {
  antoliniC, harrellC, kmCurve, kmRateAt, pairedBootstrap, type Estimate,
  type KMPoint,
} from '../lib/metrics';
import { LAB_LABEL, LAB_ORDER, TYPICAL, UNIT_OPTIONS } from '../lib/labs';
import { ZONE_COLOR } from '../lib/colors';
import { useWidth } from '../lib/useWidth';
import { needsOrder, parseDate, scanDates, type DateOrder } from '../lib/dates';
import DateOrderChoice from './DateOrderChoice';

type RawRow = Record<string, string>;
const DAY = 86400e3;
const GRID = 90;
const ZONES: Zone[] = ['Low', 'Intermediate', 'High'];

const FIELDS: { key: string; label: string; required: boolean;
  aliases: string[] }[] = [
  { key: 'pid', label: 'Patient ID', required: true,
    aliases: ['patientid', 'pid', 'subjectid', 'mrn', 'participantid', 'id'] },
  { key: 'dx', label: 'SMM diagnosis date', required: true,
    aliases: ['diagnosisdate', 'diagndatesmm', 'dxdate', 'smmdiagnosisdate'] },
  { key: 'date', label: 'Visit (lab) date', required: true,
    aliases: ['visitdate', 'performeddte', 'labdate', 'date'] },
  { key: 'involved', label: 'Involved FLC', required: true,
    aliases: ['involvedflcmgdl', 'involvedflc', 'involved', 'iflc'] },
  { key: 'uninvolved', label: 'Uninvolved FLC', required: true,
    aliases: ['uninvolvedflcmgdl', 'uninvolvedflc', 'uninvolved', 'uflc'] },
  { key: 'total_spike', label: 'M-spike', required: true,
    aliases: ['mspikegdl', 'mspike', 'totalspike', 'mprotein'] },
  { key: 'Total Protein', label: 'Total protein', required: true,
    aliases: ['totalproteingdl', 'totalprotein', 'tp'] },
  { key: 'Albumin', label: 'Albumin', required: true,
    aliases: ['albumingdl', 'albumin', 'alb'] },
  { key: 'HGB', label: 'Hemoglobin', required: true,
    aliases: ['hemoglobingdl', 'hemoglobin', 'hgb', 'hb'] },
  { key: 'bmpc', label: 'BMPC % at diagnosis', required: false,
    aliases: ['bmpcpct', 'bmpc', 'bmpcsmm', 'bonemarrow', 'plasmacell'] },
  { key: 'event', label: 'Progressed (1/0)', required: false,
    aliases: ['progressed', 'event', 'progression', 'status'] },
  { key: 'prog_date', label: 'Progression date', required: false,
    aliases: ['progressiondate', 'outcomedate', 'progressiondatecrab', 'eventdate'] },
];

interface Patient {
  pid: string; series: VisitSeries; bmpc: number | null;
  ed: number; ev: number;               // event/censor day from diagnosis
}
interface Scored extends Patient {
  landmarks: LandmarkResult[]; frozen: number; mayo: number;
}
interface Report {
  nRows: number; nPatients: number; dropBadDate: number; dropPreDx: number;
  dropRepeat: number; dropPostProg: number; exclFewVisits: number;
  exclShortFollowup: number; exclNoBmpc: number; exclBadOutcome: number;
}
interface Summary {
  arm: Arm; n: number; nEvents: number; hasOutcomes: boolean;
  c: Record<string, Estimate> | null;
  zoneRates: { months: number; rows: { zone: Zone; n: number; rate: number }[] }[];
  km6: { zone: Zone; pts: KMPoint[]; n: number }[] | null;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const DATE_FIELDS = ['dx', 'date', 'prog_date'] as const;

function DateCheck({ check, order, onOrder }: {
  check: {
    scan: ReturnType<typeof scanDates>; order: DateOrder | null;
    unreadable: number; examples: string[];
  };
  order: DateOrder | null;
  onOrder: (o: DateOrder) => void;
}) {
  const { scan } = check;
  const forcedText = scan.forced === 'dmy'
    ? `day first (DD/MM/YYYY): dates such as ${scan.dmyExample} can only be read that way`
    : `month first (MM/DD/YYYY): dates such as ${scan.mdyExample} can only be read that way`;
  return (
    <div className="mt-4 border-t border-neutral-100 pt-4 text-xs">
      <p className="font-semibold">Dates</p>
      {scan.conflict ? (
        <p className="mt-1 font-semibold text-red-700">
          This file mixes month-first dates (such as {scan.mdyExample}) with
          day-first dates (such as {scan.dmyExample}). Use one format
          throughout, ideally YYYY-MM-DD, and load the file again.
        </p>
      ) : needsOrder(scan) ? (
        <div className="mt-1.5 rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900">
          <p>
            Dates such as <strong>{scan.ambiguousExample}</strong> can be read
            two ways. Which order does this file use?
          </p>
          <div className="mt-2">
            <DateOrderChoice example={scan.ambiguousExample!} value={order} onChange={onOrder} />
          </div>
        </div>
      ) : (
        <p className="mt-1 text-neutral-500">
          {scan.forced ? `Read as ${forcedText}.` : 'Read as written.'}
        </p>
      )}
      {check.unreadable > 0 && (
        <p className="mt-1.5 font-semibold text-red-700">
          {check.unreadable} date value{check.unreadable > 1 ? 's' : ''} can't be
          read (for example {check.examples.map(e => `"${e}"`).join(', ')}).
          Rows with unreadable dates are skipped; YYYY-MM-DD always works.
        </p>
      )}
    </div>
  );
}

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
}

export default function CohortMode() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<RawRow[] | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [units, setUnits] = useState<Record<Marker, number>>(
    Object.fromEntries(LAB_ORDER.map(m => [m, 0])) as Record<Marker, number>);
  const [armChoice, setArmChoice] = useState<Arm>('calm');
  const [progress, setProgress] = useState<string | null>(null);
  const [scored, setScored] = useState<Scored[] | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  // how to read numeric dates like 03/04/2020, when the file doesn't settle it
  const [dateOrder, setDateOrder] = useState<DateOrder | null>(null);
  const cancel = useRef(false);

  const ingest = (data: RawRow[], fields: string[], name: string) => {
    setRows(data);
    setColumns(fields);
    setFileName(name);
    setDateOrder(null);
    const auto: Record<string, string> = {};
    for (const f of FIELDS) {
      const hit = fields.find(c => f.aliases.includes(norm(c)))
        ?? fields.find(c => f.aliases.some(a => a.length > 3 && norm(c).includes(a)));
      if (hit && !Object.values(auto).includes(hit)) auto[f.key] = hit;
    }
    setMapping(auto);
    setArmChoice(auto.bmpc ? 'calm' : 'calm_blood');
    setScored(null); setSummary(null); setReport(null); setError(null);
  };

  const onFile = (f: File) => {
    Papa.parse<RawRow>(f, {
      header: true, skipEmptyLines: true,
      complete: res => ingest(res.data, res.meta.fields ?? [], f.name),
      error: err => setError(err.message),
    });
  };

  const val = (r: RawRow, m: Marker) => {
    const x = parseFloat(r[mapping[m]]);
    return Number.isFinite(x) ? x * UNIT_OPTIONS[m][units[m]].factor : null;
  };

  // per-marker data check after unit conversion
  const checks = useMemo(() => {
    if (!rows) return [];
    return LAB_ORDER.map(m => {
      if (!mapping[m]) return { m, med: NaN, flag: 'not mapped' };
      const v = rows.map(r => val(r, m)).filter((x): x is number => x !== null);
      const med = median(v);
      const [lo, hi] = TYPICAL[m];
      let flag = '';
      if (!v.length) flag = 'no numeric values';
      else if (med > hi * 5) flag = 'median far above typical: wrong units?';
      else if (med < lo / 5) flag = 'median far below typical: wrong units?';
      return { m, med, flag };
    });
  }, [rows, mapping, units]);

  // One date order for the whole file: forced by the data when a value can
  // only be read one way (13/01/2020), otherwise chosen by the user.
  const dateCheck = useMemo(() => {
    if (!rows) return null;
    const cols = DATE_FIELDS.map(k => mapping[k]).filter(Boolean);
    const all = rows.flatMap(r => cols.map(c => r[c]));
    const scan = scanDates(all);
    const order = scan.forced ?? dateOrder;
    const blocked = scan.conflict || (needsOrder(scan) && !dateOrder);
    let unreadable = 0;
    const examples: string[] = [];
    if (!blocked) {
      for (const v of all) {
        if (!v?.trim() || Number.isFinite(parseDate(v, order))) continue;
        unreadable++;
        if (examples.length < 3 && !examples.includes(v.trim())) examples.push(v.trim());
      }
    }
    return { scan, order, blocked, unreadable, examples };
  }, [rows, mapping.dx, mapping.date, mapping.prog_date, dateOrder]);

  const hasOutcomes = !!mapping.event;

  const build = (arm: Arm): { patients: Patient[]; rep: Report } => {
    const rep: Report = { nRows: rows!.length, nPatients: 0, dropBadDate: 0,
      dropPreDx: 0, dropRepeat: 0, dropPostProg: 0, exclFewVisits: 0,
      exclShortFollowup: 0, exclNoBmpc: 0, exclBadOutcome: 0 };
    const byPid = new Map<string, RawRow[]>();
    for (const r of rows!) {
      const pid = r[mapping.pid]?.trim();
      if (!pid) continue;
      if (!byPid.has(pid)) byPid.set(pid, []);
      byPid.get(pid)!.push(r);
    }
    rep.nPatients = byPid.size;
    const patients: Patient[] = [];
    const order = dateCheck?.order ?? null;
    for (const [pid, rs] of byPid) {
      const dx = parseDate(rs[0][mapping.dx], order);
      if (!Number.isFinite(dx)) { rep.dropBadDate += rs.length; continue; }
      let visits = rs.map(r => ({ t: parseDate(r[mapping.date], order), r }))
        .filter(v => {
          if (!Number.isFinite(v.t)) { rep.dropBadDate++; return false; }
          return true;
        })
        .map(v => ({ day: Math.round((v.t - dx) / DAY),
          vals: Object.fromEntries(LAB_ORDER.map(m => [m, val(v.r, m)])) as
            Record<Marker, number | null>, r: v.r }))
        .sort((a, b) => a.day - b.day);
      const before = visits.length;
      visits = visits.filter(v => v.day >= 0);
      rep.dropPreDx += before - visits.length;
      // collapse rows where none of the six labs changed (manuscript rule)
      visits = visits.filter((v, i) => {
        if (i === 0) return true;
        const p = visits[i - 1];
        const same = LAB_ORDER.every(m => v.vals[m] === p.vals[m]);
        if (same) rep.dropRepeat++;
        return !same;
      });
      // outcome
      let ev = 0, ed = NaN;
      if (hasOutcomes) {
        const e = parseFloat(rs[0][mapping.event]);
        if (e === 1) {
          const pd = parseDate(rs[0][mapping.prog_date], order);
          if (!Number.isFinite(pd)) { rep.exclBadOutcome++; continue; }
          ev = 1; ed = Math.round((pd - dx) / DAY);
          const n0 = visits.length;
          visits = visits.filter(v => v.day < ed);
          rep.dropPostProg += n0 - visits.length;
        } else if (e !== 0) { rep.exclBadOutcome++; continue; }
      }
      if (visits.length < 2) { rep.exclFewVisits++; continue; }
      if (!ev) ed = visits[visits.length - 1].day;
      if (hasOutcomes && ed < GRID) { rep.exclShortFollowup++; continue; }
      const b = mapping.bmpc ? parseFloat(rs[0][mapping.bmpc]) : NaN;
      const bmpc = Number.isFinite(b) ? b : null;
      if (arm === 'calm' && bmpc === null) { rep.exclNoBmpc++; continue; }
      patients.push({
        pid, bmpc: arm === 'calm' ? bmpc : null, ed, ev,
        series: {
          days: visits.map(v => v.day),
          values: Object.fromEntries(LAB_ORDER.map(m =>
            [m, visits.map(v => v.vals[m])])) as VisitSeries['values'],
        },
      });
    }
    return { patients, rep };
  };

  const run = async () => {
    if (!rows) return;
    setError(null); setSummary(null); setScored(null);
    for (const f of FIELDS) {
      if (f.required && !mapping[f.key]) {
        setError(`Choose a column for "${f.label}" first.`);
        return;
      }
    }
    if (hasOutcomes && !mapping.prog_date) {
      setError('A progression date column is needed when outcomes are mapped.');
      return;
    }
    if (armChoice === 'calm' && !mapping.bmpc) {
      setError('CALM needs a BMPC column. Map one, or choose CALM-Blood.');
      return;
    }
    if (dateCheck?.scan.conflict) {
      setError('The dates mix month-first and day-first formats; see "Dates" above.');
      return;
    }
    if (dateCheck?.blocked) {
      setError(`Choose how to read dates such as ${dateCheck.scan.ambiguousExample} (see "Dates" above).`);
      return;
    }
    cancel.current = false;
    try {
      await loadConfig();
      await ensureModel(armChoice);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return;
    }
    const { patients, rep } = build(armChoice);
    setReport(rep);
    const out: Scored[] = [];
    for (let i = 0; i < patients.length; i++) {
      if (cancel.current) { setProgress(null); return; }
      const p = patients[i];
      setProgress(`Scoring patient ${i + 1} of ${patients.length}…`);
      await new Promise(r => setTimeout(r));
      const landmarks = await scoreTrajectory(p.series, p.bmpc, {
        arm: armChoice, beforeDay: hasOutcomes ? p.ed : undefined });
      const frozen = await scoreFullHistory(p.series, p.bmpc, armChoice);
      out.push({ ...p, landmarks, frozen, mayo: mayoOf(p.series, p.bmpc) });
    }
    setScored(out);
    setSummary(await summarize(out, armChoice, hasOutcomes, setProgress));
    setProgress(null);
  };

  const downloadCsv = () => {
    if (!scored) return;
    const lines = ['patient_id,model,landmark_day,landmark_months,raw_score,calibrated_score,zone,p_progression_2yr'];
    for (const r of scored) {
      for (const l of r.landmarks) {
        lines.push([r.pid, ARM_LABEL[armChoice], l.day, l.months.toFixed(1),
          l.raw.toFixed(5), l.calibrated.toFixed(5), l.zone,
          l.p2yr.toFixed(4)].join(','));
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'calm_scores.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-semibold">1. Load a cohort</h2>
          <p className="mt-1 text-xs text-neutral-600">
            One row per lab visit (long format). The file is read in your browser
            and never uploaded.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="cursor-pointer rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white">
              Choose CSV file
              <input type="file" accept=".csv,text/csv" className="sr-only"
                onChange={e => e.target.files?.[0] && onFile(e.target.files[0])} />
            </label>
            <a href={asset('data/cohort_template.csv')} download
              className="text-xs text-accent underline underline-offset-2">
              Download the column template
            </a>
            {fileName && <span className="text-xs text-neutral-500">Loaded: {fileName} ({rows?.length} rows)</span>}
          </div>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-xs text-neutral-600">
          <p className="font-semibold text-neutral-800">Expected columns</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
            <li>patient ID, SMM diagnosis date, visit date</li>
            <li>the six labs (FLC in mg/dL or mg/L; others in g/dL or g/L)</li>
            <li>optional: bone marrow plasma cell % at diagnosis</li>
            <li>optional, for validation: progressed (1/0) and progression date</li>
            <li>
              dates as YYYY-MM-DD; MM/DD/YYYY, DD/MM/YYYY and 5 Jan 2020 also
              work, and you'll be asked if a file could be read either way
            </li>
          </ul>
          <p className="mt-1.5">
            As in the manuscript, follow-up for patients who did not progress
            ends at their last visit, and visits on or after a progression date
            are ignored.
          </p>
        </div>
      </div>

      {rows && (
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-semibold">2. Match columns and check units</h2>
          <div className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {FIELDS.map(f => {
              const m = f.key as Marker;
              const isLab = LAB_ORDER.includes(m);
              const chk = isLab ? checks.find(c => c.m === m) : null;
              return (
                <div key={f.key} className="text-xs">
                  <label className="text-neutral-600">
                    {f.label}{f.required ? '' : ' (optional)'}
                    <div className="mt-0.5 flex gap-1">
                      <select value={mapping[f.key] ?? ''}
                        onChange={e => setMapping(mp => ({ ...mp, [f.key]: e.target.value }))}
                        className="min-w-0 flex-1 rounded border border-neutral-300 px-1 py-1">
                        <option value="">(none)</option>
                        {columns.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                      {isLab && (
                        <select value={units[m]} aria-label={`${f.label} units`}
                          onChange={e => setUnits(u => ({ ...u, [m]: Number(e.target.value) }))}
                          className="rounded border border-neutral-300 px-1 py-1">
                          {UNIT_OPTIONS[m].map((u, i) => <option key={u.label} value={i}>{u.label}</option>)}
                        </select>
                      )}
                    </div>
                  </label>
                  {chk && Number.isFinite(chk.med) && (
                    <p className={`mt-0.5 ${chk.flag ? 'font-semibold text-red-700' : 'text-neutral-500'}`}>
                      median {+chk.med.toPrecision(3)} {UNIT_OPTIONS[m][0].label}
                      {chk.flag ? ` · ${chk.flag}` : ''}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {dateCheck && dateCheck.scan.total > 0 && (
            <DateCheck check={dateCheck} order={dateOrder} onOrder={o => { setDateOrder(o); setError(null); }} />
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-neutral-100 pt-4">
            <span className="text-xs font-semibold">3. Model</span>
            {(['calm', 'calm_blood'] as Arm[]).map(a => (
              <label key={a} className="flex items-center gap-1.5 text-xs">
                <input type="radio" name="arm" checked={armChoice === a}
                  onChange={() => setArmChoice(a)} />
                {ARM_LABEL[a]}
                <span className="text-neutral-500">
                  {a === 'calm' ? '(needs BMPC; patients without it are excluded)'
                    : '(blood only; ignores BMPC)'}
                </span>
              </label>
            ))}
            <div className="ml-auto flex gap-2">
              {progress && (
                <button onClick={() => { cancel.current = true; }}
                  className="rounded border border-neutral-300 px-3 py-1.5 text-xs">Cancel</button>
              )}
              <button onClick={run} disabled={!!progress}
                className="rounded bg-accent px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                {progress ?? 'Score cohort'}
              </button>
            </div>
          </div>
          {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
        </div>
      )}

      {report && scored && (
        <div className="rounded-xl border border-neutral-200 bg-white p-4 text-xs text-neutral-600">
          <h2 className="text-sm font-semibold text-neutral-900">Cohort</h2>
          <p className="mt-1">
            <strong className="text-neutral-900">{scored.length}</strong> of{' '}
            {report.nPatients} patients scored with {ARM_LABEL[armChoice]}
            {summary?.hasOutcomes && <>, <strong className="text-neutral-900">{summary.nEvents}</strong> progressed</>}.
          </p>
          <ul className="mt-1 list-disc pl-4">
            {report.exclFewVisits > 0 && <li>{report.exclFewVisits} excluded: fewer than 2 usable visits</li>}
            {report.exclShortFollowup > 0 && <li>{report.exclShortFollowup} excluded: follow-up under 90 days</li>}
            {report.exclNoBmpc > 0 && <li>{report.exclNoBmpc} excluded: no BMPC (CALM needs it; CALM-Blood does not)</li>}
            {report.exclBadOutcome > 0 && <li>{report.exclBadOutcome} excluded: outcome not 0/1, or progression without a date</li>}
            {report.dropPostProg > 0 && <li>{report.dropPostProg} visits on or after progression ignored</li>}
            {report.dropRepeat > 0 && <li>{report.dropRepeat} repeated rows (no lab changed) collapsed</li>}
            {report.dropPreDx > 0 && <li>{report.dropPreDx} visits before the diagnosis date ignored</li>}
            {report.dropBadDate > 0 && <li>{report.dropBadDate} rows with unreadable dates ignored</li>}
          </ul>
          <button onClick={downloadCsv}
            className="mt-3 rounded border border-neutral-300 px-3 py-1.5 text-xs hover:bg-neutral-50">
            Download scores (CSV)
          </button>
        </div>
      )}

      {summary?.hasOutcomes && summary.c && <Results s={summary} />}
      {summary && !summary.hasOutcomes && (
        <p className="text-xs text-neutral-500">
          No outcome columns mapped, so only scores are produced. Map
          "Progressed" and "Progression date" to compute C-indices and zone
          progression rates.
        </p>
      )}
    </div>
  );
}

async function summarize(rs: Scored[], arm: Arm, hasOutcomes: boolean,
  setProgress: (s: string | null) => void): Promise<Summary> {
  const n = rs.length;
  const ed = rs.map(r => r.ed), ev = rs.map(r => r.ev);
  const s: Summary = { arm, n, nEvents: ev.reduce((a, b) => a + b, 0),
    hasOutcomes, c: null, zoneRates: [], km6: null };
  if (!hasOutcomes || !s.nEvents) return s;

  const maxCol = Math.max(...ed.map(d => Math.floor(d / GRID)));
  const M = rs.map(r => {
    const row = new Array(maxCol).fill(NaN);
    for (const l of r.landmarks) row[l.day / GRID - 1] = l.raw;
    return row;
  });
  const frozen = rs.map(r => r.frozen);
  const fns: Record<string, (idx?: number[]) => number> = {
    'calm.global': idx => harrellC(frozen, ed, ev, idx),
    'calm.dynamic': idx => antoliniC(M, ed, ev, GRID, idx),
  };
  if (arm === 'calm') {
    const mayo = rs.map(r => r.mayo);
    const Mm = rs.map((r, i) => M[i].map((_, k) =>
      (k + 1) * GRID < r.ed ? mayo[i] : NaN));
    fns['mayo.global'] = idx => harrellC(mayo, ed, ev, idx);
    fns['mayo.dynamic'] = idx => antoliniC(Mm, ed, ev, GRID, idx);
  }
  s.c = await pairedBootstrap(fns, n, 500,
    d => setProgress(`Bootstrapping confidence intervals ${d}/500…`));

  // 2-year progression by zone at landmarks, from the landmark forward
  for (const months of [6, 12, 24, 36, 48]) {
    const day = months === 6 ? 180 : Math.round(months / 3) * GRID;
    const rows = ZONES.map(zone => {
      const mem = rs.filter(r => r.ed > day
        && r.landmarks.find(l => l.day === day)?.zone === zone);
      const t = mem.map(r => (r.ed - day) / 365.25);
      return { zone, n: mem.length,
        rate: mem.length ? kmRateAt(t, mem.map(r => r.ev), 2) : NaN };
    });
    if (rows.some(r => r.n)) s.zoneRates.push({ months, rows });
  }
  s.km6 = ZONES.map(zone => {
    const mem = rs.filter(r => r.ed > 180
      && r.landmarks.find(l => l.day === 180)?.zone === zone);
    return { zone, n: mem.length,
      pts: kmCurve(mem.map(r => (r.ed - 180) / 365.25), mem.map(r => r.ev)) };
  });
  return s;
}

const fmt = (e?: Estimate) => e && Number.isFinite(e.point)
  ? `${e.point.toFixed(3)} (${e.lo.toFixed(3)}-${e.hi.toFixed(3)})` : 'n/a';

function Results({ s }: { s: Summary }) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-semibold">Discrimination</h2>
          <table className="mt-3 w-full text-xs">
            <thead>
              <tr className="text-left text-neutral-500">
                <th className="pb-1 font-medium">Model</th>
                <th className="pb-1 font-medium">Global C-index</th>
                <th className="pb-1 font-medium">Dynamic C-index</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-neutral-100">
                <td className="py-1.5 font-semibold">{ARM_LABEL[s.arm]}</td>
                <td>{fmt(s.c!['calm.global'])}</td>
                <td>{fmt(s.c!['calm.dynamic'])}</td>
              </tr>
              {s.c!['mayo.global'] && (
                <tr className="border-t border-neutral-100">
                  <td className="py-1.5">Mayo 20/2/20*</td>
                  <td>{fmt(s.c!['mayo.global'])}</td>
                  <td>{fmt(s.c!['mayo.dynamic'])}</td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">
            <strong>Global C</strong>: does the patient who progresses sooner
            get the higher score, using each patient's score on their full
            history? <strong>Dynamic C</strong>: at each progression, does the
            progressing patient score higher than everyone still at risk, all
            scored at that same 3-month assessment? 95% CIs from 500 paired
            patient-level bootstrap resamples, as in the manuscript.
            {s.c!['mayo.global'] && ' *Mayo 20/2/20 computed from first-visit M-spike, FLC ratio and BMPC.'}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-semibold">2-year progression by zone</h2>
          <table className="mt-3 w-full text-xs">
            <thead>
              <tr className="text-left text-neutral-500">
                <th className="pb-1 font-medium">Assessment</th>
                {ZONES.map(z => (
                  <th key={z} className="pb-1 font-medium" style={{ color: ZONE_COLOR[z] }}>{z}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.zoneRates.map(r => (
                <tr key={r.months} className="border-t border-neutral-100">
                  <td className="py-1.5">Month {r.months}</td>
                  {r.rows.map(z => (
                    <td key={z.zone}>
                      {z.n ? `${(100 * z.rate).toFixed(0)}%` : 'n/a'}
                      <span className="text-neutral-400"> (n={z.n})</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-[11px] text-neutral-500">
            Kaplan-Meier progression within 2 years of each assessment, among
            patients still progression-free then, grouped by their zone at that
            assessment.
          </p>
        </div>
      </div>
      {s.km6 && (
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-semibold">Progression-free survival by zone at the 6-month assessment</h2>
          <KMChart curves={s.km6} />
        </div>
      )}
    </div>
  );
}

function KMChart({ curves }: { curves: { zone: Zone; pts: KMPoint[]; n: number }[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const W = Math.max(width, 260), H = 260;
  const ml = 44, mr = 110, mt = 10, mb = 36;
  const tMax = 7;
  const x = (t: number) => ml + (Math.min(t, tMax) / tMax) * (W - ml - mr);
  const y = (s: number) => mt + (1 - s) * (H - mt - mb);
  return (
    <div ref={ref}>
      <svg width={W} height={H} role="img" aria-label="Kaplan-Meier curves by zone">
        <line x1={ml} x2={ml} y1={mt} y2={H - mb} stroke="#333" />
        <line x1={ml} x2={W - mr} y1={H - mb} y2={H - mb} stroke="#333" />
        {[0, 0.25, 0.5, 0.75, 1].map(v => (
          <text key={v} x={ml - 6} y={y(v) + 4} fontSize={10.5} textAnchor="end" fill="#555">
            {Math.round(v * 100)}%
          </text>
        ))}
        {[0, 1, 2, 3, 4, 5, 6, 7].map(t => (
          <text key={t} x={x(t)} y={H - mb + 15} fontSize={10.5} textAnchor="middle" fill="#555">{t}</text>
        ))}
        <text x={(ml + W - mr) / 2} y={H - 4} fontSize={11} textAnchor="middle" fill="#333">
          Years after the 6-month assessment
        </text>
        {curves.filter(c => c.n).map(c => {
          let d = `M${x(0)},${y(1)}`;
          let prev = 1;
          for (const p of c.pts.slice(1)) {
            if (p.t > tMax) break;
            d += `L${x(p.t)},${y(prev)}L${x(p.t)},${y(p.s)}`;
            prev = p.s;
          }
          d += `L${x(tMax)},${y(prev)}`;
          return (
            <g key={c.zone}>
              <path d={d} fill="none" stroke={ZONE_COLOR[c.zone]} strokeWidth={2} />
              <text x={W - mr + 6} y={y(prev) + 4} fontSize={11} fill={ZONE_COLOR[c.zone]} fontWeight={600}>
                {c.zone} (n={c.n})
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
