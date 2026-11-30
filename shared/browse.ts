// What a member browses: every game with live availability (Find, Where is it) and their own open loans
// (My games). Never contains weights, tolerances or other members' names.
import { daysBetween } from './dashboard.ts';
import type { GameRow } from './rows.ts';
import { sgtDate } from './time.ts';
import { isAwaitingCrew, isOpenLoan, videosOf, type ReadDb } from './views.ts';

export interface BrowseGame {
  gameId: string;
  title: string;
  players: string;
  minutes: string;
  mood: string;
  rank: number | null;
  free: number;
  total: number;
  /** Where to find a free copy (or any copy when none is free). */
  shelf: string;
  hook?: { url: string; title: string };
  howto?: { url: string; title: string };
}

export interface MyLoan {
  loanId: string;
  code: string;
  title: string;
  gameId: string;
  dueOn: string;
  /** 0 = due today; 1+ = days overdue. */
  overdueDays: number;
  howto?: { url: string; title: string };
}

export interface Browse {
  games: BrowseGame[];
  mine: MyLoan[];
}

export function browseView(db: ReadDb, tgId: string, now: Date): Browse {
  const today = sgtDate(now);
  const loans = db.loans().filter((l) => l.code !== '');
  const busy = new Set(loans.filter((l) => isOpenLoan(l) || isAwaitingCrew(l)).map((l) => l.code));
  const copies = db.copies().filter((c) => c.status === 'Active');
  const games = db
    .games()
    .filter((g) => g.active)
    .map((g): BrowseGame | null => {
      const mine = copies.filter((c) => c.game_id === g.game_id);
      if (mine.length === 0) return null;
      const free = mine.filter((c) => !busy.has(c.code));
      return {
        gameId: g.game_id,
        title: g.title,
        players: g.players,
        minutes: g.minutes,
        mood: g.mood,
        rank: g.loans_rank,
        free: free.length,
        total: mine.length,
        shelf: (free[0] ?? mine[0])!.shelf,
        ...videosOf(g),
      };
    })
    .filter((g): g is BrowseGame => g !== null)
    .sort((a, b) => (a.rank ?? 9999) - (b.rank ?? 9999) || a.title.localeCompare(b.title));

  const byCode = new Map(db.copies().map((c) => [c.code, c]));
  const gameById = new Map(db.games().map((g) => [g.game_id, g]));
  const mine = loans
    .filter((l) => isOpenLoan(l) && l.tg_id === tgId)
    .map((l) => {
      const gameId = byCode.get(l.code)?.game_id ?? '';
      return {
        loanId: l.loan_id,
        code: l.code,
        title: gameById.get(gameId)?.title ?? l.code,
        gameId,
        dueOn: l.due_on,
        overdueDays: l.due_on ? Math.max(0, daysBetween(l.due_on, today)) : 0,
        ...pickHowto(gameById.get(gameId)),
      };
    })
    .sort((a, b) => b.overdueDays - a.overdueDays || a.title.localeCompare(b.title));

  return { games, mine };
}

function pickHowto(game: GameRow | undefined): { howto?: { url: string; title: string } } {
  const howto = game ? videosOf(game).howto : undefined;
  return howto ? { howto } : {};
}
