import { describe, expect, it } from 'vitest';
import { needsOrder, parseDate, scanDates, toISO } from './dates';

const iso = (s: string, order?: 'mdy' | 'dmy') => {
  const t = parseDate(s, order);
  return Number.isFinite(t) ? toISO(t) : 'NaN';
};

describe('parseDate', () => {
  it('reads ISO dates the same way regardless of order', () => {
    expect(iso('2020-01-05')).toBe('2020-01-05');
    expect(iso('2020/1/5')).toBe('2020-01-05');
    expect(iso('2020.01.05', 'dmy')).toBe('2020-01-05');
  });

  it('ignores a time of day', () => {
    expect(iso('2020-01-05T23:30:00-05:00')).toBe('2020-01-05');
    expect(iso('2020-01-05 10:30')).toBe('2020-01-05');
    expect(iso('1/5/2020 10:30 AM', 'mdy')).toBe('2020-01-05');
  });

  it('reads month names in either position', () => {
    expect(iso('5 Jan 2020')).toBe('2020-01-05');
    expect(iso('5-Jan-2020')).toBe('2020-01-05');
    expect(iso('Jan 5, 2020')).toBe('2020-01-05');
    expect(iso('January 5 2020')).toBe('2020-01-05');
    expect(iso('5 Sept 2020')).toBe('2020-09-05');
  });

  it('needs an order for numeric dates', () => {
    expect(iso('03/04/2020')).toBe('NaN');
    expect(iso('03/04/2020', 'mdy')).toBe('2020-03-04');
    expect(iso('03/04/2020', 'dmy')).toBe('2020-04-03');
    expect(iso('04/04/2020')).toBe('2020-04-04');   // both readings agree
    expect(iso('13-01-2020', 'dmy')).toBe('2020-01-13');
  });

  it('rejects impossible dates, two-digit years and junk', () => {
    expect(iso('2020-02-30')).toBe('NaN');
    expect(iso('13/01/2020', 'mdy')).toBe('NaN');
    expect(iso('1/5/20', 'mdy')).toBe('NaN');
    expect(iso('43835')).toBe('NaN');               // Excel serial number
    expect(iso('')).toBe('NaN');
    expect(iso('pending')).toBe('NaN');
  });

  it('gives whole days between dates', () => {
    const a = parseDate('2020-03-07'), b = parseDate('03/09/2020', 'mdy');
    expect((b - a) / 86_400_000).toBe(2);           // across the US DST change
  });
});

describe('scanDates', () => {
  it('needs nothing for ISO files', () => {
    const s = scanDates(['2020-01-05', '2021-12-31', '']);
    expect(s).toMatchObject({ total: 2, numeric: 0, forced: null, conflict: false });
    expect(needsOrder(s)).toBe(false);
  });

  it('detects day-first and month-first files from values above 12', () => {
    expect(scanDates(['03/04/2020', '13/04/2020']).forced).toBe('dmy');
    expect(scanDates(['03/04/2020', '04/13/2020']).forced).toBe('mdy');
  });

  it('asks when every numeric date could be read either way', () => {
    const s = scanDates(['03/04/2020', '05/06/2021']);
    expect(needsOrder(s)).toBe(true);
    expect(s.ambiguousExample).toBe('03/04/2020');
  });

  it('flags files that mix the two orders', () => {
    const s = scanDates(['13/01/2020', '01/13/2020']);
    expect(s.conflict).toBe(true);
    expect(s.forced).toBe(null);
    expect(needsOrder(s)).toBe(false);
  });
});
