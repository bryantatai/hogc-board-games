// Crew actions on flagged returns (SPEC US-CRW-02): look at the scale photos, then All good (the copy is
// borrowable again) or Pieces missing (the copy becomes Missing, with a StatusEvents row). Crew and IC only.
import type { TelegramUser } from './initdata.ts';
import { sgtIso } from './time.ts';
import { isAwaitingCrew, roleOf, type ReadDb, type WriteDb } from './views.ts';

export type ResolveOutcome = 'ok' | 'missing';

export const CMSG = {
  crewOnly: 'Crew only.',
  notWaiting: 'This return is no longer waiting for a check.',
  noPhoto: 'Photo not found.',
} as const;

export type CrewOutcome<T> = { ok: true; data: T } | { ok: false; code: 'forbidden' | 'conflict' | 'not_found'; message: string };

export const isCrew = (db: ReadDb, user: TelegramUser) => roleOf(db.crew(), user.id) !== 'member';

export function resolveCheck(
  db: WriteDb,
  user: TelegramUser,
  loanId: string,
  outcome: ResolveOutcome,
  now: Date,
): CrewOutcome<{ loanId: string; outcome: ResolveOutcome }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const loan = db.loans().find((l) => l.loan_id === loanId);
  if (!loan) return { ok: false, code: 'not_found', message: CMSG.notWaiting };
  // Already resolved the same way (a repeated tap): answer the same.
  if (!isAwaitingCrew(loan)) {
    if (loan.resolved_at && loan.check_result === outcome) return { ok: true, data: { loanId, outcome } };
    return { ok: false, code: 'conflict', message: CMSG.notWaiting };
  }
  const at = sgtIso(now);
  const copy = db.copies().find((c) => c.code === loan.code);
  const before = copy?.status ?? 'Active';
  db.updateLoan(loanId, { check_result: outcome, resolved_by: user.id, resolved_at: at });
  if (outcome === 'missing') {
    const reason = 'Pieces missing (return check)';
    db.updateCopy(loan.code, { status: 'Missing', status_reason: reason, updated_at: at });
    db.addStatusEvent({ at, code: loan.code, from: before, to: 'Missing', reason, by: user.id });
  }
  return { ok: true, data: { loanId, outcome } };
}

/** A return photo, only when it belongs to a return attempt (never an arbitrary Drive file). */
export function crewPhoto(db: WriteDb, user: TelegramUser, fileId: string): CrewOutcome<{ base64: string }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  if (!fileId || !db.attempts().some((a) => a.photo_file_id === fileId)) return { ok: false, code: 'not_found', message: CMSG.noPhoto };
  return { ok: true, data: { base64: db.readPhoto(fileId) } };
}
