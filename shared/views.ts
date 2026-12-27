// What each person is allowed to see. Views copy fields one by one (never spread a row), so a new Sheet column
// can't leak to members by accident.
import type { CopyView, Role, SessionData, WriteAccess } from './api.ts';
import { weighBorrowFor } from './before.ts';
import { maxGames } from './borrow.ts';
import { normaliseCode } from './codes.ts';
import { scaleReturnsFor } from './scale.ts';
import type { ReminderRow } from './messages.ts';
import type { MomentRow } from './moments.ts';
import type { AttemptRow, CopyRow, CrewRow, GameRow, LoanRow, MemberRow, SettingRow, StatusEventRow } from './rows.ts';

/** Read access to the tabs. The backend reads the Sheet; the mock API keeps arrays in memory. */
export interface ReadDb {
  games(): GameRow[];
  copies(): CopyRow[];
  loans(): LoanRow[];
  /** Only the loans that are open or waiting for a crew check: all the start-up screens need (kept small and cacheable). */
  liveLoans(): LoanRow[];
  members(): MemberRow[];
  crew(): CrewRow[];
  settings(): SettingRow[];
  attempts(): AttemptRow[];
  moments(): MomentRow[];
}

/** Writes. Every write action runs inside withLock, which also makes the reads inside it fresh. */
export interface WriteDb extends ReadDb {
  withLock<T>(fn: () => T): T;
  addMember(row: MemberRow): void;
  addLoan(row: LoanRow): void;
  setWriteAccess(tgId: string, value: WriteAccess): void;
  updateLoan(loanId: string, patch: Partial<LoanRow>): void;
  addAttempt(row: AttemptRow): void;
  /** Stores a return photo privately (Drive on the backend) and gives back its id. */
  savePhoto(base64Jpeg: string, name: string): string;
  /** A stored return photo as base64 JPEG (crew only, checked by the caller). */
  readPhoto(fileId: string): string;
  updateCopy(code: string, patch: Partial<CopyRow>): void;
  /** Copies.member_last_g, for people reading the Sheet. Never touches the crew weight. */
  noteMemberWeight(code: string, grams: number): void;
  updateGame(gameId: string, patch: Partial<GameRow>): void;
  addGame(row: GameRow): void;
  addCopies(rows: CopyRow[]): void;
  addStatusEvent(row: StatusEventRow): void;
  /** Queues a Telegram message (a Reminders row with result "queued"); a job sends it. */
  queueMessage(row: ReminderRow): void;
  addMoment(row: MomentRow): void;
  addCrew(row: CrewRow): void;
  updateCrew(tgId: string, patch: Partial<CrewRow>): void;
  updateMoment(id: string, patch: Partial<MomentRow>): void;
}

export interface Tables {
  games: GameRow[];
  copies: CopyRow[];
  loans: LoanRow[];
  members: MemberRow[];
  crew: CrewRow[];
  settings: SettingRow[];
  attempts: AttemptRow[];
  statusEvents?: StatusEventRow[];
  reminders?: ReminderRow[];
  moments?: MomentRow[];
}

/** A WriteDb over arrays in memory (mock API and tests). Writes change the arrays in place. */
export function memoryDb(t: Partial<Tables>): WriteDb {
  const tables: Tables = {
    games: t.games ?? [],
    copies: t.copies ?? [],
    loans: t.loans ?? [],
    members: t.members ?? [],
    crew: t.crew ?? [],
    settings: t.settings ?? [],
    attempts: t.attempts ?? [],
  };
  let photos = 0;
  return {
    games: () => tables.games,
    copies: () => tables.copies,
    loans: () => tables.loans,
    liveLoans: () => tables.loans.filter(isLiveLoan),
    members: () => tables.members,
    crew: () => tables.crew,
    settings: () => tables.settings,
    attempts: () => tables.attempts,
    moments: () => (t.moments ??= []),
    withLock: (fn) => fn(),
    addMember: (row) => void tables.members.push(row),
    addLoan: (row) => void tables.loans.push(row),
    setWriteAccess(tgId, value) {
      const m = tables.members.find((r) => r.tg_id === tgId);
      if (m) m.write_access = value;
    },
    updateLoan(loanId, patch) {
      const l = tables.loans.find((r) => r.loan_id === loanId);
      if (l) Object.assign(l, patch);
    },
    addAttempt: (row) => void tables.attempts.push(row),
    savePhoto: () => `memory-photo-${++photos}`,
    readPhoto: () => '/9j/' + 'A'.repeat(200),
    updateCopy(code, patch) {
      const c = tables.copies.find((r) => r.code === code);
      if (c) Object.assign(c, patch);
    },
    noteMemberWeight(code, grams) {
      const c = tables.copies.find((r) => r.code === code);
      if (c) c.member_last_g = grams;
    },
    addStatusEvent: (row) => void (t.statusEvents ??= []).push(row),
    addGame: (row) => void tables.games.push(row),
    addCopies: (rows) => void tables.copies.push(...rows),
    updateGame(gameId, patch) {
      const g = tables.games.find((r) => r.game_id === gameId);
      if (g) Object.assign(g, patch);
    },
    queueMessage: (row) => void (t.reminders ??= []).push(row),
    addMoment: (row) => void (t.moments ??= []).push(row),
    addCrew: (row) => void tables.crew.push(row),
    updateCrew(tgId, patch) {
      for (const c of tables.crew.filter((r) => r.tg_id === tgId)) Object.assign(c, patch);
    },
    updateMoment(id, patch) {
      const m = (t.moments ??= []).find((r) => r.moment_id === id);
      if (m) Object.assign(m, patch);
    },
  };
}

/** Settings value by key ("" when missing). */
export function setting(db: ReadDb, key: string): string {
  return db.settings().find((s) => s.key === key)?.value ?? '';
}

export function writeAccessOf(member: MemberRow | undefined): WriteAccess {
  const v = member?.write_access;
  return v === 'allowed' || v === 'denied' ? v : 'unknown';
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

/** Returned with a weight that looked off and not yet resolved by crew: not borrowable until crew clear it. */
export function isAwaitingCrew(l: LoanRow): boolean {
  return l.returned_at !== '' && l.check_result === 'crew' && l.resolved_at === '';
}

/** Open, or returned and waiting for a crew check: the loans that decide what is on the shelf right now. */
export function isLiveLoan(l: LoanRow): boolean {
  return isOpenLoan(l) || isAwaitingCrew(l);
}

export function sessionView(db: ReadDb, tgId: string): SessionData {
  const member = db.members().find((m) => m.tg_id === tgId);
  const role = roleOf(db.crew(), tgId);
  return {
    member: !!member,
    role,
    writeAccess: writeAccessOf(member),
    scaleReturns: scaleReturnsFor(db, role),
    weighBorrow: weighBorrowFor(db, role),
    maxGames: maxGames(db),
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
  const checking = new Set<string>();
  for (const l of db.liveLoans()) {
    if (isOpenLoan(l)) openByCode.set(l.code, l);
    else if (isAwaitingCrew(l)) checking.add(l.code);
  }
  const unavailable = (c: string) => openByCode.has(c) || checking.has(c);
  const loan = openByCode.get(code);

  const activeSiblings = copies.filter((c) => c.game_id === game.game_id && c.status === 'Active');
  const status =
    copy.status === 'Missing'
      ? 'missing'
      : copy.status === 'Inactive'
        ? 'inactive'
        : loan
          ? 'out'
          : checking.has(code)
            ? 'checking'
            : 'free';
  const mine = !!loan && loan.tg_id === tgId;

  const view: CopyView = {
    code: copy.code,
    title: game.title,
    gameId: game.game_id,
    status,
    availableCount: activeSiblings.filter((c) => !unavailable(c.code)).length,
    totalCount: activeSiblings.length,
    shelf: copy.shelf,
    location: copy.location,
    mine,
    players: game.players,
    minutes: game.minutes,
    mood: game.mood,
    ...videosOf(game),
  };
  if (loan && !mine) {
    const borrower = db.members().find((m) => m.tg_id === loan.tg_id);
    if (borrower) view.outWithInitials = initials(borrower.first_name);
  }
  return view;
}

/** Only real YouTube links are ever shown to members or opened from the app. */
export function isVideoUrl(url: string): boolean {
  return /^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)[\w-]{6,}/.test(url);
}

/** A game's approved videos (crew ticked "Watched and OK" and the link is a real YouTube link). */
export function videosOf(game: GameRow): { hook?: { url: string; title: string }; howto?: { url: string; title: string } } {
  const ok = isVideoUrl;
  return {
    ...(game.hook_ok && ok(game.hook_url) ? { hook: { url: game.hook_url, title: game.hook_title } } : {}),
    ...(game.howto_ok && ok(game.howto_url) ? { howto: { url: game.howto_url, title: game.howto_title } } : {}),
  };
}
