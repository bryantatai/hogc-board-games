// What each person is allowed to see. Views copy fields one by one (never spread a row), so a new Sheet column
// can't leak to members by accident.
import type { CopyView, Role, SessionData } from './api.ts';
import { normaliseCode } from './codes.ts';
import type { CopyRow, CrewRow, GameRow, LoanRow, MemberRow } from './rows.ts';

/** Read access to the tabs. The backend reads the Sheet; the mock API keeps arrays in memory. */
export interface ReadDb {
  games(): GameRow[];
  copies(): CopyRow[];
  loans(): LoanRow[];
  members(): MemberRow[];
  crew(): CrewRow[];
}

export interface Tables {
  games: GameRow[];
  copies: CopyRow[];
  loans: LoanRow[];
  members: MemberRow[];
  crew: CrewRow[];
}

/** A ReadDb over arrays in memory (mock API and tests). */
export function memoryDb(t: Partial<Tables>): ReadDb {
  return {
    games: () => t.games ?? [],
    copies: () => t.copies ?? [],
    loans: () => t.loans ?? [],
    members: () => t.members ?? [],
    crew: () => t.crew ?? [],
  };
}

/** Role from the Crew tab: an active row with role "ic" or "crew". Anyone else is a member. */
export function roleOf(crew: readonly CrewRow[], tgId: string): Role {
  const row = crew.find((r) => r.tg_id === tgId && r.active);
  if (row?.role === 'ic') return 'ic';
  if (row?.role === 'crew') return 'crew';
  return 'member';
}

/** "Jia Hui" → "J.H.", "bryan" → "B.". At most two letters. */
export function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => `${[...w][0]!.toLocaleUpperCase()}.`);
  return letters.length > 0 ? letters.join('') : '?';
}

export function isOpenLoan(l: LoanRow): boolean {
  return l.code !== '' && l.returned_at === '';
}

export function sessionView(db: ReadDb, tgId: string): SessionData {
  return {
    member: db.members().some((m) => m.tg_id === tgId),
    role: roleOf(db.crew(), tgId),
  };
}

/** The copy as `tgId` may see it, or null when it doesn't exist for them (unknown code, or Inactive for members). */
export function copyView(db: ReadDb, tgId: string, rawCode: string): CopyView | null {
  const code = normaliseCode(rawCode);
  if (!code) return null;
  const copies = db.copies();
  const copy = copies.find((c) => c.code === code);
  if (!copy) return null;
  const game = db.games().find((g) => g.game_id === copy.game_id);
  if (!game) return null;

  const isCrew = roleOf(db.crew(), tgId) !== 'member';
  if (!isCrew && (copy.status === 'Inactive' || !game.active)) return null;

  const openByCode = new Map<string, LoanRow>();
  for (const l of db.loans()) if (isOpenLoan(l)) openByCode.set(l.code, l);
  const loan = openByCode.get(code);

  const activeSiblings = copies.filter((c) => c.game_id === game.game_id && c.status === 'Active');
  const status =
    copy.status === 'Missing' ? 'missing' : copy.status === 'Inactive' ? 'inactive' : loan ? 'out' : 'free';
  const mine = !!loan && loan.tg_id === tgId;

  const view: CopyView = {
    code: copy.code,
    title: game.title,
    gameId: game.game_id,
    status,
    availableCount: activeSiblings.filter((c) => !openByCode.has(c.code)).length,
    totalCount: activeSiblings.length,
    shelf: copy.shelf,
    mine,
    players: game.players,
    minutes: game.minutes,
    mood: game.mood,
  };
  if (loan && !mine) {
    const borrower = db.members().find((m) => m.tg_id === loan.tg_id);
    if (borrower) view.outWithInitials = initials(borrower.first_name);
  }
  return view;
}
