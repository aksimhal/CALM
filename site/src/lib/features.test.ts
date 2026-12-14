/**
 * Golden-parity test: the TypeScript feature port must reproduce the Python
 * feature matrices for the synthetic golden patients to 1e-4.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { calculateFeatures, MARKERS, type VisitSeries } from './features';

const goldens = JSON.parse(
  readFileSync(new URL('../../public/model/goldens.json', import.meta.url),
    'utf-8'));

describe('feature parity vs Python goldens', () => {
  for (const g of goldens) {
    it(g.label, () => {
      const series: VisitSeries = {
        days: g.visits.days,
        values: Object.fromEntries(
          MARKERS.map(m => [m, g.visits[m]])) as VisitSeries['values'],
      };
      const feats = calculateFeatures(series);
      expect(feats.length).toBe(g.features.length);
      for (let t = 0; t < feats.length; t++) {
        for (let j = 0; j < 29; j++) {
          expect(Math.abs(feats[t][j] - g.features[t][j]),
            `row ${t} col ${j}`).toBeLessThan(1e-4);
        }
      }
    });
  }
});
