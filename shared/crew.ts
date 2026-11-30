// Crew actions on flagged returns (SPEC US-CRW-02): look at the scale photos, then All good (the copy is
// borrowable again) or Pieces missing (the copy becomes Missing, with a StatusEvents row). Crew and IC only.
import type { TelegramUser } from './initdata.ts';
import { queued } from './messages.ts';
import { sgtIso } from './time.ts';
import { isAwaitingCrew, isVideoUrl, roleOf, type ReadDb, type WriteDb } from './views.ts';

export type ResolveOutcome = 'ok' | 'missing';

export const CMSG = {
  crewOnly: 'Crew only.',
  notWaiting: 'This return is no longer waiting for a check.',
  noPhoto: 'Photo not found.',
  notMissing: 'This copy is not Missing.',
  unknownCopy: "We don't know this sticker.",
  unknownGame: 'Unknown game.',
  noVideo: 'This game has no such video link.',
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
  db.queueMessage(queued(loanId, outcome === 'ok' ? 'crew_ok' : 'crew_missing', now));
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

/** Found it: a Missing copy goes back to Active (logged in StatusEvents). */
export function restoreCopy(db: WriteDb, user: TelegramUser, code: string, now: Date): CrewOutcome<{ code: string }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const copy = db.copies().find((c) => c.code === code.trim().toUpperCase());
  if (!copy) return { ok: false, code: 'not_found', message: CMSG.unknownCopy };
  if (copy.status === 'Active') return { ok: true, data: { code: copy.code } };
  if (copy.status !== 'Missing') return { ok: false, code: 'conflict', message: CMSG.notMissing };
  const at = sgtIso(now);
  const reason = 'Found (crew)';
  db.updateCopy(copy.code, { status: 'Active', status_reason: reason, updated_at: at });
  db.addStatusEvent({ at, code: copy.code, from: 'Missing', to: 'Active', reason, by: user.id });
  return { ok: true, data: { code: copy.code } };
}

/** Watched and OK: crew tick (or untick) a game's hook or how-to video. */
export function approveVideo(
  db: WriteDb,
  user: TelegramUser,
  gameId: string,
  which: 'hook' | 'howto',
  ok: boolean,
): CrewOutcome<{ gameId: string; which: 'hook' | 'howto'; ok: boolean }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const game = db.games().find((g) => g.game_id === gameId);
  if (!game) return { ok: false, code: 'not_found', message: CMSG.unknownGame };
  const url = which === 'hook' ? game.hook_url : game.howto_url;
  if (ok && !isVideoUrl(url)) return { ok: false, code: 'conflict', message: CMSG.noVideo };
  db.updateGame(gameId, which === 'hook' ? { hook_ok: ok } : { howto_ok: ok });
  return { ok: true, data: { gameId, which, ok } };
}
