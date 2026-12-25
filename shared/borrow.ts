// Borrowing (SPEC US-BOR-01/02/03). Runs inside the script lock, so the reads here are fresh and no other write
// can land between the check and the write.
import type { BeforeWeight, BorrowPayload, BorrowResult, WriteAccess } from './api.ts';
import { beforeFields } from './before.ts';
import { normaliseCode } from './codes.ts';
import type { TelegramUser } from './initdata.ts';
import type { LoanRow, MemberRow } from './rows.ts';
import { queued } from './messages.ts';
import type { ScaleStore } from './scale.ts';
import { sgtDate, sgtIso } from './time.ts';
import { isAwaitingCrew, isOpenLoan, roleOf, setting, videosOf, writeAccessOf, type ReadDb, type WriteDb } from './views.ts';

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
  badDue: 'Pick a return day from today on.',
  tooMany: (n: number) => `Up to ${n} games at a time.`,
  tooManyOut: (n: number) => `You have ${n} games out. Return one first, or ask the Helpdesk.`,
  badRequest: 'Bad request.',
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

export const DEFAULT_MAX_LOAN_DAYS = 7;
/**
 * No limit on how many games someone borrows (PO, 25 Dec 2026), unless Settings max_games_per_borrow (per Borrow) or
 * max_open_loans (out at once; crew are not limited) holds a number. One tap still takes at most this many, because
 * each game in it needs its own request id (see itemRequestId).
 */
export const MOST_AT_ONCE = 30;

/** A whole-number Settings value, or the fallback. */
function settingNumber(db: WriteDb, key: string, fallback: number, max: number): number {
  const n = Number(setting(db, key));
  return setting(db, key) !== '' && Number.isInteger(n) && n >= 0 && n <= max ? n : fallback;
}

export const maxLoanDays = (db: WriteDb) => settingNumber(db, 'max_loan_days', DEFAULT_MAX_LOAN_DAYS, 60);
/** A limit from Settings: a whole number from 1. Blank, "none" or anything else means no limit. */
function limitSetting(db: ReadDb, key: string): number {
  const n = Number(setting(db, key));
  return Number.isInteger(n) && n >= 1 ? n : Infinity;
}
export const maxGames = (db: ReadDb) => Math.min(limitSetting(db, 'max_games_per_borrow'), MOST_AT_ONCE);
export const maxOpenLoans = (db: ReadDb) => limitSetting(db, 'max_open_loans');

/** The return day: blank = today; otherwise a real date from today to today + max days (Singapore). */
export function dueDay(dueOn: string | undefined, today: string, maxDays: number): string | null {
  if (!dueOn) return today;
  if (!/^\d{4}-\d\d-\d\d$/.test(dueOn) || Number.isNaN(Date.parse(`${dueOn}T00:00:00Z`))) return null;
  const last = new Date(Date.parse(`${today}T00:00:00Z`) + maxDays * 86_400_000).toISOString().slice(0, 10);
  return dueOn >= today && dueOn <= last ? dueOn : null;
}

export function borrow(db: WriteDb, user: TelegramUser, requestId: string, payload: BorrowPayload, now: Date, before: Pick<LoanRow, 'member_before_g' | 'before_by'> = {}): BorrowOutcome {
  const me = user.id;
  const due = dueDay(payload.dueOn, sgtDate(now), maxLoanDays(db));
  if (due === null) return { ok: false, code: 'invalid', message: MSG.badDue };
  let member = db.members().find((m) => m.tg_id === me);

  const repeat = db.loans().find((l) => l.request_id === requestId && l.tg_id === me);
  if (repeat) {
    const result = resultOf(db, repeat, writeAccessOf(member));
    if (result) return { ok: true, result };
  }
  // The loan id comes from the request id the phone sends: someone else's id would give two loans the same id.
  if (db.loans().some((l) => l.request_id === requestId)) return { ok: false, code: 'invalid', message: MSG.badRequest };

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

  const limit = maxOpenLoans(db);
  const out = db.loans().filter((l) => l.tg_id === me && isOpenLoan(l)).length;
  if (!isCrew && out >= limit) return { ok: false, code: 'conflict', message: MSG.tooManyOut(out) };

  const loan: LoanRow = {
    loan_id: loanIdFor(requestId),
    code: copy.code,
    tg_id: me,
    borrowed_at: sgtIso(now),
    due_on: due,
    returned_at: '',
    returned_by: '',
    check_result: '',
    member_before_g: before.member_before_g ?? null,
    before_by: before.before_by ?? '',
    member_after_g: null,
    flagged_at: '',
    resolved_by: '',
    resolved_at: '',
    by_crew: false,
    request_id: requestId,
  };
  db.addLoan(loan);
  if (loan.member_before_g) db.noteMemberWeight(copy.code, loan.member_before_g);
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

/** A request id per game in a multi-borrow, so each one is still idempotent ("r-" + 19 chars + the game's slot). */
export function itemRequestId(requestId: string, i: number): string {
  return requestId.slice(0, -1) + 'abcdefghijklmnopqrstuvwxyz234567'[i % 32];
}

const weightOf = (weights: BeforeWeight[] | undefined, code: string) => weights?.find((w) => w.code.trim().toUpperCase() === code);

/**
 * Several games in one go (same lock). The first-time join happens with the first game; a game that can't be borrowed
 * (just taken, missing…) is reported and the others still go through.
 */
export function borrowMany(
  db: WriteDb,
  user: TelegramUser,
  requestId: string,
  payload: { codes: string[]; join?: { cg: string }; dueOn?: string; weights?: BeforeWeight[] },
  now: Date,
  scale: ScaleStore | null = null,
): BorrowOutcome | { ok: true; many: { borrowed: BorrowResult[]; failed: { code: string; message: string }[] } } {
  const codes = [...new Set(payload.codes.map((c) => c.trim().toUpperCase()).filter(Boolean))];
  const limit = maxGames(db);
  if (codes.length === 0 || codes.length > limit) return { ok: false, code: 'invalid', message: MSG.tooMany(limit) };
  const borrowed: BorrowResult[] = [];
  const failed: { code: string; message: string }[] = [];
  for (const [i, code] of codes.entries()) {
    const out = borrow(db, user, itemRequestId(requestId, i), { code, dueOn: payload.dueOn, ...(payload.join ? { join: payload.join } : {}) }, now, beforeFields(scale, user, code, weightOf(payload.weights, code), 'member'));
    if (out.ok) borrowed.push(out.result);
    else if (out.code === 'forbidden' || out.code === 'invalid') return out; // needs the welcome, a CG, or a valid day: nothing to report per game
    else failed.push({ code, message: out.message });
  }
  return { ok: true, many: { borrowed, failed } };
}
