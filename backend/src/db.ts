// ReadDb over the Sheet. Each tab is read at most once per request, and the Sheet is opened only when needed.
import { toCopyRow, toCrewRow, toGameRow, toLoanRow, toMemberRow, type RawRow, type TabName } from '../../shared/rows.ts';
import type { ReadDb } from '../../shared/views.ts';
import { readTable } from './sheet.ts';

export function sheetDb(openBook: () => GasSpreadsheet): ReadDb {
  let book: GasSpreadsheet | null = null;
  const cache = new Map<TabName, unknown[]>();
  function load<T>(tab: TabName, convert: (r: RawRow) => T): T[] {
    if (!cache.has(tab)) {
      book ??= openBook();
      cache.set(tab, readTable(book, tab).map(convert));
    }
    return cache.get(tab) as T[];
  }
  return {
    games: () => load('Games', toGameRow),
    copies: () => load('Copies', toCopyRow),
    loans: () => load('Loans', toLoanRow),
    members: () => load('Members', toMemberRow),
    crew: () => load('Crew', toCrewRow),
  };
}
