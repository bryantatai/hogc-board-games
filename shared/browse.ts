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
  /** Where that same copy is kept ("Helpdesk, Level 2"); "" when not set. */
  location: string;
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
  /** Returned, but the weight looked off: crew are checking it (it leaves My games once they finish). */
  checking?: boolean;
}

export interface Browse {
  games: BrowseGame[];
  mine: MyLoan[];
  /** Today's Featured carousel (same for everyone today, new tomorrow). */
  featured: Feature[];
}

/** Why a game is featured: a crew pick, a top borrow, a hidden gem, a new arrival, a quick one, or another mood. */
export type FeatureKind = 'pick' | 'top' | 'gem' | 'new' | 'quick' | 'mood';

export interface Feature {
  gameId: string;
  kind: FeatureKind;
  /** For "top": its place in the most-borrowed list. */
  rank?: number;
}

export const FEATURED_COUNT = 5;
export const NEW_DAYS = 30;

/** "5-10" → 10, "3+" → 99, "2" → 2, unknown → 0. */
export function maxPlayers(players: string): number {
  const p = players.replace(/\(.*?\)/g, '').trim();
  if (/\d+\s*\+/.test(p)) return 99;
  const nums = p.match(/\d+/g)?.map(Number) ?? [];
  return nums.length ? Math.max(...nums) : 0;
}

/** "10-30" → 10, "15" → 15, unknown → Infinity. */
export function minMinutes(minutes: string): number {
  const nums = minutes.match(/\d+/g)?.map(Number) ?? [];
  return nums.length ? Math.min(...nums) : Infinity;
}

/** A small seeded random generator: the same day and salt always give the same sequence. */
function seeded(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/**
 * Today's mix, in this order: a crew pick (else a top-5 most borrowed), a hidden gem, a new arrival, a quick one,
 * then a game from a mood not shown yet. No game twice; games with a free copy come first; only games with a hook.
 */
export function dailyFeatured(games: BrowseGame[], crewPicks: string[], newIds: ReadonlySet<string>, day: string): Feature[] {
  const used = new Set<string>();
  const out: Feature[] = [];
  const hooked = games.filter((g) => g.pitch);
  const rankOf = new Map(games.map((g, i) => [g.gameId, i + 1]));
  const pick = (kind: FeatureKind, candidates: BrowseGame[]): boolean => {
    const fresh = candidates.filter((g) => !used.has(g.gameId));
    const free = fresh.filter((g) => g.free > 0);
    const pool = free.length > 0 ? free : fresh;
    if (pool.length === 0) return false;
    const g = pool[Math.floor(seeded(`${day}:${kind}:${out.length}`)() * pool.length)]!;
    used.add(g.gameId);
    out.push(kind === 'top' ? { gameId: g.gameId, kind, rank: rankOf.get(g.gameId)! } : { gameId: g.gameId, kind });
    return true;
  };
  const picks = crewPicks.map((id) => games.find((g) => g.gameId === id)).filter((g): g is BrowseGame => !!g);
  if (!pick('pick', picks)) pick('top', hooked.slice(0, 5));
  const half = Math.ceil(games.length / 2);
  pick('gem', hooked.filter((g) => (rankOf.get(g.gameId) ?? 0) > half));
  pick('new', hooked.filter((g) => newIds.has(g.gameId)));
  pick('quick', hooked.filter((g) => minMinutes(g.minutes) <= 15));
  while (out.length < FEATURED_COUNT) {
    const shownMoods = new Set(out.map((f) => games.find((g) => g.gameId === f.gameId)?.mood));
    const other = hooked.filter((g) => g.mood && !shownMoods.has(g.mood));
    if (!pick('mood', other.length > 0 ? other : hooked)) break;
  }
  return out;
}

/** Catalogue notes like "(Game not identified …)" are not hooks. */
export function pitchOf(pitch: string): string {
  const p = pitch.trim();
  return p.startsWith('(') ? '' : p;
}

export function browseView(db: ReadDb, tgId: string, now: Date): Browse {
  const today = sgtDate(now);
  const loans = db.liveLoans().filter((l) => l.code !== '');
  const busy = new Set(loans.filter((l) => isOpenLoan(l) || isAwaitingCrew(l)).map((l) => l.code));
  const copies = db.copies().filter((c) => c.status === 'Active');
  const games = db
    .games()
    .filter((g) => g.active)
    .map((g): BrowseGame | null => {
      const mine = copies.filter((c) => c.game_id === g.game_id);
      if (mine.length === 0) return null;
      const free = mine.filter((c) => !busy.has(c.code));
      const where = (free[0] ?? mine[0])!;
      return {
        gameId: g.game_id,
        title: g.title,
        players: g.players,
        minutes: g.minutes,
        mood: g.mood,
        rank: g.loans_rank,
        free: free.length,
        total: mine.length,
        shelf: where.shelf,
        location: where.location,
        pitch: pitchOf(g.pitch),
        boxPhoto: g.box_photo_file_id !== '',
        ...videosOf(g),
      };
    })
    .filter((g): g is BrowseGame => g !== null)
    .sort((a, b) => (a.rank ?? 9999) - (b.rank ?? 9999) || a.title.localeCompare(b.title));

  const byCode = new Map(db.copies().map((c) => [c.code, c]));
  const gameById = new Map(db.games().map((g) => [g.game_id, g]));
  const waiting = (l: (typeof loans)[number]) => !!l.returned_at && l.check_result === 'crew' && !l.resolved_at;
  const mine = loans
    .filter((l) => l.tg_id === tgId && (isOpenLoan(l) || waiting(l)))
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
        ...(waiting(l) ? { checking: true, overdueDays: 0 } : {}),
      };
    })
    .sort((a, b) => Number(!!a.checking) - Number(!!b.checking) || b.overdueDays - a.overdueDays || a.title.localeCompare(b.title));

  const ids = new Set(games.map((g) => g.gameId));
  const picks = setting(db, 'featured')
    .split(/[\s,]+/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => ids.has(s));
  // New arrivals: copies crew added in the app in the last NEW_DAYS days.
  const since = sgtDate(new Date(now.getTime() - NEW_DAYS * 86_400_000));
  const newIds = new Set(
    db
      .copies()
      .filter((c) => c.status_reason === 'Added (crew)' && c.updated_at.slice(0, 10) >= since)
      .map((c) => c.game_id),
  );
  return { games, mine, featured: dailyFeatured(games, picks, newIds, today) };
}

function pickHowto(game: GameRow | undefined): { howto?: { url: string; title: string } } {
  const howto = game ? videosOf(game).howto : undefined;
  return howto ? { howto } : {};
}
