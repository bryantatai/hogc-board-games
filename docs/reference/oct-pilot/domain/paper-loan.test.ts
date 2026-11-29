// paper-loan.test.ts · US-IC-11 AC1 (a loan from the paper backup sheet: code, phone, borrowed date and time, due
// date; the same rules as US-BOR-09; borrowed_at as entered; the L-P series; name and CG when the number is new),
// T-08 (the app never issues L-P for its own loans; paper never takes an app number). AC2 (an open loan) is the core's
// fresh check (INT, recordPaperLoan).
import { describe, expect, it } from 'vitest';
import { parseSgTimestamp } from '@/lib/clock/sg-time';
import { nextPaperLoanId, paperLoanRequest } from './paper-loan';

const NOW = parseSgTimestamp('2026-11-09T10:00:00+08:00')!; // Monday morning, the IC back-filling Sunday's sheet
const base = { code: 'bg 7 a', phone: '9123 4567', borrowedDate: '2026-11-08', borrowedTime: '19:40', dueDate: '2026-11-08', known: true };

describe('paperLoanRequest', () => {
  it('a known number: borrowed_at as entered, due 23:59:59 on the due date, context from the borrowed time', () => {
    const r = paperLoanRequest(base, NOW);
    expect(r).toEqual({
      ok: true,
      req: { qrId: 'BG-007-A', phone: '91234567', borrowedAt: '2026-11-08T19:40:00+08:00', dueAt: '2026-11-08T23:59:59+08:00', context: 'weekend' },
    });
  });
  it('a new number needs name and CG (cleaned as BR-10); "Not in a CG yet" stores None', () => {
    expect(paperLoanRequest({ ...base, known: false }, NOW)).toEqual({ ok: false, errors: ['name', 'cg'] });
    const r = paperLoanRequest({ ...base, known: false, name: '  Alex Lim ', cg: '', cgNone: true }, NOW);
    expect(r.ok && r.req.newMember).toEqual({ name: 'Alex Lim', cg: 'None' });
  });
  it('CR-08: a CG code typed loosely is stored tidied ("cd-20" → "CD20")', () => {
    const r = paperLoanRequest({ ...base, known: false, name: 'Alex Lim', cg: 'cd-20' }, NOW);
    expect(r.ok && r.req.newMember).toEqual({ name: 'Alex Lim', cg: 'CD20' });
  });
  it.each([
    ['be5', false, 'BE5'], ['Be 5', false, 'BE5'], ['CD-20', false, 'CD20'], [' fl 3 ', false, 'FL3'], ['ZP05', false, 'ZP05'],
    ['gd2', false, 'GD2'], ['BW7', false, 'BW7'], ['Youth East', false, 'Youth East'], ['', true, 'None'],
  ])('CR-08 / B-12 table: the paper-loan member\'s CG %j (Not in a CG yet: %s) → %j', (cg, cgNone, stored) => {
    const r = paperLoanRequest({ ...base, known: false, name: 'Alex Lim', cg, cgNone }, NOW);
    expect(r.ok && r.req.newMember).toEqual({ name: 'Alex Lim', cg: stored });
  });
  it('CR-08: an empty CG (not ticked) is still the cg error', () => {
    expect(paperLoanRequest({ ...base, known: false, name: 'Alex Lim', cg: '  ' }, NOW)).toEqual({ ok: false, errors: ['cg'] });
  });
  it.each([
    [{ code: 'BG-12' }, 'code'],
    [{ phone: '1234' }, 'phone'],
    [{ borrowedDate: '2026-11-10' }, 'borrowed'], // in the future
    [{ borrowedTime: '25:00' }, 'borrowed'],
    [{ borrowedDate: '2026-08-01' }, 'borrowed'], // older than the 60-day back-fill window
    [{ dueDate: '2026-11-07' }, 'due'], // before the borrowed date
    [{ dueDate: '2026-11-30' }, 'due'], // more than 14 days after it (BOR-08 AC3 range, from the borrowed date)
  ])('%j → error %s', (patch, err) => {
    const r = paperLoanRequest({ ...base, ...patch }, NOW);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors).toContain(err);
  });
  it('a weekday evening is a weekday loan', () => {
    const r = paperLoanRequest({ ...base, borrowedDate: '2026-11-06', borrowedTime: '20:15', dueDate: '2026-11-08' }, NOW);
    expect(r.ok && [r.req.context, r.req.dueAt]).toEqual(['weekday', '2026-11-08T23:59:59+08:00']);
  });
});

describe('nextPaperLoanId (T-08: L-P + 4 digits, counted as a number)', () => {
  it.each([
    [[], 'L-P0001'],
    [['L-023147', 'L-P0009', 'L-P0010', 'L-P0002'], 'L-P0011'],
    [['L-P9999'], 'L-P10000'],
    [['L-P00x1', 'L-023147'], 'L-P0001'],
  ])('%j → %s', (ids, want) => expect(nextPaperLoanId(ids)).toBe(want));
});
