// time-rules.test.ts · QA tables B-DUE, B-CONTEXT, B-LATE, B-TIME, B-CLOSE (test-cases.md 1.6–1.9, 1.16).
// Run under TZ=UTC (unit) and TZ=America/New_York (unit-ny): H-03.
import { describe, expect, it } from 'vitest';
import type { SgTimestamp } from '@/lib/sheets/adapter';
import { parseSgTimestamp, toSgTimestamp, type SgDate } from '@/lib/clock/sg-time';
import {
  bagExpired, boxListSince, closingDate, contextAt, daysOverdue, defaultCrewTab, dropPointDefault, dueOptions, isLate,
  isOverdue, pickInRange, remindedRecently, sessionExpiry, sessionValid, stampDue, watchFirst,
} from './time-rules';

const ms = (s: string) => {
  const v = parseSgTimestamp(s.includes('+') ? s : `${s}+08:00`);
  if (v === null) throw new Error(s);
  return v;
};
const ts = (s: string) => toSgTimestamp(ms(s)) as SgTimestamp;
const S = 1000;

describe('B-DUE: due dates (BR-06, US-BOR-08)', () => {
  it('Sat 7 Nov 19:30, Tonight → 2026-11-07T23:59:59+08:00', () => {
    expect(stampDue(ts('2026-11-07T19:30:00'), { kind: 'tonight' })).toEqual({ dueAt: '2026-11-07T23:59:59+08:00', context: 'weekend' });
  });
  it('Sat 23:59:58 saved 23:59:58, Tonight → Sat 23:59:59; not Late at 23:59:59, Late at Sun 00:00:00', () => {
    const r = stampDue(ts('2026-11-07T23:59:58'), { kind: 'tonight' });
    expect(r).toEqual({ dueAt: '2026-11-07T23:59:59+08:00', context: 'weekend' });
    const due = ms('2026-11-07T23:59:59');
    expect(isLate(due, ms('2026-11-07T23:59:59'))).toBe(false);
    expect(isLate(due, ms('2026-11-08T00:00:00'))).toBe(true);
  });
  it('S4 opened Sat 23:58, saved Sun 00:00:30, Tonight → the date of saving (AC4)', () => {
    expect(stampDue(ts('2026-11-08T00:00:30'), { kind: 'tonight' })).toMatchObject({ dueAt: '2026-11-08T23:59:59+08:00' });
  });
  it('Wed 11 Nov 10:00 picker range is Thu 12 Nov to Wed 25 Nov (from the server)', () => {
    const o = dueOptions(ms('2026-11-11T10:00:00'));
    expect([o.pickMin, o.pickMax]).toEqual(['2026-11-12', '2026-11-25']);
    expect(pickInRange('2026-11-11' as SgDate, ms('2026-11-11T10:00:00'))).toBe(false);
    expect(pickInRange('2026-11-26' as SgDate, ms('2026-11-11T10:00:00'))).toBe(false);
  });
  it.each([['2026-11-12', '2026-11-12T23:59:59+08:00'], ['2026-11-25', '2026-11-25T23:59:59+08:00']])(
    'Wed 11 Nov 10:00, pick %s → %s', (date, want) => {
      expect(stampDue(ts('2026-11-11T10:00:00'), { kind: 'date', date })).toMatchObject({ dueAt: want, context: 'weekday' });
    });
  it('Wed 11 Nov 10:00, forced 26 Nov (picker bypassed) → refused, nothing written (AC5)', () => {
    expect(stampDue(ts('2026-11-11T10:00:00'), { kind: 'date', date: '2026-11-26' })).toEqual({ error: 'due_stale' });
  });
  it('B-03: Wed 11 Nov 10:00, a picked same-day date is accepted and stored as tonight 23:59:59 (the picker offers only future dates)', () => {
    expect(stampDue(ts('2026-11-11T10:00:00'), { kind: 'date', date: '2026-11-11' })).toMatchObject({ dueAt: '2026-11-11T23:59:59+08:00' });
  });
  it('picked Sun 8 Nov at Sat 23:58, saved Sun 00:00:30 → accepted, 2026-11-08T23:59:59 (AC5 example)', () => {
    expect(stampDue(ts('2026-11-08T00:00:30'), { kind: 'date', date: '2026-11-08' })).toMatchObject({ dueAt: '2026-11-08T23:59:59+08:00' });
  });
  it('picked Sat 21 Nov (+14 at pick time) and saved Sun 8 Nov → accepted (+13 at save)', () => {
    expect(stampDue(ts('2026-11-08T00:00:30'), { kind: 'date', date: '2026-11-21' })).toMatchObject({ dueAt: '2026-11-21T23:59:59+08:00' });
  });
  it('picked Sun 8 Nov, saved Mon 9 Nov 00:00:30 → refused (due_stale)', () => {
    expect(stampDue(ts('2026-11-09T00:00:30'), { kind: 'date', date: '2026-11-08' })).toEqual({ error: 'due_stale' });
  });
  it.each(['2026-11-09T00:00:00', '2026-11-11T12:00:00', '2026-11-13T23:59:59'])('%s, Sunday chip → 2026-11-15T23:59:59', (at) => {
    expect(stampDue(ts(at), { kind: 'sunday' })).toMatchObject({ dueAt: '2026-11-15T23:59:59+08:00', context: 'weekday' });
    expect(dueOptions(ms(at)).sunday).toBe('2026-11-15T23:59:59+08:00');
  });
  it.each(['2026-11-07T10:00:00', '2026-11-08T10:00:00'])('%s (weekend): no Sunday chip, and a stale one is refused', (at) => {
    expect(dueOptions(ms(at)).sunday).toBeNull();
    expect(stampDue(ts(at), { kind: 'sunday' })).toEqual({ error: 'due_stale' });
  });
  it('Thu 24 Dec 10:00, the last date → 2027-01-07T23:59:59', () => {
    expect(dueOptions(ms('2026-12-24T10:00:00')).pickMax).toBe('2027-01-07');
    expect(stampDue(ts('2026-12-24T10:00:00'), { kind: 'date', date: '2027-01-07' })).toMatchObject({ dueAt: '2027-01-07T23:59:59+08:00' });
  });
  it('a malformed date is stale, never guessed', () => {
    expect(stampDue(ts('2026-11-11T10:00:00'), { kind: 'date', date: '2026-02-30' })).toEqual({ error: 'due_stale' });
    expect(stampDue(ts('2026-11-11T10:00:00'), { kind: 'date', date: '12/11/2026' })).toEqual({ error: 'due_stale' });
  });
});

describe('B-CONTEXT: weekend or weekday (BR-08)', () => {
  it.each([
    ['2026-11-06T23:59:59', 'weekday'], ['2026-11-07T00:00:00', 'weekend'], ['2026-11-08T23:59:59', 'weekend'],
    ['2026-11-09T00:00:00', 'weekday'], ['2026-12-25T12:00:00', 'weekday'],
  ])('%s SG → %s', (at, want) => {
    expect(contextAt(ms(at))).toBe(want);
  });
  it('the same instants given in UTC', () => {
    expect(contextAt(Date.UTC(2026, 10, 6, 15, 59, 59))).toBe('weekday');
    expect(contextAt(Date.UTC(2026, 10, 6, 16, 0, 0))).toBe('weekend');
    expect(contextAt(Date.UTC(2026, 10, 8, 15, 59, 59))).toBe('weekend');
    expect(contextAt(Date.UTC(2026, 10, 8, 16, 0, 0))).toBe('weekday');
  });
});

describe('B-LATE: Late, Overdue and days (BR-07), due Sat 7 Nov 23:59:59', () => {
  const due = ms('2026-11-07T23:59:59');
  it.each([
    ['2026-11-07T23:59:59', false, false, null],
    ['2026-11-08T00:00:00', true, false, null],
    ['2026-11-08T23:59:58', true, false, null],
    ['2026-11-08T23:59:59', true, true, 1],
    ['2026-11-09T09:00:00', true, true, 1],
    ['2026-11-09T23:59:59', true, true, 2],
  ] as const)('%s → late %s, overdue %s, days %s', (at, late, overdue, days) => {
    expect(isLate(due, ms(at))).toBe(late);
    expect(isOverdue(due, ms(at), false)).toBe(overdue);
    expect(daysOverdue(due, ms(at))).toBe(days);
  });
  it('a retired copy is never Overdue', () => {
    expect(isOverdue(due, ms('2026-11-10T00:00:00'), true)).toBe(false);
  });
});

describe('B-TIME: other time edges', () => {
  it.each([
    ['2026-11-07T05:59:59', 'box'], ['2026-11-07T21:59:59', 'shelf'], ['2026-11-07T06:00:00', 'shelf'],
    ['2026-11-07T22:00:00', 'box'], ['2026-11-08T00:00:00', 'box'],
  ])('drop point default at %s → %s (BR-16)', (at, want) => {
    expect(dropPointDefault(ms(at))).toBe(want);
  });
  it.each([
    ['2026-11-07T17:59:59', 'out'], ['2026-11-07T05:59:59', 'tonight'], ['2026-11-07T18:00:00', 'tonight'], ['2026-11-07T06:00:00', 'out'],
  ])('crew home tab at %s → %s (CRW-01 AC1)', (at, want) => {
    expect(defaultCrewTab(ms(at))).toBe(want);
  });
  it('watch how-to first under 3 h (BOR-04 AC5)', () => {
    const b = ms('2026-11-07T19:00:00');
    expect(watchFirst(b, b + (2 * 3600 + 59 * 60 + 59) * S)).toBe(true);
    expect(watchFirst(b, b + 3 * 3600 * S)).toBe(false);
  });
  it('bag: 60:00 kept, 60:01 cleared (BR-03)', () => {
    const c = ms('2026-11-07T19:00:00');
    expect(bagExpired(c, c + 3600 * S)).toBe(false);
    expect(bagExpired(c, c + 3601 * S)).toBe(true);
  });
  it('crew sign-in: 11:59:59 signed in, 12:00:00 PIN asked (CRW-01 AC4)', () => {
    const iat = ms('2026-11-07T19:00:00');
    const exp = sessionExpiry(iat);
    expect(sessionValid(exp, iat + (11 * 3600 + 59 * 60 + 59) * S)).toBe(true);
    expect(sessionValid(exp, iat + 12 * 3600 * S)).toBe(false);
  });
  it('reminder: 23:59:59 ago → "Send another?"; 24:00:00 ago → no prompt (CRW-06 AC3)', () => {
    const now = ms('2026-11-09T20:00:00');
    expect(remindedRecently(now - (23 * 3600 + 59 * 60 + 59) * S, now)).toBe(true);
    expect(remindedRecently(now - 24 * 3600 * S, now)).toBe(false);
    expect(remindedRecently(null, now)).toBe(false);
  });
  it('returns box list: yesterday 17:59:59 not listed, 18:00:00 listed (CRW-07 AC1)', () => {
    const since = boxListSince(ms('2026-11-08T09:00:00'));
    expect(since).toBe(ms('2026-11-07T18:00:00'));
    expect(ms('2026-11-07T17:59:59') >= since).toBe(false);
  });
});

describe('B-CLOSE: the closing date for Tonight (CRW-03 AC9, DEV-G2-03)', () => {
  it.each([
    ['2026-11-07T05:59:59', '2026-11-06', 'tonight'],
    ['2026-11-07T06:00:00', '2026-11-07', 'out'],
    ['2026-11-07T23:59:59', '2026-11-07', 'tonight'],
    ['2026-11-08T00:00:00', '2026-11-07', 'tonight'],
    ['2026-11-08T00:20:00', '2026-11-07', 'tonight'],
    ['2026-11-08T05:59:59', '2026-11-07', 'tonight'],
    ['2026-11-08T06:00:00', '2026-11-08', 'out'],
  ])('%s → closing date %s, default tab %s', (at, date, tab) => {
    expect(closingDate(ms(at))).toBe(date);
    expect(defaultCrewTab(ms(at))).toBe(tab);
  });
  it('Sat 7 Nov 22:00:00Z = Sun 8 Nov 06:00:00 SG → Sun 8 Nov', () => {
    expect(closingDate(Date.UTC(2026, 10, 7, 22, 0, 0))).toBe('2026-11-08');
  });
});
