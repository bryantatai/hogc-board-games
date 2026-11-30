// The Sheet as a WriteDb. Each tab is read at most once per request and the Sheet is opened only when needed;
// taking the lock drops the cache, so a write always checks against fresh rows.
import {
  toAttemptRow, toMomentRow, toCopyRow, toCrewRow, toGameRow, toLoanRow, toMemberRow, toSettingRow, type RawRow, type TabName,
} from '../../shared/rows.ts';
import type { WriteDb } from '../../shared/views.ts';
import { appendRows, readTable, updateWhere, withScriptLock } from './sheet.ts';

export interface PhotoStore {
  savePhoto(base64: string, name: string): string;
  readPhoto(fileId: string): string;
}

export function sheetDb(openBook: () => GasSpreadsheet, photos: PhotoStore): WriteDb {
  let book: GasSpreadsheet | null = null;
  const open = () => (book ??= openBook());
  const cache = new Map<TabName, unknown[]>();
  function load<T>(tab: TabName, convert: (r: RawRow) => T): T[] {
    if (!cache.has(tab)) cache.set(tab, readTable(open(), tab).map(convert));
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
    withLock: (fn) =>
      withScriptLock(() => {
        cache.clear();
        return fn();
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
      updateWhere(open(), 'Copies', 'code', code, patch as RawRow);
      cache.delete('Copies');
    },
    addStatusEvent(row) {
      appendRows(open(), 'StatusEvents', [row as unknown as RawRow]);
    },
    updateGame(gameId, patch) {
      updateWhere(open(), 'Games', 'game_id', gameId, patch as RawRow);
      cache.delete('Games');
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
