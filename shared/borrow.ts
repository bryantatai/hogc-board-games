// Borrowing (SPEC US-BOR-01/02/03). Runs inside the script lock, so the reads here are fresh and no other write
// can land between the check and the write.
import type { BorrowPayload, BorrowResult, WriteAccess } from './api.ts';
import { normaliseCode } from './codes.ts';
import type { TelegramUser } from './initdata.ts';
import type { LoanRow, MemberRow } from './rows.ts';
import { queued } from './messages.ts';
import { sgtDate, sgtIso } from './time.ts';
import { isAwaitingCrew, isOpenLoan, roleOf, setting, videosOf, writeAccessOf, type WriteDb } from './views.ts';

export type BorrowOutcome =
  | { ok: true; result: BorrowResult }
  | { ok: false; code: 'forbidden' | 'not_found' | 'conflict' | 'invalid'; message: string };

export const MSG = {
  joinFirst: 'Please agree to the rules first.',
  badCg: 'Type your CG, e.g. BE5.',
  unknown: "We don't know this sticker.",
  taken: 'Just taken. Try another copy.',
  missing: 'This copy is missing. Ask the Helpdesk.',
  checking: 'Crew is checking this copy. Try another.',
} as const;

/** "be 5" → "BE 5". Letters, digits, spaces and - / & only, 1–20 characters; anything else → null. */
export function cleanCg(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cg = raw.replace(/\s+/g, ' ').trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9 \-/&]{0,19}$/.test(cg) ? cg : null;
}

/** One loan per request id: a repeated tap (or "Check again") gets the same loan back. */
export function loanIdFor(requestId: string): string {
  return `L-${requestId.replace(/^r-/, '')}`;
}

function resultOf(db: WriteDb, loan: LoanRow, writeAccess: WriteAccess): BorrowResult | null {
  const copy = db.copies().find((c) => c.code === loan.code);
  const game = copy && db.games().find((g) => g.game_id === copy.game_id);
  if (!copy || !game) return null;
  const { howto } = videosOf(game);
  return { loanId: loan.loan_id, code: copy.code, title: game.title, gameId: game.game_id, dueOn: loan.due_on, writeAccess, ...(howto ? { howto } : {}) };
}

export function borrow(db: WriteDb, user: TelegramUser, requestId: string, payload: BorrowPayload, now: Date): BorrowOutcome {
  const me = user.id;
  let member = db.members().find((m) => m.tg_id === me);

  const repeat = db.loans().find((l) => l.request_id === requestId && l.tg_id === me);
  if (repeat) {
    const result = resultOf(db, repeat, writeAccessOf(member));
    if (result) return { ok: true, result };
  }

  const code = normaliseCode(payload.code);
  const copy = code ? db.copies().find((c) => c.code === code) : undefined;
  const game = copy && db.games().find((g) => g.game_id === copy.game_id);
  const isCrew = roleOf(db.crew(), me) !== 'member';
  if (!copy || !game || copy.status === 'Inactive' || (!game.active && !isCrew)) {
    return { ok: false, code: 'not_found', message: MSG.unknown };
  }

  let newMember: MemberRow | null = null;
  if (!member) {
    if (!payload.join) return { ok: false, code: 'forbidden', message: MSG.joinFirst };
    const cg = cleanCg(payload.join.cg);
    if (!cg) return { ok: false, code: 'invalid', message: MSG.badCg };
    const at = sgtIso(now);
    // Least data (PO, 30 Nov): Telegram id, first name and CG. The username is not stored.
    newMember = {
      tg_id: me,
      first_name: user.firstName.trim().slice(0, 40),
      username: '',
      cg,
      consent_version: setting(db, 'consent_version') || '1',
      consent_at: at,
      write_access: user.allowsWriteToPm ? 'allowed' : 'unknown',
      created_at: at,
    };
  }

  if (copy.status === 'Missing') return { ok: false, code: 'conflict', message: MSG.missing };
  if (db.loans().some((l) => l.code === copy.code && isAwaitingCrew(l))) {
    return { ok: false, code: 'conflict', message: MSG.checking };
  }
  const open = db.loans().find((l) => isOpenLoan(l) && l.code === copy.code);
  if (open && open.tg_id !== me) return { ok: false, code: 'conflict', message: MSG.taken };

  if (newMember) {
    db.addMember(newMember);
    member = newMember;
  } else if (member && user.allowsWriteToPm && member.write_access !== 'allowed') {
    db.setWriteAccess(me, 'allowed');
  }
  const writeAccess: WriteAccess = user.allowsWriteToPm ? 'allowed' : writeAccessOf(member);

  // Already out with me (e.g. borrowed on another phone): nothing new to write.
  if (open) return { ok: true, result: resultOf(db, open, writeAccess)! };

  const loan: LoanRow = {
    loan_id: loanIdFor(requestId),
    code: copy.code,
    tg_id: me,
    borrowed_at: sgtIso(now),
    due_on: sgtDate(now),
    returned_at: '',
    returned_by: '',
    check_result: '',
    flagged_at: '',
    resolved_by: '',
    resolved_at: '',
    by_crew: false,
    request_id: requestId,
  };
  db.addLoan(loan);
  db.queueMessage(queued(loan.loan_id, 'borrowed', now));
  return { ok: true, result: resultOf(db, loan, writeAccess)! };
}

/** After Telegram's "Allow messages?" popup. Only members have a row to update. */
export function recordWriteAccess(db: WriteDb, user: TelegramUser, allowed: boolean): WriteAccess {
  const member = db.members().find((m) => m.tg_id === user.id);
  if (!member) return 'unknown';
  const value: WriteAccess = allowed || user.allowsWriteToPm ? 'allowed' : 'denied';
  if (member.write_access !== value) db.setWriteAccess(user.id, value);
  return value;
}
