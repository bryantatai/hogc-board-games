// Crew message whoever has a game (PO, 27 Dec 2026): the chat with the borrower opens in Telegram with a draft ready,
// sent from the crew member's own account once they tap Send. The username is asked from Telegram at that moment and
// never stored or logged: members are told only their name and CG are kept.
import { normaliseCode } from './codes.ts';
import type { TelegramUser } from './initdata.ts';
import { dayLabel } from './messages.ts';
import { sgtDate } from './time.ts';
import { isOpenLoan, roleOf, type ReadDb } from './views.ts';

/** A member's Telegram username now: '' when they have none (or never met the bot), null when Telegram didn't answer. */
export type UsernameLookup = (tgId: string) => string | null;

export const CONTACT_MSG = {
  crewOnly: 'Crew only.',
  returned: 'This game is already back.',
  noUsername: (name: string) => `Can't open a chat: ${name} has no Telegram username.`,
  noAnswer: 'Telegram did not answer. Try again.',
} as const;

/** False for people crew typed in by name ("Borrow for"): they have no Telegram account here. */
export const isTelegramId = (tgId: string): boolean => /^\d+$/.test(tgId);

export type ContactOutcome =
  | { ok: true; data: { url: string } }
  | { ok: false; code: 'forbidden' | 'conflict' | 'not_found' | 'busy'; message: string };

export function draftFor(name: string, title: string, code: string, dueOn: string, today: string): string {
  const due = dueOn && dueOn < today ? ` It was due back on ${dayLabel(dueOn)}.` : '';
  return `Hi ${name}, this is the HOGC Helpdesk 👋 Have you returned ${title} (${code})?${due} If you still have it, please bring it back to the Helpdesk. Thank you!`;
}

/** The link that opens the borrower's chat with the draft. Only for a game that is still out. */
export function contactBorrower(db: ReadDb, user: TelegramUser, loanId: string, usernameOf: UsernameLookup, now: Date): ContactOutcome {
  if (roleOf(db.crew(), user.id) === 'member') return { ok: false, code: 'forbidden', message: CONTACT_MSG.crewOnly };
  const loan = db.liveLoans().find((l) => l.loan_id === loanId && isOpenLoan(l));
  if (!loan) return { ok: false, code: 'conflict', message: CONTACT_MSG.returned };
  const name = db.members().find((m) => m.tg_id === loan.tg_id)?.first_name ?? '';
  const username = isTelegramId(loan.tg_id) ? usernameOf(loan.tg_id) : '';
  if (username === null) return { ok: false, code: 'busy', message: CONTACT_MSG.noAnswer };
  if (!/^\w{4,32}$/.test(username)) return { ok: false, code: 'not_found', message: CONTACT_MSG.noUsername(name || 'this member') };
  const copy = db.copies().find((c) => c.code === normaliseCode(loan.code));
  const title = db.games().find((g) => g.game_id === copy?.game_id)?.title ?? loan.code;
  const text = draftFor(name || 'there', title, loan.code, loan.due_on, sgtDate(now));
  return { ok: true, data: { url: `https://t.me/${username}?text=${encodeURIComponent(text)}` } };
}
