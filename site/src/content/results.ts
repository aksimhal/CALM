/**
 * Every number the site quotes, in one place.
 *
 * Source: the manuscript's Results.
 * When the manuscript changes, change it here and nowhere else. Tag the site
 * version that matches each public manuscript version (preprint v1, ...).
 */
export const MANUSCRIPT_VERSION = 'manuscript draft, 11/28/2026';
export const MODEL_VERSION = 'CALM v1.0.0';

export const cohorts = {
  msk: {
    name: 'Memorial Sloan Kettering (development)',
    n: 408, diagnosed: '2002-2019', medianAge: 64, male: '56%',
    mayo: { low: '35%', int: '32%', high: '32%' },
    medianFollowupY: 6.6, progressed: '42%', medianTimeToProgY: 2.6,
    medianVisits: 18, visitsPerYear: 4.4,
  },
};

/** MSK out-of-fold C-indices. ci: 95% CI from 500 patient-level bootstrap
 *  resamples. The site reports MSK results only. */
export const discrimination = [
  { model: 'CALM', global: 0.828, globalCi: '0.799-0.859',
    dynamic: 0.827, dynamicCi: '0.790-0.860' },
  { model: 'CALM-Blood (no bone marrow)', global: 0.810, dynamic: 0.805 },
] as const;

export const comparators = {
  mskTdAuc24: { mean: 0.81, ci: '0.77-0.85' },
};

export const zones2yr = {
  msk: { high: '36-46%', int: '18-22%', low: '2-6%' },
};

export const deEscalation = {
  returnedToLow: '4.6% (95% CI 1.7-8.4)',
  neverEscalated: '4.6% (2.6-6.9)',
};

export const missedVisits = {
  allVisits: 0.822, threeRandomRemoved: 0.820, tenRandomRemoved: 0.780,
  tenRecentRemoved: 0.761,
  zoneChangeRandom: '5-13%', zoneChangeRecent: '16-28%',
};

export const reducedMonitoring = {
  lowAt6mo: 153, laterEscalated: 39, escalatedProgressors: 12,
  stayedLow: 114, stayedLowProgressed: 16,
  semiannualAfter2y: { onTime: 10, late: 2, missed: 0, fewerVisits: '32%' },
  annualAfter2y: { onTime: 10, late: 1, missed: 1 },
  annualAfter1y: { onTime: 9, late: 2, missed: 1 },
};

export const architecture = {
  layers: 2, dModel: 64, heads: 2, feedForward: 128, dropout: 0.3,
  paramsPerFold: '69,154', folds: 5, inputChannels: 29,
  candidateLabs: 36,
};
