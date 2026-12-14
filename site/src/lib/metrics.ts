/**
 * Validation metrics for cohort mode, computed in the browser with the same
 * definitions as the manuscript (calm/evaluate.py):
 *
 *  - global C (Harrell): one frozen score per patient, the raw score on the
 *    whole pre-event history, ranked against time from diagnosis
 *  - dynamic C (Antolini) on the 90-day grid: at each progression, the
 *    progressing patient's score at the last grid point before it, against
 *    every patient still at risk scored at that same grid point
 *  - paired patient-level bootstrap (every statistic on the same resamples)
 */

export function harrellC(scores: number[], times: number[], events: number[],
                         idx?: number[]): number {
  const ix = idx ?? scores.map((_, i) => i);
  let conc = 0, ties = 0, tot = 0;
  for (const a of ix) {
    if (events[a] !== 1 || !Number.isFinite(scores[a])) continue;
    for (const b of ix) {
      if (!(times[b] > times[a]) || !Number.isFinite(scores[b])) continue;
      if (scores[a] > scores[b]) conc++;
      else if (scores[a] === scores[b]) ties++;
      tot++;
    }
  }
  return tot ? (conc + 0.5 * ties) / tot : NaN;
}

/** M[i][k]: patient i's score at grid point (k+1)*grid days (NaN if none). */
export function antoliniC(M: number[][], eventDays: number[], events: number[],
                          grid: number, idx?: number[]): number {
  const ix = idx ?? eventDays.map((_, i) => i);
  let conc = 0, ties = 0, tot = 0;
  for (const a of ix) {
    if (events[a] !== 1) continue;
    const T = eventDays[a];
    const g = Math.floor(T / grid) * grid;
    if (g < grid) continue;
    const k = g / grid - 1;
    const si = M[a][k];
    if (si === undefined || !Number.isFinite(si)) continue;
    for (const b of ix) {
      if (!(eventDays[b] > T)) continue;
      const sj = M[b][k];
      if (sj === undefined || !Number.isFinite(sj)) continue;
      if (si > sj) conc++;
      else if (si === sj) ties++;
      tot++;
    }
  }
  return tot ? (conc + 0.5 * ties) / tot : NaN;
}

export interface Estimate { point: number; lo: number; hi: number; }

/** Paired bootstrap: every statistic evaluated on the same resamples. */
export async function pairedBootstrap(
  fns: Record<string, (idx?: number[]) => number>, n: number,
  nBoot = 500, onProgress?: (done: number) => void,
): Promise<Record<string, Estimate>> {
  let seed = 42;
  const rand = () => {           // mulberry32
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const boots: Record<string, number[]> = {};
  for (const k of Object.keys(fns)) boots[k] = [];
  for (let b = 0; b < nBoot; b++) {
    const idx = Array.from({ length: n }, () => Math.floor(rand() * n));
    for (const [k, fn] of Object.entries(fns)) boots[k].push(fn(idx));
    if (b % 25 === 24) {
      onProgress?.(b + 1);
      await new Promise(r => setTimeout(r));
    }
  }
  const out: Record<string, Estimate> = {};
  for (const [k, fn] of Object.entries(fns)) {
    const v = boots[k].filter(Number.isFinite).sort((a, b) => a - b);
    const q = (p: number) => v[Math.min(v.length - 1,
      Math.max(0, Math.round(p * (v.length - 1))))];
    out[k] = { point: fn(), lo: q(0.025), hi: q(0.975) };
  }
  return out;
}

export interface KMPoint { t: number; s: number; }

export function kmCurve(times: number[], events: number[]): KMPoint[] {
  const order = times.map((_, i) => i).sort((a, b) => times[a] - times[b]);
  let atRisk = order.length, s = 1;
  const pts: KMPoint[] = [{ t: 0, s: 1 }];
  let i = 0;
  while (i < order.length) {
    const t = times[order[i]];
    let d = 0, r = 0;
    while (i < order.length && times[order[i]] === t) {
      d += events[order[i]]; r++; i++;
    }
    if (d > 0) { s *= 1 - d / atRisk; pts.push({ t, s }); }
    atRisk -= r;
  }
  return pts;
}

/** Kaplan-Meier cumulative event probability at `horizon`. */
export function kmRateAt(times: number[], events: number[],
                         horizon: number): number {
  let s = 1;
  for (const p of kmCurve(times, events)) {
    if (p.t > horizon) break;
    s = p.s;
  }
  return 1 - s;
}
