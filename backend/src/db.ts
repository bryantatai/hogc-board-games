// The Sheet as a WriteDb. Each tab is read at most once per request and the Sheet is opened only when needed;
// taking the lock drops the cache, so a write always checks against fresh rows.
import {
  toCopyRow, toCrewRow, toGameRow, toLoanRow, toMemberRow, toSettingRow, type RawRow, type TabName,
} from '../../shared/rows.ts';
import type { WriteDb } from '../../shared/views.ts';
import { appendRows, readTable, updateWhere, withScriptLock } from './sheet.ts';

export function sheetDb(openBook: () => GasSpreadsheet): WriteDb {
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
  };
}
