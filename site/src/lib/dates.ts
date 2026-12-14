/**
 * Strict, browser-independent date reading for uploaded and pasted data.
 *
 * `new Date(string)` is only consistent across browsers for YYYY-MM-DD; for
 * anything else Chrome, Safari and Firefox disagree, and every browser reads
 * 05/01/2020 as May 1 even when the file meant 5 January. So dates are parsed
 * here by hand:
 *
 *   - YYYY-MM-DD (also with / or . separators)       always readable
 *   - 5 Jan 2020, Jan 5, 2020, 5-January-2020        always readable
 *   - 03/04/2020 (also - or . separators)            needs an order: month
 *                                                    first or day first
 *   - a time of day after the date is ignored
 *   - two-digit years are rejected (the century is ambiguous)
 *
 * Every date becomes midnight UTC, so differences are whole days in every
 * time zone.
 */

export type DateOrder = 'mdy' | 'dmy';

export const DAY_MS = 86_400_000;

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

const MONTHS: Record<string, number> = { sept: 9 };
MONTH_NAMES.forEach((m, i) => {
  MONTHS[m.toLowerCase()] = i + 1;
  MONTHS[m.slice(0, 3).toLowerCase()] = i + 1;
});

type Tokens =
  | { kind: 'full'; y: number; m: number; d: number }     // unambiguous
  | { kind: 'numeric'; y: number; a: number; b: number }  // a/b/yyyy
  | null;

function tokenize(raw: string): Tokens {
  const s = raw.trim();
  if (!s) return null;
  // drop a time of day: "2020-01-05T10:30:00Z", "1/5/2020 10:30 AM"
  const datePart = s.split(/[T\s](?=\d{1,2}:\d{2})/)[0].trim();
  const parts = datePart.split(/[-/.,\s]+/).filter(Boolean);
  if (parts.length !== 3) return null;
  const isNum = (p: string) => /^\d{1,4}$/.test(p);
  const month = (p: string) => MONTHS[p.toLowerCase()];
  if (/^\d{4}$/.test(parts[0]) && isNum(parts[1]) && isNum(parts[2])) {
    return { kind: 'full', y: +parts[0], m: +parts[1], d: +parts[2] };
  }
  if (!/^\d{4}$/.test(parts[2])) return null;
  const y = +parts[2];
  if (isNum(parts[0]) && month(parts[1])) {
    return { kind: 'full', y, m: month(parts[1]), d: +parts[0] };
  }
  if (month(parts[0]) && isNum(parts[1])) {
    return { kind: 'full', y, m: month(parts[0]), d: +parts[1] };
  }
  if (isNum(parts[0]) && isNum(parts[1])) {
    return { kind: 'numeric', y, a: +parts[0], b: +parts[1] };
  }
  return null;
}

/** Midnight UTC for a real calendar date, else NaN (rejects e.g. Feb 30). */
function utc(y: number, m: number, d: number): number {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return NaN;
  const t = Date.UTC(y, m - 1, d);
  const dt = new Date(t);
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? t : NaN;
}

/** Parse one date to midnight UTC (ms). Numeric dates like 03/04/2020 need
 *  `order`; without it they are unreadable unless both readings agree. */
export function parseDate(s: string | undefined | null, order?: DateOrder | null): number {
  if (!s) return NaN;
  const t = tokenize(s);
  if (!t) return NaN;
  if (t.kind === 'full') return utc(t.y, t.m, t.d);
  if (!order) return t.a === t.b ? utc(t.y, t.a, t.b) : NaN;
  return order === 'mdy' ? utc(t.y, t.a, t.b) : utc(t.y, t.b, t.a);
}

/** YYYY-MM-DD for a UTC timestamp. */
export const toISO = (t: number): string => new Date(t).toISOString().slice(0, 10);

/** "March 4, 2020" style, for showing the two readings of an ambiguous date. */
export const longDate = (t: number): string => {
  const d = new Date(t);
  return `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
};

export interface DateScan {
  /** non-empty values seen */
  total: number;
  /** values in the numeric a/b/yyyy form, whose order matters */
  numeric: number;
  /** order the data itself forces (a value whose first or second number is above 12) */
  forced: DateOrder | null;
  /** some values only make sense month-first and others only day-first */
  conflict: boolean;
  /** examples for messages */
  ambiguousExample?: string;
  mdyExample?: string;
  dmyExample?: string;
}

/** Look at every date in a file (or paste) to decide how numeric dates must
 *  be read. One order applies to the whole file, never value by value. */
export function scanDates(values: Iterable<string | undefined | null>): DateScan {
  const out: DateScan = { total: 0, numeric: 0, forced: null, conflict: false };
  for (const v of values) {
    if (!v || !v.trim()) continue;
    out.total++;
    const t = tokenize(v);
    if (t?.kind !== 'numeric') continue;
    out.numeric++;
    if (t.a > 12 && t.b <= 12) out.dmyExample ??= v.trim();
    else if (t.b > 12 && t.a <= 12) out.mdyExample ??= v.trim();
    else if (t.a !== t.b) out.ambiguousExample ??= v.trim();
  }
  out.conflict = !!(out.mdyExample && out.dmyExample);
  out.forced = out.conflict ? null
    : out.dmyExample ? 'dmy' : out.mdyExample ? 'mdy' : null;
  return out;
}

/** True when numeric dates are present and nothing in the data fixes their order. */
export const needsOrder = (s: DateScan): boolean =>
  !s.conflict && !s.forced && !!s.ambiguousExample;
