// src/domain/reports.ts · S11c Reports from one fresh ReportData read (test-cases §1.14 B-REPORT). Pure.
// US-IC-08 AC1–AC9 (period, weeks Mon 00:00:00 – Sun 23:59:59 SG, the counts, Overdue now, Health per week),
// US-IC-09 AC1–AC3 (play again: yes ÷ (yes + no), half up, "Too few answers" under 5), US-IC-10 AC1–AC5 (flagged).
// Voided rows never count; a reborrow return counts as a return and as "put back without a scan". No phone is read:
// ReportData has none (A: readReportData).
import type { FlagReason, Game, HealthRow, Loan, QrId, ReturnRecord } from '@/lib/sheets/adapter';
import { addDays, endOfSgDay, parseSgTimestamp, sgDateOf, startOfSgDay, weekdayOf, type SgDate } from '@/lib/clock/sg-time';
import { isOverdue } from './time-rules';

export interface ReportInput {
  games: readonly Game[];
  loans: readonly Omit<Loan, 'phone'>[];
  returns: readonly ReturnRecord[];
  health: readonly HealthRow[];
}

export interface Period { from: SgDate; to: SgDate }
export type PeriodChoice = '4w' | 'pilot' | 'pick';

const msOf = (ts: string | null | undefined): number | null => (ts ? parseSgTimestamp(ts) : null);

/** US-IC-08 AC1: today and the 27 SG days before (28 days). */
export function defaultPeriod(nowMs: number): Period {
  const to = sgDateOf(nowMs);
  return { from: addDays(to, -27), to };
}

/** "Whole pilot": from the first borrow (or today) to today. */
export function pilotPeriod(d: ReportInput, nowMs: number): Period {
  let first: number | null = null;
  for (const l of d.loans) {
    const m = msOf(l.borrowedAt);
    if (m !== null && (first === null || m < first)) first = m;
  }
  const to = sgDateOf(nowMs);
  return { from: first === null ? to : sgDateOf(first), to };
}

/** A picked period: both dates valid; the end on or after the start (reports.error.range otherwise). */
export function pickedPeriod(from: SgDate | null, to: SgDate | null): Period | 'error_range' | null {
  if (!from || !to) return null;
  return to < from ? 'error_range' : { from, to };
}

export function inPeriod(ms: number | null, p: Period): boolean {
  return ms !== null && ms >= startOfSgDay(p.from) && ms <= endOfSgDay(p.to);
}

/** The Monday of the SG week holding `date` (B-REPORT: Sun 23:59:59 is still the week of the Monday before). */
export function weekOf(date: SgDate): SgDate {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

/** Rates round half up to a whole % (AC8): 1 of 8 → 13, 9 of 11 → 82. */
export function pctHalfUp(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.floor((200 * part + whole) / (2 * whole));
}

const countedLoans = (d: ReportInput) => d.loans.filter((l) => !l.voidedAt);
const countedReturns = (d: ReportInput) => d.returns.filter((r) => r.counted && !r.voidedAt);

export interface WeekRow {
  week: SgDate;
  borrows: { weekend: number; weekday: number; total: number };
  returns: number; toBox: number; flagged: number; noScan: number;
  remindedLoans: number; remindersSent: number;
  savesOk: number; savesFailed: number; http429: number;
}

/** US-IC-08 AC3 + AC9: one row per Monday–Sunday week that overlaps the period, oldest first. */
export function pilotWeeks(d: ReportInput, p: Period): WeekRow[] {
  const rows = new Map<SgDate, WeekRow>();
  for (let w = weekOf(p.from); w <= p.to; w = addDays(w, 7)) {
    rows.set(w, {
      week: w, borrows: { weekend: 0, weekday: 0, total: 0 }, returns: 0, toBox: 0, flagged: 0, noScan: 0,
      remindedLoans: 0, remindersSent: 0, savesOk: 0, savesFailed: 0, http429: 0,
    });
  }
  const rowAt = (ms: number | null): WeekRow | undefined => (inPeriod(ms, p) ? rows.get(weekOf(sgDateOf(ms!))) : undefined);
  for (const l of countedLoans(d)) {
    const r = rowAt(msOf(l.borrowedAt));
    if (r) {
      r.borrows[l.context === 'weekend' ? 'weekend' : 'weekday'] += 1;
      r.borrows.total += 1;
    }
    const rr = rowAt(msOf(l.remindedAt));
    if (rr && l.remindCount > 0) {
      rr.remindedLoans += 1;
      rr.remindersSent += l.remindCount;
    }
  }
  for (const x of countedReturns(d)) {
    const r = rowAt(msOf(x.returnedAt));
    if (!r) continue;
    r.returns += 1;
    if (x.dropPoint === 'box') r.toBox += 1;
    if (x.checkResult === 'flagged') r.flagged += 1;
    if (x.returnVia === 'reborrow') r.noScan += 1;
  }
  for (const h of d.health) {
    const r = rowAt(msOf(h.periodStart));
    if (!r) continue;
    r.savesOk += h.savesOk;
    r.savesFailed += h.savesFailed;
    r.http429 += h.http429;
  }
  return [...rows.values()];
}

/** The period's own totals (the sums of the weeks). */
export function periodBorrows(d: ReportInput, p: Period): number {
  return countedLoans(d).filter((l) => inPeriod(msOf(l.borrowedAt), p)).length;
}

/** US-IC-08 AC7: one number for now: open loans 24 h past due, retired copies left out (BR-07). */
export function overdueNow(d: ReportInput, nowMs: number): number {
  const retired = new Set(d.games.filter((g) => g.status === 'retired').map((g) => g.qrId));
  return d.loans.filter((l) => l.isOpen && !l.voidedAt && !l.returnedAt && isOverdue(msOf(l.dueAt) ?? Infinity, nowMs, retired.has(l.qrId))).length;
}

const titleOf = (byQr: ReadonlyMap<QrId, Game>, qr: QrId) => byQr.get(qr)?.title ?? qr;
const indexGames = (d: ReportInput) => {
  const m = new Map<QrId, Game>();
  for (const g of d.games) if (!m.has(g.qrId)) m.set(g.qrId, g);
  return m;
};

export interface TitleCount { title: string; weekend: number; weekday: number; total: number }

/** US-IC-08 AC2 + AC4: titles ranked by borrows (copies added together), then the titles not borrowed. */
export function mostBorrowed(d: ReportInput, p: Period): { ranked: TitleCount[]; notBorrowed: string[] } {
  const byQr = indexGames(d);
  const counts = new Map<string, TitleCount>();
  for (const l of countedLoans(d)) {
    if (!inPeriod(msOf(l.borrowedAt), p)) continue;
    const title = titleOf(byQr, l.qrId);
    const c = counts.get(title) ?? { title, weekend: 0, weekday: 0, total: 0 };
    c[l.context === 'weekend' ? 'weekend' : 'weekday'] += 1;
    c.total += 1;
    counts.set(title, c);
  }
  const ranked = [...counts.values()].sort((a, b) => b.total - a.total || a.title.localeCompare(b.title));
  const lendable = new Set(d.games.filter((g) => g.pilot && g.status !== 'retired' && g.title).map((g) => g.title));
  const notBorrowed = [...lendable].filter((t) => !counts.has(t)).sort((a, b) => a.localeCompare(b));
  return { ranked, notBorrowed };
}

export interface PlayAgainRow { title: string; yes: number; no: number; skipped: number; answers: number; pct: number | null }
export const PLAY_AGAIN_MIN = 5;

/** US-IC-09 AC1–AC2: per title over counted Returns rows; a rate only from 5 yes-or-no answers. */
export function playAgain(d: ReportInput, p: Period): PlayAgainRow[] {
  const byQr = indexGames(d);
  const rows = new Map<string, PlayAgainRow>();
  for (const r of countedReturns(d)) {
    if (!inPeriod(msOf(r.returnedAt), p)) continue;
    const title = titleOf(byQr, r.qrId);
    const x = rows.get(title) ?? { title, yes: 0, no: 0, skipped: 0, answers: 0, pct: null };
    if (r.playAgain === 'yes') x.yes += 1;
    else if (r.playAgain === 'no') x.no += 1;
    else x.skipped += 1;
    rows.set(title, x);
  }
  return [...rows.values()]
    .map((x) => {
      const answers = x.yes + x.no;
      return { ...x, answers, pct: answers >= PLAY_AGAIN_MIN ? pctHalfUp(x.yes, answers) : null };
    })
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.answers - a.answers || a.title.localeCompare(b.title));
}

export interface FlaggedReport {
  needsCheckNow: QrId[];
  byTitle: { title: string; flagged: number; returns: number }[];
  byReason: { reason: FlagReason; n: number }[];
  retiredWhileOut: QrId[];
  returnedAfterRetired: number;
  returnsInPeriod: number;
}

/** US-IC-10 AC1–AC5. */
export function flagged(d: ReportInput, p: Period): FlaggedReport {
  const byQr = indexGames(d);
  const rets = countedReturns(d).filter((r) => inPeriod(msOf(r.returnedAt), p));
  const titles = new Map<string, { title: string; flagged: number; returns: number }>();
  const reasons = new Map<FlagReason, number>();
  for (const r of rets) {
    const title = titleOf(byQr, r.qrId);
    const x = titles.get(title) ?? { title, flagged: 0, returns: 0 };
    x.returns += 1;
    if (r.checkResult === 'flagged') {
      x.flagged += 1;
      if (r.flagReason) reasons.set(r.flagReason, (reasons.get(r.flagReason) ?? 0) + 1);
    }
    titles.set(title, x);
  }
  const open = new Set(d.loans.filter((l) => l.isOpen && !l.voidedAt && !l.returnedAt).map((l) => l.qrId));
  return {
    needsCheckNow: d.games.filter((g) => g.status === 'needs_check').map((g) => g.qrId).sort(),
    byTitle: [...titles.values()].sort((a, b) => b.flagged - a.flagged || a.title.localeCompare(b.title)),
    byReason: [...reasons.entries()].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n || a.reason.localeCompare(b.reason)),
    retiredWhileOut: d.games.filter((g) => g.status === 'retired' && open.has(g.qrId)).map((g) => g.qrId).sort(),
    returnedAfterRetired: rets.filter((r) => r.statusAfter === 'retired').length,
    returnsInPeriod: rets.length,
  };
}
