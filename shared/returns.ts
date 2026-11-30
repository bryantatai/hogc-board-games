// Returning (SPEC US-RET-01…04). Runs inside the script lock. The member sends the scale photo and the grams they
// read off the scale; the server compares with the copy's expected weight. Members never get the expected weight,
// the difference or the tolerance back: only ok / retry / crew.
import type { ReturnPayload, ReturnResult, ReturnVerdict } from './api.ts';
import { normaliseCode } from './codes.ts';
import type { TelegramUser } from './initdata.ts';
import type { AttemptRow, CopyRow, LoanRow } from './rows.ts';
import { queued } from './messages.ts';
import { sgtIso } from './time.ts';
import { isOpenLoan, setting, type ReadDb, type WriteDb } from './views.ts';

export const MAX_TRIES = 2;
export const DEFAULT_TOLERANCE_G = 10;
/** About 600 KB of JPEG once decoded; the phone shrinks photos to ≤ 400 KB first. */
export const MAX_PHOTO_BASE64 = 800_000;
export const MAX_TYPED_G = 20_000;

export const RMSG = {
  unknown: "We don't know this sticker.",
  notOut: 'This copy is already back.',
  badWeight: 'Type the number on the scale, in grams.',
  badPhoto: 'Please take the photo again.',
} as const;

export type ReturnOutcome =
  | { ok: true; result: ReturnResult }
  | { ok: false; code: 'not_found' | 'conflict' | 'invalid'; message: string };

/** A base64 JPEG (starts with FF D8 FF, i.e. "/9j/"), nothing else. */
export function isJpegBase64(s: unknown): s is string {
  return typeof s === 'string' && s.length > 100 && s.length <= MAX_PHOTO_BASE64 && /^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(s);
}

export function isTypedWeight(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= MAX_TYPED_G;
}

export function toleranceFor(db: ReadDb, copy: CopyRow): number {
  if (copy.tolerance_g !== null && copy.tolerance_g >= 0) return copy.tolerance_g;
  const raw = setting(db, 'tolerance_default_g');
  const n = Number(raw);
  return raw !== '' && Number.isFinite(n) && n >= 0 ? n : DEFAULT_TOLERANCE_G;
}

/** ok when within tolerance; otherwise retry on the first try and crew after that (or when no weight is known). */
export function verdictFor(typedG: number, expectedG: number | null, toleranceG: number, attempt: number): ReturnVerdict {
  if (expectedG !== null && Math.abs(typedG - expectedG) <= toleranceG) return 'ok';
  if (expectedG === null || attempt >= MAX_TRIES) return 'crew';
  return 'retry';
}

function resultFor(db: ReadDb, copy: CopyRow, verdict: ReturnVerdict, attempt: number, loan: LoanRow, me: string): ReturnResult {
  const game = db.games().find((g) => g.game_id === copy.game_id);
  return {
    verdict,
    code: copy.code,
    title: game?.title ?? copy.code,
    gameId: copy.game_id,
    shelf: copy.shelf,
    triesLeft: verdict === 'retry' ? MAX_TRIES - attempt : 0,
    forSomeoneElse: loan.tg_id !== me,
  };
}

export function returnCopy(db: WriteDb, user: TelegramUser, requestId: string, payload: ReturnPayload, now: Date): ReturnOutcome {
  const me = user.id;

  const repeat = db.attempts().find((a) => a.request_id === requestId);
  if (repeat) {
    const loan = db.loans().find((l) => l.loan_id === repeat.loan_id);
    const copy = loan && db.copies().find((c) => c.code === loan.code);
    if (loan && copy) return { ok: true, result: resultFor(db, copy, repeat.verdict as ReturnVerdict, repeat.attempt, loan, me) };
  }

  const code = normaliseCode(payload.code);
  const copy = code ? db.copies().find((c) => c.code === code) : undefined;
  if (!copy) return { ok: false, code: 'not_found', message: RMSG.unknown };
  const loan = db.loans().find((l) => isOpenLoan(l) && l.code === copy.code);
  if (!loan) return { ok: false, code: 'conflict', message: RMSG.notOut };
  if (!isTypedWeight(payload.typedG)) return { ok: false, code: 'invalid', message: RMSG.badWeight };
  if (!isJpegBase64(payload.photo)) return { ok: false, code: 'invalid', message: RMSG.badPhoto };

  const attempt = db.attempts().filter((a) => a.loan_id === loan.loan_id).length + 1;
  const verdict = verdictFor(payload.typedG, copy.weight_g, toleranceFor(db, copy), attempt);
  const at = sgtIso(now);
  const photoId = db.savePhoto(payload.photo, `${loan.loan_id}-${attempt}.jpg`);

  const row: AttemptRow = {
    attempt_id: `A-${requestId.replace(/^r-/, '')}`,
    loan_id: loan.loan_id,
    attempt,
    typed_g: payload.typedG,
    photo_file_id: photoId,
    verdict,
    at,
    request_id: requestId,
  };
  db.addAttempt(row);
  if (verdict === 'ok') {
    db.updateLoan(loan.loan_id, { returned_at: at, returned_by: me, check_result: 'ok' });
    db.queueMessage(queued(loan.loan_id, loan.tg_id === me ? 'returned' : 'returned_for_you', now));
  }
  if (verdict === 'crew') {
    db.updateLoan(loan.loan_id, { returned_at: at, returned_by: me, check_result: 'crew', flagged_at: at });
    db.queueMessage(queued(loan.loan_id, 'crew_checking', now));
  }
  return { ok: true, result: resultFor(db, copy, verdict, attempt, loan, me) };
}
