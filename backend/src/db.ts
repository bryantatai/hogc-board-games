// The Sheet as a WriteDb. Each tab is read at most once per request and the Sheet is opened only when needed;
// taking the lock drops the cache, so a write always checks against fresh rows.
import {
  toAttemptRow, toMomentRow, toCopyRow, toCrewRow, toGameRow, toLoanRow, toMemberRow, toSettingRow, type RawRow, type TabName,
} from '../../shared/rows.ts';
import type { WriteDb } from '../../shared/views.ts';
import { SetupError, appendRows, readTable, updateWhere, withScriptLock } from './sheet.ts';

export interface PhotoStore {
  savePhoto(base64: string, name: string): string;
  readPhoto(fileId: string): string;
}

/**
 * Tabs that change rarely (the catalogue, crew, settings) are also kept in Apps Script's cache for a minute, so most
 * requests skip reading them. Writes through the app drop the cached copy at once; hand edits in the Sheet show up
 * within CACHE_SECONDS. Loans, Members and the rest are always read fresh.
 */
// Crew is not cached: removing someone's crew access must take effect at once.
const SHARED: readonly TabName[] = ['Games', 'Copies', 'Settings'];
export const CACHE_SECONDS = 60;
const verKey = (tab: TabName) => `ver:${tab}`;
/** The cached copy is stored under the tab's current version, so a read that raced a write can't be served later. */
const cacheKey = (tab: TabName, ver: string) => `tab:v2:${tab}:${ver}`;

function sharedCache(): GasCache | null {
  try {
    return CacheService.getScriptCache();
  } catch {
    return null;
  }
}

export function sheetDb(openBook: () => GasSpreadsheet, photos: PhotoStore): WriteDb {
  let book: GasSpreadsheet | null = null;
  const open = () => (book ??= openBook());
  const cache = new Map<TabName, unknown[]>();
  const shared = sharedCache();
  /** Raw rows for a tab: the script cache for SHARED tabs (outside a write), else the Sheet. */
  function rows(tab: TabName): RawRow[] {
    if (shared && SHARED.includes(tab) && !locked) {
      const ver = shared.get(verKey(tab)) ?? '0';
      const hit = shared.get(cacheKey(tab, ver));
      if (hit) return JSON.parse(hit) as RawRow[];
      const fresh = readTable(open(), tab);
      const text = JSON.stringify(fresh);
      if (text.length < 90_000) shared.put(cacheKey(tab, ver), text, CACHE_SECONDS);
      return fresh;
    }
    return readTable(open(), tab);
  }
  const forget = (tab: TabName) => {
    cache.delete(tab);
    if (SHARED.includes(tab)) shared?.put(verKey(tab), String(Date.now()) + Math.random().toString(36).slice(2, 6), 21_600);
  };
  let locked = false;
  function load<T>(tab: TabName, convert: (r: RawRow) => T): T[] {
    if (!cache.has(tab)) cache.set(tab, rows(tab).map(convert));
    return cache.get(tab) as T[];
  }
  return {
    games: () => load('Games', toGameRow),
    copies: () => load('Copies', toCopyRow),
    loans: () => load('Loans', toLoanRow),
    members: () => load('Members', toMemberRow),
    crew: () => load('Crew', toCrewRow),
    settings: () => load('Settings', toSettingRow),
    attempts: () => load('ReturnAttempts', toAttemptRow),
    moments: () => load('Moments', toMomentRow),
    // Inside a write: everything is read fresh from the Sheet (never from the shared cache).
    withLock: (fn) =>
      withScriptLock(() => {
        cache.clear();
        locked = true;
        try {
          return fn();
        } finally {
          locked = false;
        }
      }),
    addMember(row) {
      appendRows(open(), 'Members', [row as unknown as RawRow]);
      cache.delete('Members');
    },
    addLoan(row) {
      appendRows(open(), 'Loans', [row as unknown as RawRow]);
      cache.delete('Loans');
    },
    setWriteAccess(tgId, value) {
      updateWhere(open(), 'Members', 'tg_id', tgId, { write_access: value });
      cache.delete('Members');
    },
    updateLoan(loanId, patch) {
      updateWhere(open(), 'Loans', 'loan_id', loanId, patch as RawRow);
      cache.delete('Loans');
    },
    addAttempt(row) {
      appendRows(open(), 'ReturnAttempts', [row as unknown as RawRow]);
      cache.delete('ReturnAttempts');
    },
    savePhoto: photos.savePhoto,
    readPhoto: photos.readPhoto,
    updateCopy(code, patch) {
      const n = updateWhere(open(), 'Copies', 'code', code, patch as RawRow);
      forget('Copies');
      if (n === 0) throw new SetupError(`Copies row ${code} not found for an update.`);
    },
    addStatusEvent(row) {
      appendRows(open(), 'StatusEvents', [row as unknown as RawRow]);
    },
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
    addMoment(row) {
      appendRows(open(), 'Moments', [row as unknown as RawRow]);
      cache.delete('Moments');
    },
    updateMoment(id, patch) {
      updateWhere(open(), 'Moments', 'moment_id', id, patch as RawRow);
      cache.delete('Moments');
    },
    queueMessage(row) {
      appendRows(open(), 'Reminders', [row as unknown as RawRow]);
    },
  };
}
