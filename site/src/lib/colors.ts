import type { Zone } from './model';

// manuscript figure palette (build_nm_panels.py)
export const CALM_TEAL = '#0F6B62';
export const ZONE_COLOR: Record<Zone, string> = {
  Low: '#2E8B78', Intermediate: '#D9A441', High: '#C4443C',
};
export const ZONE_BAND: Record<Zone, string> = {
  Low: '#E1EFEA', Intermediate: '#F8F0DF', High: '#F6E3E1',
};
export const ZONE_SHORT: Record<Zone, string> = {
  Low: 'Low', Intermediate: 'Int', High: 'High',
};

/** Diverging heat-map color for an attribution in cohort-SD units. */
export function attrColor(v: number, vmax = 3): string {
  const t = Math.max(-1, Math.min(1, v / vmax));
  const mid = [247, 247, 247];
  const end = t < 0 ? [47, 95, 168] : [196, 68, 60];
  const a = Math.abs(t);
  const c = mid.map((m, i) => Math.round(m + (end[i] - m) * a));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
