// src/domain/paper-loan.ts · US-IC-11 (Could) "Record loans from the paper backup sheet", T-08, Q-29. Pure.
// The IC types a row from the paper sheet: code, phone, borrowed date and time, due date (and name + CG when the
// number is new). This turns it into the adapter's PaperLoanRequest under the US-BOR-09 rules, with borrowed_at as
// entered (AC1). The loan_id comes from the L-P series (nextPaperLoanId, for the core); the open-loan refusal (AC2)
// is the core's fresh check in recordPaperLoan (INT, step ⑤). The IC screen comes with step ⑤.
import type { LoanContext, LoanId, PaperLoanRequest, QrId } from '@/lib/sheets/adapter';
import { parseSgDate, parseSgTimestamp, toSgTimestamp, type SgDate } from '@/lib/clock/sg-time';
import { parseCode } from './codes';
import { normalisePhone } from './phone';
import { cleanCg, cleanName } from './member';
import { contextAt, PICK_DAYS_MAX } from './time-rules';
import { PAPER_ID } from './loan-id';

/** How far back the IC may back-fill (the paper sheet is typed in "within a week", Q-29; 60 days leaves room). */
export const PAPER_BACKFILL_DAYS = 60;
const DAY = 86_400_000;

export interface PaperLoanInput {
  code: string;
  phone: string;
  borrowedDate: string; // YYYY-MM-DD (SG)
  borrowedTime: string; // HH:MM (SG, 24 h)
  dueDate: string; // YYYY-MM-DD (SG)
  /** The number is already in Members (from the personal index). */
  known: boolean;
  name?: string;
  cg?: string;
  cgNone?: boolean;
}

export type PaperLoanError = 'code' | 'phone' | 'borrowed' | 'due' | 'name' | 'cg';
export type PaperLoanResult =
  | { ok: true; req: Omit<PaperLoanRequest, 'now'> & { context: LoanContext } }
  | { ok: false; errors: PaperLoanError[] };

const dayIndex = (d: SgDate) => Math.round((parseSgTimestamp(`${d}T12:00:00+08:00`) ?? 0) / DAY);

export function paperLoanRequest(i: PaperLoanInput, nowMs: number): PaperLoanResult {
  const errors: PaperLoanError[] = [];
  const qrId: QrId | null = parseCode(i.code);
  if (!qrId) errors.push('code');
  const p = normalisePhone(i.phone);
  if (!p.ok) errors.push('phone');
  const bDate = parseSgDate(i.borrowedDate.trim());
  const time = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(i.borrowedTime.trim());
  const borrowedMs = bDate && time ? parseSgTimestamp(`${bDate}T${time[1]!.padStart(2, '0')}:${time[2]}:00+08:00`) : null;
  if (borrowedMs === null || borrowedMs > nowMs || nowMs - borrowedMs > PAPER_BACKFILL_DAYS * DAY) errors.push('borrowed');
  const dDate = parseSgDate(i.dueDate.trim());
  if (!dDate || !bDate || dayIndex(dDate) < dayIndex(bDate) || dayIndex(dDate) - dayIndex(bDate) > PICK_DAYS_MAX) errors.push('due');
  let newMember: { name: string; cg: string } | undefined;
  if (!i.known) {
    const n = cleanName(i.name ?? '');
    const c = cleanCg(i.cg ?? '', i.cgNone === true);
    if (!n.ok) errors.push('name');
    if (!c.ok) errors.push('cg');
    if (n.ok && c.ok) newMember = { name: n.value, cg: c.value };
  }
  if (errors.length || !qrId || !p.ok || borrowedMs === null || !dDate) return { ok: false, errors };
  return {
    ok: true,
    req: {
      qrId, phone: p.phone, borrowedAt: toSgTimestamp(borrowedMs), dueAt: `${dDate}T23:59:59+08:00` as PaperLoanRequest['dueAt'],
      context: contextAt(borrowedMs), ...(newMember ? { newMember } : {}),
    },
  };
}

/** T-08: `L-P` + the next paper number, at least 4 digits, worked out as a number. App IDs are ignored. */
export function nextPaperLoanId(existing: Iterable<string>): LoanId {
  let max = 0;
  for (const id of existing) {
    const s = id.trim();
    if (!PAPER_ID.test(s)) continue;
    const n = Number(s.slice(3));
    if (Number.isSafeInteger(n) && n > max) max = n;
  }
  return `L-P${String(max + 1).padStart(4, '0')}` as LoanId;
}
