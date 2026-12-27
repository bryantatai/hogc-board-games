// The Sheet as a WriteDb. Each tab is read at most once per request and the Sheet is opened only when needed;
// taking the lock drops the per-request copies, so a write always checks against fresh rows.
import {
  toAttemptRow, toMomentRow, toCopyRow, toCrewRow, toGameRow, toLoanRow, toMemberRow, toSettingRow, type LoanRow, type RawRow, type TabName,
} from '../../shared/rows.ts';
import { isLiveLoan, type WriteDb } from '../../shared/views.ts';
import { SetupError, appendRows, readTable, setNumbers, updateWhere, withScriptLock } from './sheet.ts';

export interface PhotoStore {
  savePhoto(base64: string, name: string): string;
  readPhoto(fileId: string): string;
}

/**
 * The script cache (Apps Script CacheService). Opening the Sheet and reading a tab costs a second or more, so
 * reads that only put a screen up skip the Sheet when they can:
 *  - Games, Copies and Settings are cached for every read outside a write.
 *  - Members, Crew and the live loans (open, or waiting for a crew check) are cached only for the start-up reads
 *    (`startup: true`: boot, browse, copy.get, session, and the crew dashboard's every-few-seconds crew.live and its
 *    scale reads, which show no member data). Other crew actions and the dashboard always read the Sheet, so
 *    removing someone's crew access stops their crew actions at once.
 * A write through the app drops the cached tab at once; so does a hand edit of a cell (the onEdit trigger) and a
 * row added or deleted by hand (the onSheetChange trigger). Only changes no person typed (another script, an
 * import) wait, at most CACHE_SECONDS. Writes never read the
 * cache: inside the lock everything comes fresh from the Sheet.
 */
const BASE = ['Games', 'Copies', 'Settings'] as const;
const STARTUP = ['Members', 'Crew', 'Loans:live'] as const;
type CacheName = (typeof BASE)[number] | (typeof STARTUP)[number];
export const CACHE_SECONDS = 120;
/** Every tab that has a cached copy. */
export const CACHED_TABS: readonly TabName[] = ['Games', 'Copies', 'Settings', 'Members', 'Crew', 'Loans'];
/** A cached value is split into parts under Apps Script's 100 KB limit; bigger tabs than this are not cached. */
const PART_CHARS = 90_000;
const MAX_PARTS = 10;
const tabOf = (name: CacheName): TabName => (name === 'Loans:live' ? 'Loans' : name);
const verKey = (tab: TabName) => `ver:${tab}`;
/** The cached copy is stored under the tab's current version, so a read that raced a write can't be served later. */
const partKey = (name: CacheName, ver: string, i: number) => `tab:v3:${name}:${ver}:${i}`;

function sharedCache(): GasCache | null {
  try {
    return CacheService.getScriptCache();
  } catch {
    return null;
  }
}

/** Marks tabs as changed, so no cached copy of them is served again. */
export function dropCached(tabs: readonly TabName[], cache: GasCache | null = sharedCache()): void {
  if (!cache || tabs.length === 0) return;
  const ver = String(Date.now()) + Math.random().toString(36).slice(2, 6);
  try {
    cache.putAll(Object.fromEntries(tabs.map((t) => [verKey(t), ver])), 21_600);
  } catch {
    // The cache is a speed-up only: the copies expire by themselves.
  }
}

export interface DbOptions {
  /** A start-up read (boot, browse, copy.get, session): Members, Crew and the live loans may come from the cache. */
  startup?: boolean;
  /**
   * A member's own write (borrow, return, a Moment): inside the lock, Games, Settings, Crew and Members may come
   * from the cache (kept right by app writes and the Sheet's edit triggers). What decides the write (Loans, Copies,
   * ReturnAttempts) is still read from the Sheet. Crew actions never set this.
   */
  memberWrite?: boolean;
}

/** What a member's write may take from the cache while it holds the lock. */
const TRUSTED_IN_LOCK: readonly string[] = ['Games', 'Settings', 'Crew', 'Members'];
/** New rows for these tabs are collected during a write and added in one go per tab just before the lock is released. */
const BUFFERED: readonly TabName[] = ['Loans', 'Members', 'ReturnAttempts', 'Reminders', 'StatusEvents', 'Moments'];

export function sheetDb(openBook: () => GasSpreadsheet, photos: PhotoStore, opts: DbOptions = {}): WriteDb {
  let book: GasSpreadsheet | null = null;
  const open = () => (book ??= openBook());
  const cache = new Map<string, unknown[]>();
  const shared = sharedCache();
  const names: readonly CacheName[] = opts.startup ? [...BASE, ...STARTUP] : opts.memberWrite ? [...BASE, 'Crew', 'Members'] : BASE;
  let locked = false;
  /** What the script cache held when this request first asked: versions, and the rows found under them. */
  let fetched: { vers: Record<string, string>; hits: Map<CacheName, unknown[]> } | null = null;

  /** Two calls to the cache for everything this request may need (each call is a round trip). */
  function fetchShared(): NonNullable<typeof fetched> {
    if (fetched) return fetched;
    const out = { vers: {} as Record<string, string>, hits: new Map<CacheName, unknown[]>() };
    try {
      const vers = shared!.getAll(names.map((n) => verKey(tabOf(n))));
      for (const n of names) out.vers[n] = vers[verKey(tabOf(n))] ?? '0';
      const keys = names.flatMap((n) => Array.from({ length: MAX_PARTS }, (_, i) => partKey(n, out.vers[n]!, i)));
      const parts = shared!.getAll(keys);
      for (const n of names) {
        const first = parts[partKey(n, out.vers[n]!, 0)];
        if (!first) continue;
        const bar = first.indexOf('|');
        const count = Number(first.slice(0, bar));
        let text = first.slice(bar + 1);
        let whole = Number.isInteger(count) && count >= 1 && count <= MAX_PARTS;
        for (let i = 1; whole && i < count; i++) {
          const p = parts[partKey(n, out.vers[n]!, i)];
          if (p === undefined) whole = false;
          else text += p;
        }
        if (whole) out.hits.set(n, JSON.parse(text) as unknown[]);
      }
    } catch (err) {
      console.warn(`cache read failed: ${err instanceof Error ? err.message : String(err)}`);
      out.hits.clear();
    }
    return (fetched = out);
  }

  function store(name: CacheName, ver: string, rows: unknown[]): void {
    try {
      // Non-ASCII is escaped so characters = bytes when measured against the size limit.
      const text = JSON.stringify(rows).replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
      const count = Math.ceil((text.length + 2) / PART_CHARS) || 1;
      if (count > MAX_PARTS) return;
      const values: Record<string, string> = {};
      for (let i = 0; i < count; i++) {
        const piece = text.slice(i * PART_CHARS, (i + 1) * PART_CHARS);
        values[partKey(name, ver, i)] = i === 0 ? `${count}|${piece}` : piece;
      }
      shared!.putAll(values, CACHE_SECONDS);
    } catch (err) {
      console.warn(`cache write failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** Converted rows under `name`: the script cache when allowed and present, else the Sheet (then cached). */
  function load<T>(name: string, read: () => T[]): T[] {
    if (!cache.has(name)) {
      const inLockOk = !locked || (opts.memberWrite === true && TRUSTED_IN_LOCK.includes(name));
      const cacheable = shared && inLockOk && (names as readonly string[]).includes(name);
      if (!cacheable) cache.set(name, read());
      else {
        const { vers, hits } = fetchShared();
        const hit = hits.get(name as CacheName);
        if (hit) cache.set(name, hit);
        else {
          const fresh = read();
          store(name as CacheName, vers[name]!, fresh);
          cache.set(name, fresh);
        }
      }
    }
    return cache.get(name) as T[];
  }
  /** Rows waiting to be added to the Sheet at the end of this write (already visible to the reads in it). */
  const pending = new Map<TabName, RawRow[]>();
  /**
   * Copies.member_last_g cells to write at the end of this write. The app itself never reads that column, so the
   * cached Copies stay good (dropping them on every borrow would slow the next person's start-up).
   */
  const weights = new Map<string, number>();
  /** A tab's cells as read inside this lock: lets the rows added at the end skip reading the tab again. */
  const raw = new Map<TabName, GasCell[][]>();
  const table = <T>(tab: TabName, convert: (r: RawRow) => T) =>
    load(tab, () => [
      ...readTable(open(), tab, locked ? (v) => raw.set(tab, v) : undefined).map(convert),
      ...((pending.get(tab) ?? []) as unknown as T[]),
    ]);

  /** Tabs written during this request; their cached copies are dropped when the lock is released. */
  const dirty = new Set<TabName>();
  const flush = () => {
    if (dirty.size === 0) return;
    dropCached([...dirty], shared);
    dirty.clear();
    fetched = null;
  };
  const forget = (tab: TabName) => {
    for (const k of [...cache.keys()]) if (k === tab || k.startsWith(`${tab}:`)) cache.delete(k);
    dirty.add(tab);
    if (!locked) flush();
  };
  /** Marks a tab as written (its shared copy is dropped at the end) while keeping this request's own rows. */
  const touch = (tab: TabName) => {
    for (const k of [...cache.keys()]) if (k.startsWith(`${tab}:`)) cache.delete(k);
    dirty.add(tab);
    if (!locked) flush();
  };
  /**
   * Adds rows. Inside a write they are kept until the lock is about to be released, then written with one Sheet
   * read per tab (so three games cost the same as one, and a write that fails half-way adds nothing).
   */
  const add = (tab: TabName, rows: object[]) => {
    if (!locked || !BUFFERED.includes(tab)) {
      appendRows(open(), tab, rows as RawRow[]);
      forget(tab);
      return;
    }
    pending.set(tab, [...(pending.get(tab) ?? []), ...(rows as RawRow[])]);
    (cache.get(tab) as object[] | undefined)?.push(...rows);
    touch(tab);
  };
  const writePending = () => {
    for (const [tab, rows] of pending) {
      appendRows(open(), tab, rows, raw.get(tab));
      raw.delete(tab);
    }
    pending.clear();
    if (weights.size > 0) setNumbers(open(), 'Copies', 'code', 'member_last_g', weights, raw.get('Copies'));
    weights.clear();
  };
  /** Changes rows already in the Sheet; this request's own copy of them is patched the same way. */
  const change = (tab: TabName, keyHeader: string, keyValue: string, patch: object): number => {
    if (pending.has(tab)) writePending();
    const n = updateWhere(open(), tab, keyHeader, keyValue, patch as RawRow);
    raw.delete(tab);
    for (const row of (cache.get(tab) ?? []) as Record<string, unknown>[]) if (String(row[keyHeader]) === keyValue) Object.assign(row, patch);
    touch(tab);
    return n;
  };
  return {
    games: () => table('Games', toGameRow),
    copies: () => table('Copies', toCopyRow),
    loans: () => table('Loans', toLoanRow),
    // If the whole tab was already read in this request, filter that; else the cached short list (or the Sheet).
    liveLoans: () =>
      cache.has('Loans')
        ? (cache.get('Loans') as LoanRow[]).filter(isLiveLoan)
        : load('Loans:live', () => readTable(open(), 'Loans').map(toLoanRow).filter(isLiveLoan)),
    members: () => table('Members', toMemberRow),
    crew: () => table('Crew', toCrewRow),
    settings: () => table('Settings', toSettingRow),
    attempts: () => table('ReturnAttempts', toAttemptRow),
    moments: () => table('Moments', toMomentRow),
    // Inside a write: read fresh from the Sheet (see DbOptions.memberWrite for the one exception).
    withLock: (fn) =>
      withScriptLock(() => {
        cache.clear();
        pending.clear();
        weights.clear();
        raw.clear();
        fetched = null;
        locked = true;
        try {
          const out = fn();
          writePending();
          return out;
        } finally {
          // If the action failed, its collected rows are dropped: nothing half-written.
          pending.clear();
          weights.clear();
          raw.clear();
          locked = false;
          flush();
        }
      }),
    addMember: (row) => add('Members', [row]),
    addLoan: (row) => add('Loans', [row]),
    setWriteAccess(tgId, value) {
      change('Members', 'tg_id', tgId, { write_access: value });
    },
    updateLoan(loanId, patch) {
      change('Loans', 'loan_id', loanId, patch);
    },
    addAttempt: (row) => add('ReturnAttempts', [row]),
    savePhoto: photos.savePhoto,
    readPhoto: photos.readPhoto,
    updateCopy(code, patch) {
      const n = updateWhere(open(), 'Copies', 'code', code, patch as RawRow);
      forget('Copies');
      if (n === 0) throw new SetupError(`Copies row ${code} not found for an update.`);
    },
    noteMemberWeight: (code, grams) => void weights.set(code, grams),
    addStatusEvent: (row) => add('StatusEvents', [row]),
    addGame(row) {
      appendRows(open(), 'Games', [row as unknown as RawRow]);
      forget('Games');
    },
    addCopies(rows) {
      appendRows(open(), 'Copies', rows as unknown as RawRow[]);
      forget('Copies');
    },
    updateGame(gameId, patch) {
      const n = updateWhere(open(), 'Games', 'game_id', gameId, patch as RawRow);
      forget('Games');
      if (n === 0) throw new SetupError(`Games row ${gameId} not found for an update.`);
    },
    addMoment: (row) => add('Moments', [row]),
    addCrew: (row) => add('Crew', [row]),
    updateCrew(tgId, patch) {
      change('Crew', 'tg_id', tgId, patch);
    },
    updateMoment(id, patch) {
      change('Moments', 'moment_id', id, patch);
    },
    queueMessage: (row) => add('Reminders', [row]),
  };
}

/**
 * Fills whatever is missing from the start-up cache (called by the every-minute job), so a person opening the app
 * rarely has to wait for the Sheet. Two cache calls when everything is already there.
 */
export function warmStartupCache(openBook: () => GasSpreadsheet): void {
  const none = (): never => {
    throw new Error('no photos here');
  };
  const db = sheetDb(openBook, { savePhoto: none, readPhoto: none }, { startup: true });
  db.games();
  db.copies();
  db.settings();
  db.members();
  db.crew();
  db.liveLoans();
}
