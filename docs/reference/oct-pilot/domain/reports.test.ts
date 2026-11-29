// reports.test.ts · TC-IC-26 (B-REPORT) over F-reports read through the real core, every number checked against an
// independent count of the fixture rows (voided rows out). US-IC-08 AC2/AC3/AC5/AC7/AC8, IC-09 AC1/AC2, IC-10 AC2/AC3/AC5.
import { describe, expect, it } from 'vitest';
import { addDays, parseSgTimestamp, type SgDate } from '@/lib/clock/sg-time';
import { normaliseHeader } from '@/lib/sheets/core/columns';
import { makeServer } from '@/test-support/server-harness';
import { F_REPORTS, REPORTS_CLOCK } from '@/lib/testhooks/fixtures/reports';
import {
  defaultPeriod, flagged, mostBorrowed, overdueNow, pctHalfUp, pickedPeriod, pilotPeriod, pilotWeeks, playAgain, weekOf,
  type ReportInput,
} from './reports';

const NOW = parseSgTimestamp(REPORTS_CLOCK)!;
type Cells = Record<string, unknown>;
const rowsOf = (tab: string): Cells[] => {
  const [head, ...body] = F_REPORTS.tabs[tab]!;
  return body.map((r) => Object.fromEntries(head!.map((h, i) => [normaliseHeader(h), r[i]])));
};
const ms = (v: unknown) => parseSgTimestamp(String(v)) ?? NaN;
const between = (v: unknown, from: string, to: string) => ms(v) >= ms(`${from}T00:00:00+08:00`) && ms(v) <= ms(`${to}T23:59:59+08:00`);

async function data(): Promise<ReportInput> {
  const s = makeServer({ fixture: F_REPORTS });
  return s.ctx.sheets.readReportData();
}

describe('periods and rounding (B-REPORT)', () => {
  it('the default period is today and the 27 SG days before; weeks start on Monday; half-up rounding', () => {
    expect(defaultPeriod(NOW)).toEqual({ from: '2026-10-19', to: '2026-11-15' });
    expect(weekOf('2026-11-08' as SgDate)).toBe('2026-11-02'); // Sun 8 Nov → week of Mon 2 Nov
    expect(weekOf('2026-11-09' as SgDate)).toBe('2026-11-09');
    expect([pctHalfUp(9, 11), pctHalfUp(1, 8), pctHalfUp(3, 5), pctHalfUp(1, 2)]).toEqual([82, 13, 60, 50]);
    expect(pickedPeriod('2026-02-10' as SgDate, '2026-02-01' as SgDate)).toBe('error_range');
  });
});

describe('F-reports through the core', () => {
  it('IC-08 AC3/AC5: each week\'s borrows, returns, box, flagged, no-scan, reminders and Health equal a count of the rows', async () => {
    const d = await data();
    const p = pilotPeriod(d, NOW);
    expect(p).toEqual({ from: '2026-10-09', to: '2026-11-15' });
    const weeks = pilotWeeks(d, p);
    expect(weeks.map((w) => w.week)).toEqual(['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09']);
    const loans = rowsOf('Loans').filter((l) => !l.voided_at);
    const rets = rowsOf('Returns').filter((r) => !r.voided_at);
    const health = rowsOf('Health');
    for (const w of weeks) {
      const end = addDays(w.week, 6); // the Sunday
      const inW = (v: unknown) => between(v, w.week, end);
      const wl = loans.filter((l) => inW(l.borrowed_at));
      expect(w.borrows, w.week).toEqual({ weekend: wl.filter((l) => l.context === 'weekend').length, weekday: wl.filter((l) => l.context === 'weekday').length, total: wl.length });
      const wr = rets.filter((r) => inW(r.returned_at));
      expect([w.returns, w.toBox, w.flagged, w.noScan], w.week).toEqual([
        wr.length, wr.filter((r) => r.drop_point === 'box').length, wr.filter((r) => r.check_result === 'flagged').length,
        wr.filter((r) => r.return_via === 'reborrow').length,
      ]);
      const rem = loans.filter((l) => l.reminded_at && inW(l.reminded_at));
      expect([w.remindedLoans, w.remindersSent]).toEqual([rem.length, rem.reduce((a, l) => a + Number(l.remind_count), 0)]);
      const wh = health.filter((h) => inW(h.period_start));
      expect([w.savesOk, w.savesFailed, w.http429]).toEqual([
        wh.reduce((a, h) => a + Number(h.saves_ok), 0), wh.reduce((a, h) => a + Number(h.saves_failed), 0), wh.reduce((a, h) => a + Number(h.http_429), 0),
      ]);
    }
    // the week edges: Sun 8 Nov 23:59:59 in the week of 2 Nov, Mon 9 Nov 00:00:00 and the UTC-edge 07:59:59 in the week of 9 Nov
    expect(weeks.find((w) => w.week === '2026-11-02')!.borrows.total).toBe(loans.filter((l) => between(l.borrowed_at, '2026-11-02', '2026-11-08')).length);
    expect(loans.some((l) => l.borrowed_at === '2026-11-09T07:59:59+08:00')).toBe(true);
  });

  it('IC-08 AC2/AC4: most borrowed adds copies of a title; titles not borrowed are listed; AC7: overdue now is one number', async () => {
    const d = await data();
    const p = defaultPeriod(NOW);
    const m = mostBorrowed(d, p);
    const titles = new Map(rowsOf('Games').map((g) => [g.qr_id, g.title]));
    const loans = rowsOf('Loans').filter((l) => !l.voided_at && between(l.borrowed_at, p.from, p.to));
    const catan = loans.filter((l) => titles.get(l.qr_id) === 'Catan').length;
    expect(m.ranked.find((r) => r.title === 'Catan')!.total).toBe(catan);
    expect(m.ranked.reduce((a, r) => a + r.total, 0)).toBe(loans.length);
    expect(m.ranked[0]!.title).toBe('Catan');
    expect(m.notBorrowed).toEqual([]); // every lendable title was borrowed in the last 4 weeks
    expect(mostBorrowed(d, { from: '2026-10-05' as SgDate, to: '2026-10-18' as SgDate }).notBorrowed).toEqual(['Azul', 'Jaipur']);
    expect(overdueNow(d, NOW)).toBe(2);
  });

  it('IC-09 AC1/AC2: Catan 82% of 11, Codenames 60% of 5, Azul too few (4); Splendor 13% of 8 over the whole pilot only', async () => {
    const d = await data();
    const four = playAgain(d, defaultPeriod(NOW));
    expect(four.find((r) => r.title === 'Catan')).toMatchObject({ yes: 9, no: 2, answers: 11, pct: 82 });
    expect(four.find((r) => r.title === 'Codenames')).toMatchObject({ answers: 5, pct: 60 });
    expect(four.find((r) => r.title === 'Azul')).toMatchObject({ answers: 4, pct: null });
    expect(four.find((r) => r.title === 'Splendor')).toBeUndefined();
    expect(playAgain(d, pilotPeriod(d, NOW)).find((r) => r.title === 'Splendor')).toMatchObject({ yes: 1, answers: 8, pct: 13 });
  });

  it('IC-10 AC1–AC5: needs_check now, flagged ÷ returns per title, by reason, retired while out, returned after retired', async () => {
    const d = await data();
    const f = flagged(d, pilotPeriod(d, NOW));
    expect(f.needsCheckNow).toEqual(['BG-030-A']);
    const rets = rowsOf('Returns').filter((r) => !r.voided_at);
    expect(f.returnsInPeriod).toBe(rets.length);
    expect(f.byReason.reduce((a, r) => a + r.n, 0)).toBe(rets.filter((r) => r.check_result === 'flagged').length);
    expect(f.byReason.map((r) => r.reason).sort()).toEqual(['card_not_checked', 'no_scale', 'out_of_range', 'photo_failed', 'reported_missing']);
    expect(f.returnedAfterRetired).toBe(1);
    expect(f.retiredWhileOut).toEqual([]);
    const catan = f.byTitle.find((x) => x.title === 'Catan')!;
    expect(catan.flagged).toBe(1);
  });
});
