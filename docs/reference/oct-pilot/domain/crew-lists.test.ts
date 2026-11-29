// crew-lists.test.ts · the crew lists over a real fresh read (core + mock): CRW-02 AC1–AC4/AC8/AC9, CRW-03 AC1/AC4/AC7/AC9,
// CRW-04 AC1/AC9, CRW-05 AC1/AC2/AC4/AC8, CRW-06 AC6, CRW-07 AC1/AC3, IC-07 AC2 (retired never Late/Overdue).
import { describe, expect, it } from 'vitest';
import { F_ERASED_PHONE, F_OUT, F_TWO_OPEN_LOANS } from '@/lib/sheets/mock/fixtures';
import { parseSgTimestamp } from '@/lib/clock/sg-time';
import { makeServer } from '@/test-support/server-harness';
import { en } from '@/copy/en';
import { needsCheck, outNow, overdue, returnsBox, tonight, waText, waUrl } from './crew-lists';

const at = (s: string) => parseSgTimestamp(s)!;
async function data(fixture = F_OUT, clock?: string) {
  const s = makeServer({ fixture, ...(clock ? { clock } : {}) });
  return { s, d: await s.ctx.sheets.readCrewData() };
}

describe('Out now (CRW-02)', () => {
  it('AC1/AC2: every open loan, name and CG, earliest due first, ties to the earlier borrow then the title', async () => {
    const { d } = await data();
    const rows = outNow(d, at('2026-11-07T19:30:00+08:00'));
    expect(rows.map((r) => [r.qrId, r.borrower.kind === 'member' ? r.borrower.name : '-', r.status])).toEqual([
      ['BG-007-A', 'Mei Ling', null], ['BG-070-A', 'Jun Wei Tan', null], ['BG-012-A', 'Jun Wei Tan', null],
    ]);
  });
  it('UX-BF-11: a member whose CG is "None" (Kai) shows with no CG, never "Kai · None"', async () => {
    const loans = F_OUT.tabs.Loans!.map((row) => (row.includes('87654321') ? row.map((c) => (c === '87654321' ? '80000009' : c)) : row));
    const { d } = await data({ ...F_OUT, name: 'F-out-kai', tabs: { ...F_OUT.tabs, Loans: loans } });
    const kai = outNow(d, at('2026-11-07T19:30:00+08:00')).find((r) => r.qrId === 'BG-007-A')!;
    expect(kai.borrower).toEqual({ kind: 'member', name: 'Kai', cg: '' });
  });
  it('AC3: past due → late; 24 h past → overdue (words, not colour)', async () => {
    const { d } = await data();
    expect(outNow(d, at('2026-11-08T00:00:00+08:00'))[0]!.status).toBe('late');
    expect(outNow(d, at('2026-11-08T23:59:59+08:00'))[0]!.status).toBe('overdue');
  });
  it('AC8: a blanked phone → (removed); AC9: two open loans show once as two_loans', async () => {
    const e = await data(F_ERASED_PHONE);
    expect(outNow(e.d, at('2026-11-07T19:30:00+08:00')).find((r) => r.qrId === 'BG-007-A')).toMatchObject({ borrower: { kind: 'removed' }, row: 'removed_member' });
    const t = await data(F_TWO_OPEN_LOANS);
    const rows = outNow(t.d, at('2026-11-07T19:30:00+08:00')).filter((r) => r.qrId === 'BG-063-A');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'two_loans', row: 'two_loans' });
  });
});

describe('Tonight (CRW-03)', () => {
  it('AC1: due on the closing date, grouped by borrower; Sun 00:20 still counts Saturday (AC9); 06:00 moves on (AC7)', async () => {
    const { d } = await data();
    const t1 = tonight(d, at('2026-11-08T00:20:00+08:00'));
    expect([t1.closingDate, t1.count, t1.groups.length, t1.earlier.length]).toEqual(['2026-11-07', 3, 2, 0]);
    expect(t1.groups.map((g) => g.loans.map((l) => l.qrId))).toEqual([['BG-007-A'], ['BG-070-A', 'BG-012-A']]);
    expect(tonight(d, at('2026-11-08T05:59:59+08:00')).count).toBe(3);
    const t2 = tonight(d, at('2026-11-08T06:00:00+08:00'));
    expect([t2.closingDate, t2.count, t2.earlier.length]).toEqual(['2026-11-08', 0, 3]);
  });
});

describe('Overdue (CRW-05)', () => {
  it('AC1: listed from due + 24 h, not a second before; AC2: by person, whole days; AC4: not reminded first', async () => {
    const { d } = await data();
    expect(overdue(d, at('2026-11-08T23:59:58+08:00'))).toEqual([]);
    const p = overdue(d, at('2026-11-09T09:00:00+08:00'));
    expect(p.map((x) => [x.borrower.kind === 'member' ? x.borrower.name : '-', x.games.map((g) => [g.qrId, g.days])])).toEqual([
      ['Mei Ling', [['BG-007-A', 1]]], ['Jun Wei Tan', [['BG-070-A', 1], ['BG-012-A', 1]]],
    ]);
  });
  it('AC8: an erased borrower shows as removed (no phone to message)', async () => {
    const { d } = await data(F_ERASED_PHONE);
    const p = overdue(d, at('2026-11-09T09:00:00+08:00'));
    expect(p.find((x) => x.borrower.kind === 'removed')).toMatchObject({ phone: null });
  });
  it('CRW-06 AC6: the message greets the first name and lists the games; "there" without a name; wa.me link', () => {
    const tpl = { message: en['wa.message'], item: en['wa.game_item'], join: en['wa.game_join'], fallback: en['wa.first_fallback'] };
    const text = waText(tpl, 'Jun Wei Tan', [{ title: 'Avalon', copy: 'A', dueDate: 'Sat 7 Nov' }, { title: 'Codenames', copy: 'A', dueDate: 'Sat 7 Nov' }]);
    expect(text.startsWith('Hi Jun, ')).toBe(true);
    expect(text).toContain('Avalon (Copy A), due Sat 7 Nov; Codenames (Copy A), due Sat 7 Nov');
    expect(waText(tpl, null, []).startsWith('Hi there, ')).toBe(true);
    expect(waUrl('91234567' as never, 'Hi Jun')).toBe('https://wa.me/6591234567?text=Hi%20Jun');
  });
});

describe('Needs check and the returns box (CRW-04, CRW-07)', () => {
  it('a seeded needs_check copy with no return → "manual"; AC9: a needs_check copy that is out isn\'t listed', async () => {
    const { d } = await data();
    expect(needsCheck(d).map((r) => [r.qrId, r.reason])).toEqual([['BG-030-A', 'manual']]);
  });
  it('a box return since 18:00 yesterday is listed with its result', async () => {
    const { d } = await data();
    const box = returnsBox({ ...d, recentReturns: [
      { loanId: 'L-1' as never, qrId: 'BG-080-A' as never, returnedAt: '2026-11-07T22:40:00+08:00' as never, weightG: null, checkResult: 'flagged', playAgain: 'skipped', dropPoint: 'box', requestId: null, voidedAt: null, checkedAt: null, flagReason: 'card_not_checked', statusAfter: 'needs_check', returnVia: 'scan', counted: true, photoUrl: null, photoFileId: null },
      { loanId: 'L-2' as never, qrId: 'BG-063-A' as never, returnedAt: '2026-11-06T17:59:59+08:00' as never, weightG: null, checkResult: 'ok', playAgain: 'skipped', dropPoint: 'box', requestId: null, voidedAt: null, checkedAt: null, flagReason: null, statusAfter: 'in', returnVia: 'scan', counted: true, photoUrl: null, photoFileId: null },
    ] }, at('2026-11-08T09:00:00+08:00'));
    expect(box.map((b) => [b.qrId, b.passed])).toEqual([['BG-080-A', false]]);
  });
});
