/**
 * Client-side CALM runtime: loads one ONNX model per arm and the frozen
 * calibration/zone configuration. Everything runs in the browser; the model
 * files and the wasm runtime are served from this site, so no data leaves
 * the page.
 *
 * Each arm carries its own calibration (drift table, zone boundaries, Platt
 * map): CALM (with baseline bone marrow) and CALM-Blood are calibrated
 * separately, as in the manuscript.
 */
import * as ort from 'onnxruntime-web/wasm';
import { calculateFeatures, INPUT_SIZE, type VisitSeries } from './features';

export type Arm = 'calm' | 'calm_blood';
export type Zone = 'Low' | 'Intermediate' | 'High';
export const ARM_LABEL: Record<Arm, string> = {
  calm: 'CALM', calm_blood: 'CALM-Blood',
};

export interface ArmConfig {
  scaler_mean: number[]; scaler_scale: number[];
  use_static: boolean; use_mayo: boolean;
  static_mean?: number[]; static_scale?: number[];
  drift_table_days: Record<string, number>;
  reference_day: number;
  zones: { low: number; high: number };
  zone_2yr: { low: number; int: number; high: number };
  platt: { a: number; b: number };
}
export interface CalmConfig {
  input_size: number;
  assessment_interval_days: number;
  model_version: string;
  markers: string[];
  plausible_ranges: Record<string, [number, number]>;
  /** cohort SD of grouped attributions (the Fig. 3 heat-map unit) */
  attr_sd: number;
  /** integrated-gradients path: captum's Gauss-Legendre points on [0, 1] */
  ig_alphas: number[];
  ig_weights: number[];
  /** heat-map rows: label and the model channels summed into it */
  heat_rows: [string, number[]][];
  arms: Record<Arm, ArmConfig>;
}

/** URL of a file served from the site's public folder. */
export const asset = (path: string) => new URL(path, document.baseURI).href;

ort.env.wasm.wasmPaths = asset('ort/');
// single-threaded: static hosts (GitHub Pages) can't send the
// cross-origin-isolation headers multi-threaded wasm needs
ort.env.wasm.numThreads = 1;

let configP: Promise<CalmConfig> | null = null;
const sessionP: Partial<Record<string, Promise<ort.InferenceSession>>> = {};

export function loadConfig(): Promise<CalmConfig> {
  configP ??= fetch(asset('model/config.json')).then(r => {
    if (!r.ok) throw new Error('Model configuration not found (model/config.json).');
    return r.json();
  });
  return configP;
}

export const MODEL_UNAVAILABLE = 'The CALM model files could not be ' +
  'loaded. Reload the page to try again.';

/** One model file per arm (model/calm.onnx, model/calm_blood.onnx). Inside, it
 *  averages the five cross-validation networks, so its output is the
 *  validated ensemble score. A missing file (or a dev server's HTML
 *  fallback) gives MODEL_UNAVAILABLE rather than a runtime error. */
function loadSession(arm: Arm, kind: 'score' | 'attr' = 'score'):
  Promise<ort.InferenceSession> {
  const file = kind === 'score' ? `${arm}.onnx` : `${arm}_attr.onnx`;
  sessionP[file] ??= fetch(asset(`model/${file}`)).then(async r => {
    if (!r.ok || (r.headers.get('content-type') ?? '').includes('text/html'))
      throw new Error(MODEL_UNAVAILABLE);
    return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()),
      { executionProviders: ['wasm'] });
  });
  return sessionP[file]!;
}

/** Resolves once the arm's model file is loaded; rejects with
 *  MODEL_UNAVAILABLE when it cannot be. */
export const ensureModel = (arm: Arm) => loadSession(arm).then(() => undefined);

// onnxruntime-web sessions must not run concurrently; queue every call
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
}

/** The model inputs for one (truncated) visit history, in scaled units. */
function modelFeeds(
  cfg: CalmConfig, feats: number[][], days: number[], arm: Arm,
  bmpc: number | null, mayo: number,
): Record<string, ort.Tensor> {
  const ac = cfg.arms[arm];
  const T = feats.length;
  const x = new Float32Array(T * INPUT_SIZE);
  for (let t = 0; t < T; t++) {
    for (let j = 0; j < INPUT_SIZE; j++) {
      x[t * INPUT_SIZE + j] =
        (feats[t][j] - ac.scaler_mean[j]) / ac.scaler_scale[j];
    }
  }
  let staticVal = 0;
  if (ac.use_static && ac.static_mean && ac.static_scale) {
    staticVal = ((bmpc ?? 0) - ac.static_mean[0]) / ac.static_scale[0];
  }
  const feeds: Record<string, ort.Tensor> = {
    x: new ort.Tensor('float32', x, [1, T, INPUT_SIZE]),
    visit_days: new ort.Tensor('float32', Float32Array.from(days), [1, T]),
    static: new ort.Tensor('float32', Float32Array.from([staticVal]), [1, 1]),
    mayo: new ort.Tensor('int64', BigInt64Array.from([BigInt(mayo)]), [1]),
  };
  return feeds;
}

/** Ensemble-mean raw score for one (truncated) visit history. */
export function scoreRaw(
  feats: number[][], days: number[], arm: Arm,
  bmpc: number | null, mayo: number,
): Promise<number> {
  return serial(async () => {
    const cfg = await loadConfig();
    const feeds = modelFeeds(cfg, feats, days, arm, bmpc, mayo);
    const out = await (await loadSession(arm)).run(feeds);
    return (out.score.data as Float32Array)[0];
  });
}

/**
 * Lab contributions to one assessment's raw score: integrated gradients of
 * the same model from the cohort-average input (all zeros in scaled units),
 * summed over visits and over each lab's channels, in cohort-SD units. This is
 * how the example pages' heat maps were made (in Python, with captum); the
 * attribution file (model/<arm>_attr.onnx) holds the same model plus its
 * gradients and is loaded the first time it is needed.
 */
export function attributeRaw(
  feats: number[][], days: number[], arm: Arm,
  bmpc: number | null, mayo: number,
): Promise<number[]> {
  return serial(async () => {
    const cfg = await loadConfig();
    const feeds = modelFeeds(cfg, feats, days, arm, bmpc, mayo);
    const S = cfg.ig_alphas.length;
    feeds.alphas = new ort.Tensor('float32', Float32Array.from(cfg.ig_alphas), [S]);
    feeds.weights = new ort.Tensor('float32', Float32Array.from(cfg.ig_weights), [S]);
    const out = await (await loadSession(arm, 'attr')).run(feeds);
    const a = out.attr.data as Float32Array;          // visits x channels
    const perChannel = new Array<number>(INPUT_SIZE).fill(0);
    for (let t = 0; t < feats.length; t++)
      for (let j = 0; j < INPUT_SIZE; j++) perChannel[j] += a[t * INPUT_SIZE + j];
    return cfg.heat_rows.map(([, idx]) =>
      idx.reduce((sum, j) => sum + perChannel[j], 0) / cfg.attr_sd);
  });
}

/** Recenter a raw score against the cohort mean at the same landmark. */
export function calibrate(ac: ArmConfig, raw: number, lmDay: number): number {
  const keys = Object.keys(ac.drift_table_days).map(Number);
  let best = keys[0];
  for (const k of keys) {
    if (Math.abs(k - lmDay) < Math.abs(best - lmDay)) best = k;
  }
  return raw - ac.drift_table_days[String(best)]
    + ac.drift_table_days[String(ac.reference_day)];
}

export function zoneOf(ac: ArmConfig, cal: number): Zone {
  if (cal < ac.zones.low) return 'Low';
  if (cal < ac.zones.high) return 'Intermediate';
  return 'High';
}

export function prob2yr(ac: ArmConfig, cal: number): number {
  return 1 / (1 + Math.exp(-(ac.platt.a * cal + ac.platt.b)));
}

/** Mayo 20/2/20 group (0 low, 1 intermediate, 2 high) from first-visit
 *  M-spike (g/dL), involved/uninvolved FLC ratio and BMPC (%). */
export function mayo2020(mspike: number | null, ratio: number | null,
                         bmpc: number | null): number {
  let f = 0;
  if (mspike !== null && mspike > 2) f++;
  if (ratio !== null && ratio > 20) f++;
  if (bmpc !== null && bmpc > 20) f++;
  return f === 0 ? 0 : f === 1 ? 1 : 2;
}

export function mayoOf(series: VisitSeries, bmpc: number | null): number {
  const inv0 = series.values.involved[0];
  const uninv0 = series.values.uninvolved[0];
  const ratio0 = inv0 !== null && uninv0 !== null && uninv0 > 0
    ? inv0 / uninv0 : null;
  return mayo2020(series.values.total_spike[0], ratio0, bmpc);
}

export interface LandmarkResult {
  day: number; months: number; raw: number; calibrated: number;
  zone: Zone; p2yr: number; nVisits: number; lastLabDay: number;
}

function truncate(series: VisitSeries, keep: number[]): VisitSeries {
  return {
    days: keep.map(i => series.days[i]),
    values: Object.fromEntries(Object.entries(series.values).map(
      ([m, col]) => [m, keep.map(i => col[i])])) as VisitSeries['values'],
  };
}

export const armFor = (bmpc: number | null): Arm =>
  bmpc !== null ? 'calm' : 'calm_blood';

/**
 * Score every 90-day landmark for one patient (days since diagnosis).
 * A landmark needs at least two visits on or before it.
 *
 * Without `beforeDay` the grid runs to the most recent visit. With it (cohort
 * validation: the progression date, or the last visit for censored
 * patients) the grid runs up to but not including that day, carrying the
 * last labs forward past the final visit: the manuscript's rule
 * (calm/train.py score_patients), which the dynamic C-index depends on.
 */
export async function scoreTrajectory(
  series: VisitSeries, bmpc: number | null,
  opts: { arm?: Arm; beforeDay?: number; onLandmark?: () => void } = {},
): Promise<LandmarkResult[]> {
  const cfg = await loadConfig();
  const arm = opts.arm ?? armFor(bmpc);
  const ac = cfg.arms[arm];
  const mayo = mayoOf(series, bmpc);
  const grid = cfg.assessment_interval_days;
  const lastVisit = series.days[series.days.length - 1];
  const inGrid = (d: number) => opts.beforeDay !== undefined
    ? d < opts.beforeDay : d <= lastVisit + 1;
  const results: LandmarkResult[] = [];
  for (let d = grid; inGrid(d); d += grid) {
    const keep = series.days.map((v, i) => [v, i] as const)
      .filter(([v]) => v <= d).map(([, i]) => i);
    if (keep.length < 2) continue;
    const sub = truncate(series, keep);
    const raw = await scoreRaw(calculateFeatures(sub), sub.days, arm, bmpc,
      mayo);
    const cal = calibrate(ac, raw, d);
    results.push({
      day: d, months: d / 30.44, raw, calibrated: cal,
      zone: zoneOf(ac, cal), p2yr: prob2yr(ac, cal),
      nVisits: keep.length, lastLabDay: sub.days[sub.days.length - 1],
    });
    opts.onLandmark?.();
  }
  return results;
}

/** Heat-map columns for scored assessments (one per LandmarkResult), each
 *  from the visits on or before that assessment, as scoreTrajectory used. */
export async function attributeTrajectory(
  series: VisitSeries, bmpc: number | null, results: LandmarkResult[],
  opts: { arm?: Arm; cancelled?: () => boolean } = {},
): Promise<number[][]> {
  const arm = opts.arm ?? armFor(bmpc);
  const mayo = mayoOf(series, bmpc);
  const out: number[][] = [];
  for (const r of results) {
    // a newer score replaced these results: stop, so it isn't queued behind
    if (opts.cancelled?.()) throw new Error('cancelled');
    const keep = series.days.map((v, i) => [v, i] as const)
      .filter(([v]) => v <= r.day).map(([, i]) => i);
    const sub = truncate(series, keep);
    out.push(await attributeRaw(calculateFeatures(sub), sub.days, arm, bmpc, mayo));
  }
  return out;
}

/** Raw score on the whole (pre-event) history: the frozen per-patient score
 *  the manuscript's global C-index ranks. */
export async function scoreFullHistory(
  series: VisitSeries, bmpc: number | null, arm: Arm,
): Promise<number> {
  return scoreRaw(calculateFeatures(series), series.days, arm, bmpc,
    mayoOf(series, bmpc));
}
