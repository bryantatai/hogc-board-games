// What a member browses: every game with live availability (Find, Where is it) and their own open loans
// (My games). Never contains weights, tolerances or other members' names.
import { daysBetween } from './dashboard.ts';
import type { GameRow } from './rows.ts';
import { sgtDate } from './time.ts';
import { isAwaitingCrew, isOpenLoan, setting, videosOf, type ReadDb } from './views.ts';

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
  /** The one-line hook (the catalogue pitch); "" when there is none. */
  pitch: string;
  /** Crew took a box photo (shown instead of the publisher cover). */
  boxPhoto: boolean;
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
  /** Game ids for the Featured carousel: Settings "featured" (crew picks), else the most borrowed. */
  featured: string[];
  /** true when the featured list came from crew picks. */
  crewPicks: boolean;
}

export const FEATURED_DEFAULT = 4;

/** Catalogue notes like "(Game not identified …)" are not hooks. */
export function pitchOf(pitch: string): string {
  const p = pitch.trim();
  return p.startsWith('(') ? '' : p;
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
        pitch: pitchOf(g.pitch),
        boxPhoto: g.box_photo_file_id !== '',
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

  const ids = new Set(games.map((g) => g.gameId));
  const picks = setting(db, 'featured')
    .split(/[\s,]+/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => ids.has(s));
  const featured = picks.length > 0 ? picks : games.filter((g) => g.pitch).slice(0, FEATURED_DEFAULT).map((g) => g.gameId);
  return { games, mine, featured, crewPicks: picks.length > 0 };
}

function pickHowto(game: GameRow | undefined): { howto?: { url: string; title: string } } {
  const howto = game ? videosOf(game).howto : undefined;
  return howto ? { howto } : {};
}
