/**
 * TypeScript port of the Python package's inputs (calm/features.py): 29 per
 * visit. Verified against Python goldens (public/model/goldens.json) in
 * features.test.ts; any change here must keep that test green.
 */

export const MARKERS = ['involved', 'uninvolved', 'Total Protein', 'HGB',
  'Albumin', 'total_spike'] as const;
export type Marker = typeof MARKERS[number];

const EPS = 0.01;
const RECENCY_MONTHS = 3.0;
const DAYS_PER_MONTH = 30.44;
export const INPUT_SIZE = 29;

export interface VisitSeries {
  days: number[];                     // days since diagnosis, ascending
  values: Record<Marker, (number | null)[]>;
}

function causalFfill(col: (number | null)[]): (number | null)[] {
  let last: number | null = null;
  return col.map(v => {
    if (v !== null && Number.isFinite(v)) { last = v; return v; }
    return last;
  });
}

/** Log level now minus the log level at the most recent visit at least
 *  RECENCY_MONTHS old; 0 before any visit is that old. Mirrors
 *  the change channel in calm/features.py. Only differences of `days` are used, so
 *  it does not matter whether they are measured from diagnosis or first visit. */
function recencyChange(vals: number[], days: number[]): number[] {
  const T = vals.length;
  const out = new Array(T).fill(0);
  const span = RECENCY_MONTHS * DAYS_PER_MONTH;
  for (let i = 0; i < T; i++) {
    let last = -1;
    for (let j = 0; j < T; j++) {
      if (days[j] <= days[i] - span) last = j;   // last qualifying, as numpy
    }
    if (last >= 0) out[i] = vals[i] - vals[last];
  }
  return out;
}

/** (T, 29) feature matrix; rows are visits, columns [7 levels | 7 delta |
 *  7 retreat | 7 three-month change | spike-present]. Prefix-stable and causal. */
export function calculateFeatures(series: VisitSeries): number[][] {
  const T = series.days.length;
  const logCols: (number | null)[][] = MARKERS.map(m =>
    series.values[m].map(v =>
      v === null || !Number.isFinite(v) ? null
        : Math.log(Math.max(v, 0) + EPS)));
  // ratio = log(involved+eps) - log(uninvolved+eps); null if either missing
  const ratio: (number | null)[] = [];
  for (let t = 0; t < T; t++) {
    const a = logCols[0][t], b = logCols[1][t];
    ratio.push(a !== null && b !== null ? a - b : null);
  }
  const levelCols = [...logCols, ratio].map(causalFfill)
    .map(col => col.map(v => (v === null ? 0 : v)));

  const nBase = Math.min(2, T);
  const baseline = levelCols.map(col =>
    col.slice(0, nBase).reduce((a, b) => a + b, 0) / nBase);

  const out: number[][] = [];
  const cummax = levelCols.map(() => -Infinity);
  const changes = levelCols.map(col => recencyChange(col, series.days));
  for (let t = 0; t < T; t++) {
    const row: number[] = [];
    for (let j = 0; j < 7; j++) row.push(levelCols[j][t]);                // c1
    for (let j = 0; j < 7; j++) row.push(levelCols[j][t] - baseline[j]);  // c2
    for (let j = 0; j < 7; j++) {                                          // c3
      cummax[j] = Math.max(cummax[j], levelCols[j][t]);
      row.push(levelCols[j][t] - cummax[j]);
    }
    for (let j = 0; j < 7; j++) row.push(changes[j][t]);                  // c4
    const spike = series.values.total_spike[t];
    row.push(spike !== null && Number.isFinite(spike) && spike > 0.05 ? 1 : 0);
    out.push(row);
  }
  return out;
}
