// Crew dashboard (crew and IC only; the action refuses members). Crew see first name + CG so they can follow up a
// loan, and the expected weight on a flagged return so they can check it (SPEC §4: weights are crew-only).
import { farFromSheet } from './before.ts';
import { isTelegramId } from './contact.ts';
import { newCrewWeight } from './crew.ts';
import { pendingMoments, type PendingMoment } from './moments.ts';
import { placesOf } from './places.ts';
import { toleranceFor } from './returns.ts';
import { scaleToleranceFor } from './scale.ts';
import type { LoanRow } from './rows.ts';
import { sgtDate } from './time.ts';
import { isAwaitingCrew, isOpenLoan, type ReadDb } from './views.ts';

export interface DashLoan {
  loanId: string;
  code: string;
  title: string;
  gameId: string;
  name: string;
  cg: string;
  borrowedAt: string;
  dueOn: string;
  /** 0 = due today; 1+ = days overdue. */
  overdueDays: number;
  /** Its weight before borrowing was far from the crew weight: check the box when it comes back. */
  beforeOff: boolean;
  /** Crew can message them on Telegram (not someone crew typed in by name). */
  onTelegram: boolean;
}

export interface DashTry {
  attempt: number;
  photoFileId: string;
  typedG: number | null;
  /** How the weight was taken: typed from a kitchen scale, the connected scale, or the scale was off. */
  source: 'typed' | 'scale' | 'scale-off';
  verdict: string;
  at: string;
}

export interface DashCheck {
  loanId: string;
  code: string;
  title: string;
  gameId: string;
  name: string;
  cg: string;
  returnedBy: string;
  flaggedAt: string;
  expectedG: number | null;
  toleranceG: number;
  /** Weighed before borrowing (null: not weighed). */
  beforeG: number | null;
  /** It came back the same as it left, so this borrower probably lost nothing. */
  sameAsBefore: boolean;
  /** The weight crew may save as the new crew weight with "All pieces here" (null: nothing to save). */
  newG: number | null;
  tries: DashTry[];
}

export interface DashEvent {
  at: string;
  kind: 'borrowed' | 'returned' | 'flagged';
  code: string;
  gameId: string;
  title: string;
  name: string;
}

export interface DashGame {
  gameId: string;
  title: string;
  shelf: string;
  total: number;
  free: number;
  out: number;
  checking: number;
  missing: number;
  missingCodes: string[];
  copies: { code: string; status: string; reason: string; shelf: string; location: string; out: boolean; weightG: number | null; memberG: number | null }[];
  hookUrl: string;
  hookTitle: string;
  hookOk: boolean;
  howtoUrl: string;
  howtoTitle: string;
  howtoOk: boolean;
}

export interface DashMember {
  name: string;
  cg: string;
  joinedAt: string;
  loans: number;
  open: number;
}

export interface Dashboard {
  today: string;
  counts: {
    out: number;
    dueToday: number;
    overdue: number;
    checks: number;
    borrowedToday: number;
    returnedToday: number;
    members: number;
    copies: number;
    free: number;
    missing: number;
  };
  out: DashLoan[];
  checks: DashCheck[];
  recent: DashEvent[];
  games: DashGame[];
  members: DashMember[];
  moments: PendingMoment[];
  /** Places crew tap for a box's location: Settings `locations`, then places already typed on boxes. */
  places: string[];
}

/** Whole days from a to b, both "YYYY-MM-DD". */
export function daysBetween(a: string, b: string): number {
  const t = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((t(b) - t(a)) / 86_400_000);
}

export const RECENT_LIMIT = 20;

export function dashboardView(db: ReadDb, now: Date): Dashboard {
  const today = sgtDate(now);
  const games = new Map(db.games().map((g) => [g.game_id, g]));
  const copies = db.copies();
  const copyByCode = new Map(copies.map((c) => [c.code, c]));
  const members = new Map(db.members().map((m) => [m.tg_id, m]));
  const loans = db.loans().filter((l) => l.code !== '');
  const attempts = db.attempts();

  const nameOf = (tgId: string) => members.get(tgId)?.first_name || '—';
  const cgOf = (tgId: string) => members.get(tgId)?.cg ?? '';
  const titleOf = (code: string) => games.get(copyByCode.get(code)?.game_id ?? '')?.title ?? code;
  const gameIdOf = (code: string) => copyByCode.get(code)?.game_id ?? '';

  const open = loans.filter(isOpenLoan);
  const openCodes = new Set(open.map((l) => l.code));
  const isOff = (code: string, g: number | null | undefined) => {
    const copy = copyByCode.get(code);
    return !!copy && !!g && farFromSheet(db, copy, g);
  };
  // The latest weight from a borrow or return of each box (what the Sheet's member_last_g shows).
  const lastWeighed = new Map<string, { at: string; g: number }>();
  for (const l of loans) {
    const [at, g] = l.member_after_g ? [l.returned_at, l.member_after_g] : [l.borrowed_at, l.member_before_g];
    if (g && at >= (lastWeighed.get(l.code)?.at ?? '')) lastWeighed.set(l.code, { at, g });
  }
  const checking = loans.filter(isAwaitingCrew);
  const checkingCodes = new Set(checking.map((l) => l.code));

  const out: DashLoan[] = open
    .map((l) => ({
      loanId: l.loan_id,
      code: l.code,
      title: titleOf(l.code),
      gameId: gameIdOf(l.code),
      name: nameOf(l.tg_id),
      cg: cgOf(l.tg_id),
      borrowedAt: l.borrowed_at,
      dueOn: l.due_on,
      overdueDays: l.due_on ? Math.max(0, daysBetween(l.due_on, today)) : 0,
      beforeOff: isOff(l.code, l.member_before_g),
      onTelegram: isTelegramId(l.tg_id),
    }))
    .sort((a, b) => b.overdueDays - a.overdueDays || a.borrowedAt.localeCompare(b.borrowedAt));

  const checks: DashCheck[] = checking
    .map((l) => {
      const copy = copyByCode.get(l.code);
      // The tolerance this loan was judged with: the scale's when its last try was on the connected scale.
      const toleranceG = !copy ? 0 : attempts.some((a) => a.loan_id === l.loan_id && a.weighed_by.startsWith('scale')) ? scaleToleranceFor(db, copy.tolerance_g) : toleranceFor(db, copy);
      const beforeG = l.member_before_g ?? null;
      const sameTolerance = copy && l.before_by?.endsWith('typed') ? Math.max(toleranceG, toleranceFor(db, copy)) : toleranceG;
      return {
        loanId: l.loan_id,
        code: l.code,
        title: titleOf(l.code),
        gameId: gameIdOf(l.code),
        name: nameOf(l.tg_id),
        cg: cgOf(l.tg_id),
        returnedBy: l.returned_by && l.returned_by !== l.tg_id ? nameOf(l.returned_by) : '',
        flaggedAt: l.flagged_at,
        expectedG: copy?.weight_g ?? null,
        toleranceG,
        beforeG,
        sameAsBefore: beforeG !== null && !!l.member_after_g && Math.abs(l.member_after_g - beforeG) <= sameTolerance,
        newG: copy ? newCrewWeight(db, copy, l.loan_id) : null,
        tries: attempts
          .filter((a) => a.loan_id === l.loan_id)
          .sort((a, b) => a.attempt - b.attempt)
          .map((a) => ({ attempt: a.attempt, photoFileId: a.photo_file_id, typedG: a.typed_g, source: sourceOf(a.weighed_by), verdict: a.verdict, at: a.at })),
      };
    })
    .sort((a, b) => a.flaggedAt.localeCompare(b.flaggedAt));

  const events: DashEvent[] = [];
  const add = (l: LoanRow, at: string, kind: DashEvent['kind'], who: string) =>
    at && events.push({ at, kind, code: l.code, gameId: gameIdOf(l.code), title: titleOf(l.code), name: nameOf(who) });
  for (const l of loans) {
    add(l, l.borrowed_at, 'borrowed', l.tg_id);
    if (l.returned_at) add(l, l.returned_at, l.check_result === 'crew' ? 'flagged' : 'returned', l.returned_by || l.tg_id);
  }
  // All of today (the Borrowed today / Returned today filters need every one), else the last RECENT_LIMIT.
  const sorted = events.sort((a, b) => b.at.localeCompare(a.at));
  const recent = sorted.slice(0, Math.max(RECENT_LIMIT, sorted.filter((e) => e.at.startsWith(today)).length));

  const gameRows: DashGame[] = [...games.values()]
    .filter((g) => g.active)
    .map((g) => {
      const mine = copies.filter((c) => c.game_id === g.game_id && c.status !== 'Inactive');
      const active = mine.filter((c) => c.status === 'Active');
      const outN = active.filter((c) => openCodes.has(c.code)).length;
      const checkN = active.filter((c) => !openCodes.has(c.code) && checkingCodes.has(c.code)).length;
      return {
        gameId: g.game_id,
        title: g.title,
        shelf: [...new Set(mine.map((c) => c.shelf).filter(Boolean))].join(', '),
        total: mine.length,
        free: active.length - outN - checkN,
        out: outN,
        checking: checkN,
        missing: mine.filter((c) => c.status === 'Missing').length,
        missingCodes: mine.filter((c) => c.status === 'Missing').map((c) => c.code),
        copies: copies
          .filter((c) => c.game_id === g.game_id)
          .map((c) => ({ code: c.code, status: c.status, reason: c.status_reason, shelf: c.shelf, location: c.location, out: openCodes.has(c.code), weightG: c.weight_g, memberG: lastWeighed.get(c.code)?.g ?? null })),
        hookUrl: g.hook_url,
        hookTitle: g.hook_title,
        hookOk: g.hook_ok,
        howtoUrl: g.howto_url,
        howtoTitle: g.howto_title,
        howtoOk: g.howto_ok,
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));

  const memberRows: DashMember[] = [...members.values()]
    .map((m) => {
      const theirs = loans.filter((l) => l.tg_id === m.tg_id);
      return { name: m.first_name || '—', cg: m.cg, joinedAt: m.created_at, loans: theirs.length, open: theirs.filter(isOpenLoan).length };
    })
    .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));

  const activeCopies = copies.filter((c) => c.status === 'Active');
  return {
    today,
    counts: {
      out: out.length,
      dueToday: out.filter((l) => l.overdueDays === 0).length,
      overdue: out.filter((l) => l.overdueDays > 0).length,
      checks: checks.length,
      borrowedToday: loans.filter((l) => l.borrowed_at.startsWith(today)).length,
      returnedToday: loans.filter((l) => l.returned_at.startsWith(today)).length,
      members: members.size,
      copies: activeCopies.length,
      free: activeCopies.filter((c) => !openCodes.has(c.code) && !checkingCodes.has(c.code)).length,
      missing: copies.filter((c) => c.status === 'Missing').length,
    },
    out,
    checks,
    recent,
    games: gameRows,
    members: memberRows,
    moments: pendingMoments(db),
    places: placesOf(db),
  };
}

function sourceOf(weighedBy: string): 'typed' | 'scale' | 'scale-off' {
  if (weighedBy.startsWith('scale-off:')) return 'scale-off';
  if (weighedBy.startsWith('scale:')) return 'scale';
  return 'typed';
}
