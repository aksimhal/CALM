import type { Marker } from './features';
import type { Arm, Zone } from './model';
import { asset } from './model';

export interface ExampleLandmark {
  day: number; raw: number; raw_onnx: number; cal: number; zone: Zone;
  p2yr: number; attr: number[];
}
export interface ExamplePatient {
  id: string; title: string; story: string; arm: Arm;
  bmpc: number | null; mayo: number;
  outcome: { progressed: boolean; day: number };
  visits: { days: number[] } & Record<Marker, number[]>;
  heat_rows: string[];
  python: ExampleLandmark[];
}

let p: Promise<ExamplePatient[]> | null = null;
export function loadExamples(): Promise<ExamplePatient[]> {
  p ??= fetch(asset('examples/patients.json')).then(r => r.json());
  return p;
}

/** One-shot hand-off from an example page to the calculator. */
let pending: ExamplePatient | null = null;
export const handoff = {
  set(e: ExamplePatient) { pending = e; },
  take(): ExamplePatient | null { const e = pending; pending = null; return e; },
};
