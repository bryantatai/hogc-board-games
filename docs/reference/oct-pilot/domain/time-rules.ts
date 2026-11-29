// src/domain/time-rules.ts · BR-03, BR-06, BR-07, BR-08, BR-16, R-03, R-07, US-BOR-04 AC5, US-BOR-08,
// US-CRW-01 AC1/AC4, US-CRW-03 AC1/AC4/AC9 (DEV-G2-03), US-CRW-06 AC3, US-CRW-07 AC1
// Pure. `now` is always an argument (epoch ms from the injected clock); all calendar sums are SG (+08:00).
import type { DueChoice, LoanContext, SgTimestamp } from '@/lib/sheets/adapter';
import {
  addDays, daysBetween, endOfSgDay, HOUR, MINUTE, parseSgDate, parseSgTimestamp, sgDateOf, sgDateTime, sgParts,
  toSgTimestamp, weekdayOf, type SgDate, DAY,
} from '@/lib/clock/sg-time';

export const PICK_DAYS_MAX = 14;
export const BAG_IDLE_MS = 60 * MINUTE;
export const CREW_SESSION_MS = 12 * HOUR;
export const WATCH_FIRST_MS = 3 * HOUR;
export const REMIND_AGAIN_MS = 24 * HOUR;
export const OVERDUE_AFTER_MS = 24 * HOUR;

export function sgToday(nowMs: number): SgDate {
  return sgDateOf(nowMs);
}

export function isWeekendDate(date: SgDate): boolean {
  const w = weekdayOf(date);
  return w === 6 || w === 0;
}

/** BR-08: weekend from Saturday 00:00:00 up to (not including) Monday 00:00:00 SG; public holidays are weekdays. */
export function contextAt(nowMs: number): LoanContext {
  return isWeekendDate(sgDateOf(nowMs)) ? 'weekend' : 'weekday';
}

/** The coming Sunday from a weekday (Mon → +6 … Fri → +2). */
export function comingSunday(date: SgDate): SgDate {
  const w = weekdayOf(date);
  return addDays(date, (7 - w) % 7);
}

export interface DueOptions {
  tonight: SgTimestamp;
  /** BR-06: only Monday to Friday. */
  sunday: SgTimestamp | null;
  /** The date picker's range (US-BOR-08 AC3): tomorrow to +14 days, from Helpdesk's clock. */
  pickMin: SgDate;
  pickMax: SgDate;
}

export function dueOptions(nowMs: number): DueOptions {
  const today = sgToday(nowMs);
  return {
    tonight: toSgTimestamp(endOfSgDay(today)),
    sunday: isWeekendDate(today) ? null : toSgTimestamp(endOfSgDay(comingSunday(today))),
    pickMin: addDays(today, 1),
    pickMax: addDays(today, PICK_DAYS_MAX),
  };
}

/**
 * The `CheckoutRules.stamp` body (DEV-G2-01): called once, right before the write, with the stamped now.
 * - tonight → 23:59:59 on the SG date of saving (BR-06, BOR-08 AC2, AC4).
 * - sunday  → the coming Sunday; at a weekend it is stale (BR-06).
 * - date    → accepted if its 23:59:59 is still in the future and it is at most 14 days after the date of
 *             saving (BOR-08 AC5); otherwise stale ("Please pick the due date again"), nothing written.
 */
export function stampDue(now: SgTimestamp, due: DueChoice): { dueAt: SgTimestamp; context: LoanContext } | { error: 'due_stale' } {
  const nowMs = parseSgTimestamp(now);
  if (nowMs === null) return { error: 'due_stale' };
  const today = sgToday(nowMs);
  const context = contextAt(nowMs);
  if (due.kind === 'tonight') return { dueAt: toSgTimestamp(endOfSgDay(today)), context };
  if (due.kind === 'sunday') {
    if (isWeekendDate(today)) return { error: 'due_stale' };
    return { dueAt: toSgTimestamp(endOfSgDay(comingSunday(today))), context };
  }
  const date = parseSgDate(due.date);
  if (date === null) return { error: 'due_stale' };
  const end = endOfSgDay(date);
  if (end <= nowMs) return { error: 'due_stale' };
  if (daysBetween(today, date) > PICK_DAYS_MAX) return { error: 'due_stale' };
  return { dueAt: toSgTimestamp(end), context };
}

/** The picker's own check before Borrow is tapped (BOR-08 AC3): tomorrow to +14 days. */
export function pickInRange(date: SgDate, nowMs: number): boolean {
  const o = dueOptions(nowMs);
  return daysBetween(o.pickMin, date) >= 0 && daysBetween(date, o.pickMax) >= 0;
}

/** BR-07: Late = now is later than due_at, and the loan is open. Crew screens only. */
export function isLate(dueAtMs: number, nowMs: number): boolean {
  return nowMs > dueAtMs;
}

/** BR-07: Overdue = now ≥ due_at + 24 h, the loan is open, and the copy isn't retired. */
export function isOverdue(dueAtMs: number, nowMs: number, retired: boolean): boolean {
  return !retired && nowMs >= dueAtMs + OVERDUE_AFTER_MS;
}

/** Whole days overdue (B-LATE: Sun 23:59:59 → 1; Mon 09:00 → 1; Mon 23:59:59 → 2), or null when not overdue. */
export function daysOverdue(dueAtMs: number, nowMs: number): number | null {
  if (nowMs < dueAtMs + OVERDUE_AFTER_MS) return null;
  return Math.floor((nowMs - dueAtMs) / DAY);
}

/** CRW-03 AC9 (DEV-G2-03): Tonight's closing date = the SG date of (now − 6 h). */
export function closingDate(nowMs: number): SgDate {
  return sgDateOf(nowMs - 6 * HOUR);
}

/** CRW-01 AC1: 18:00:00–05:59:59 opens on Tonight, otherwise Out now. */
export function defaultCrewTab(nowMs: number): 'tonight' | 'out' {
  const h = sgParts(nowMs).hour;
  return h >= 18 || h < 6 ? 'tonight' : 'out';
}

/** BR-16 / RET-08 AC1: the return shelf 06:00:00–21:59:59, the returns box 22:00:00–05:59:59. */
export function dropPointDefault(nowMs: number): 'shelf' | 'box' {
  const h = sgParts(nowMs).hour;
  return h >= 6 && h < 22 ? 'shelf' : 'box';
}

/** CRW-07 AC1: the returns box list starts at 18:00:00 on yesterday's SG date. */
export function boxListSince(nowMs: number): number {
  return sgDateTime(addDays(sgToday(nowMs), -1), 18);
}

/** BR-03: the bag clears when more than 60 minutes have passed since the last add or remove (60:00 kept). */
export function bagExpired(changedAtMs: number, nowMs: number): boolean {
  return nowMs - changedAtMs > BAG_IDLE_MS;
}

/** CRW-01 AC4: signed in for 12 hours; it ends at exactly 12:00:00. */
export function sessionExpiry(signedInAtMs: number): number {
  return signedInAtMs + CREW_SESSION_MS;
}

export function sessionValid(expiresAtMs: number, nowMs: number): boolean {
  return nowMs < expiresAtMs;
}

/** BOR-04 AC5: "Watch how-to" stays the main action for under 3 hours after borrowing. */
export function watchFirst(borrowedAtMs: number, nowMs: number): boolean {
  return nowMs - borrowedAtMs < WATCH_FIRST_MS;
}

/** CRW-06 AC3: a reminder less than 24 hours old asks "Send another?". */
export function remindedRecently(remindedAtMs: number | null, nowMs: number): boolean {
  return remindedAtMs !== null && nowMs - remindedAtMs < REMIND_AGAIN_MS;
}
