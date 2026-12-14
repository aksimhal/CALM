import type { Marker } from './features';

/** Display order used across the site (matches the manuscript figures). */
export const LAB_ORDER: Marker[] = ['involved', 'uninvolved', 'total_spike',
  'Total Protein', 'Albumin', 'HGB'];

export const LAB_LABEL: Record<Marker, string> = {
  involved: 'Involved FLC', uninvolved: 'Uninvolved FLC',
  total_spike: 'M-spike', 'Total Protein': 'Total protein',
  Albumin: 'Albumin', HGB: 'Hemoglobin',
};

/** Model units (as trained): FLC mg/dL, everything else g/dL. */
export const MODEL_UNIT: Record<Marker, string> = {
  involved: 'mg/dL', uninvolved: 'mg/dL', total_spike: 'g/dL',
  'Total Protein': 'g/dL', Albumin: 'g/dL', HGB: 'g/dL',
};

/** Entry units and the factor converting each to model units. */
export const UNIT_OPTIONS: Record<Marker, { label: string; factor: number }[]> = {
  involved: [{ label: 'mg/dL', factor: 1 }, { label: 'mg/L', factor: 0.1 }],
  uninvolved: [{ label: 'mg/dL', factor: 1 }, { label: 'mg/L', factor: 0.1 }],
  total_spike: [{ label: 'g/dL', factor: 1 }, { label: 'g/L', factor: 0.1 }],
  'Total Protein': [{ label: 'g/dL', factor: 1 }, { label: 'g/L', factor: 0.1 }],
  Albumin: [{ label: 'g/dL', factor: 1 }, { label: 'g/L', factor: 0.1 }],
  HGB: [{ label: 'g/dL', factor: 1 }, { label: 'g/L', factor: 0.1 }],
};

/** Typical SMM values in model units, used to flag likely unit mix-ups. */
export const TYPICAL: Record<Marker, [number, number]> = {
  involved: [0.5, 50], uninvolved: [0.2, 3], total_spike: [0.2, 3.5],
  'Total Protein': [5.5, 11], Albumin: [3, 5.2], HGB: [9, 17],
};

export const MAYO_LABEL = ['Low', 'Intermediate', 'High'];
