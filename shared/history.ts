// Borrowing history for crew (Dashboard → Recent → See all): every loan, newest first, one page at a time, narrowed
// by the day it was borrowed, who borrowed it and which game. Crew and IC only (the action refuses members). Like the
// dashboard it shows first name + CG, and never a weight.
import { sgtDate } from './time.ts';
import { isAwaitingCrew, isOpenLoan, type ReadDb } from './views.ts';

export const HISTORY_PAGE = 20;

export interface HistoryQuery {
  /** 1 = newest. Past the last page answers the last page. */
  page: number;
  /** Borrowed on or after / on or before this day, "YYYY-MM-DD" (Singapore). */
  from?: string;
  to?: string;
  /** Part of the borrower's name or CG. */
  who?: string;
  gameId?: string;
}

/** missing: crew counted the pieces and some were gone. */
export type HistoryState = 'out' | 'overdue' | 'checking' | 'returned' | 'missing';

export interface HistoryRow {
  loanId: string;
  code: string;
  gameId: string;
  title: string;
  name: string;
  cg: string;
  borrowedAt: string;
  returnedAt: string;
  /** Only when someone else returned it. */
  returnedBy: string;
  state: HistoryState;
}

export interface History {
  today: string;
  rows: HistoryRow[];
  total: number;
  page: number;
  pages: number;
  /** Every game that was ever borrowed, for the game filter. */
  games: { gameId: string; title: string }[];
}

const DAY = /^\d{4}-\d\d-\d\d$/;

/** The payload as sent by the app → a query, or null when it isn't one. Blank filters are left out. */
export function parseHistoryQuery(p: Record<string, unknown>): HistoryQuery | null {
  const page = p.page ?? 1;
  if (typeof page !== 'number' || !Number.isInteger(page) || page < 1) return null;
  const q: HistoryQuery = { page };
  for (const k of ['from', 'to', 'who', 'gameId'] as const) {
    const v = p[k];
    if (v === undefined || v === '') continue;
    if (typeof v !== 'string' || v.length > 60 || ((k === 'from' || k === 'to') && !DAY.test(v))) return null;
    q[k] = v;
  }
  return q;
}

export function historyView(db: ReadDb, q: HistoryQuery, now: Date): History {
  const today = sgtDate(now);
  const titles = new Map(db.games().map((g) => [g.game_id, g.title]));
  const gameOf = new Map(db.copies().map((c) => [c.code, c.game_id]));
  const members = new Map(db.members().map((m) => [m.tg_id, m]));
  const nameOf = (tgId: string) => members.get(tgId)?.first_name || '—';
  const loans = db.loans().filter((l) => l.code !== '');

  const borrowed = new Set(loans.map((l) => gameOf.get(l.code) ?? '').filter((id) => titles.has(id)));
  const who = (q.who ?? '').trim().toLowerCase();
  const found = loans
    .filter((l) => {
      const day = l.borrowed_at.slice(0, 10);
      if (q.from && day < q.from) return false;
      if (q.to && day > q.to) return false;
      if (q.gameId && gameOf.get(l.code) !== q.gameId) return false;
      return !who || nameOf(l.tg_id).toLowerCase().includes(who) || (members.get(l.tg_id)?.cg ?? '').toLowerCase().includes(who);
    })
    .sort((a, b) => b.borrowed_at.localeCompare(a.borrowed_at) || b.loan_id.localeCompare(a.loan_id));

  const pages = Math.max(1, Math.ceil(found.length / HISTORY_PAGE));
  const page = Math.min(q.page, pages);
  return {
    today,
    total: found.length,
    page,
    pages,
    games: [...borrowed].map((gameId) => ({ gameId, title: titles.get(gameId)! })).sort((a, b) => a.title.localeCompare(b.title)),
    rows: found.slice((page - 1) * HISTORY_PAGE, page * HISTORY_PAGE).map((l) => {
      const gameId = gameOf.get(l.code) ?? '';
      return {
        loanId: l.loan_id,
        code: l.code,
        gameId,
        title: titles.get(gameId) ?? l.code,
        name: nameOf(l.tg_id),
        cg: members.get(l.tg_id)?.cg ?? '',
        borrowedAt: l.borrowed_at,
        returnedAt: l.returned_at,
        returnedBy: l.returned_by && l.returned_by !== l.tg_id ? nameOf(l.returned_by) : '',
        state: isOpenLoan(l) ? (l.due_on !== '' && l.due_on < today ? 'overdue' : 'out') : isAwaitingCrew(l) ? 'checking' : l.check_result === 'missing' ? 'missing' : 'returned',
      };
    }),
  };
}
