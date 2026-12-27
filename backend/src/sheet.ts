// The Sheet adapter: tabs by exact name, columns by header (never by position), the formula guard on writes,
// plain-text format on text columns, and the script lock for writes.
import { ActionError } from '../../shared/actions.ts';
import { guardText } from '../../shared/neutralise.ts';
import { BOOLEAN_COLUMNS, NUMBER_COLUMNS, OPTIONAL_COLUMNS, TABS, type RawRow, type TabName } from '../../shared/rows.ts';

/** The Sheet or the Script Properties are not set up as the runbook says. Logged; members see a short message. */
export class SetupError extends Error {}

export function openBook(sheetId: string): GasSpreadsheet {
  if (sheetId) return SpreadsheetApp.openById(sheetId);
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new SetupError('SHEET_ID is blank and the script is not attached to a Sheet.');
  return active;
}

/** Tabs added after the first deploy: created with their header row the first time they are needed. */
const AUTO_TABS: readonly TabName[] = ['Moments'];

function sheetOf(book: GasSpreadsheet, tab: TabName): GasSheet {
  const sheet = book.getSheetByName(tab);
  if (sheet) return sheet;
  if (AUTO_TABS.includes(tab)) {
    const created = book.insertSheet(tab);
    const headers = [...TABS[tab]];
    created.getRange(1, 1, 1, headers.length).setValues([headers]);
    return created;
  }
  throw new SetupError(`The Sheet has no "${tab}" tab.`);
}

function headersOf(values: GasCell[][]): string[] {
  return (values[0] ?? []).map((h) => String(h ?? '').trim());
}

function checkHeaders(tab: TabName, headers: string[]): void {
  const optional: readonly string[] = OPTIONAL_COLUMNS[tab] ?? [];
  const missing = TABS[tab].filter((h) => !headers.includes(h) && !optional.includes(h));
  if (missing.length > 0) throw new SetupError(`The "${tab}" tab is missing column(s): ${missing.join(', ')}.`);
}

/** Every data row of a tab as {header: value}. Blank rows are skipped. Extra columns are kept but ignored. */
export function readTable(book: GasSpreadsheet, tab: TabName, keep?: (values: GasCell[][]) => void): RawRow[] {
  const values = sheetOf(book, tab).getDataRange().getValues();
  keep?.(values);
  const headers = headersOf(values);
  checkHeaders(tab, headers);
  return values
    .slice(1)
    .filter((row) => row.some((v) => v !== '' && v !== null))
    .map((row) => {
      const obj: RawRow = {};
      headers.forEach((h, i) => {
        if (h) obj[h] = row[i];
      });
      return obj;
    });
}

/**
 * Appends rows, matching keys to headers by name. Text columns are set to plain text ("@") first so "2-5" or an
 * ISO timestamp is never turned into a date, and free text gets the formula guard. Call inside withScriptLock.
 */
/**
 * `known`: the tab's cells as read a moment ago under the same lock (saves reading them again to find the end).
 */
export function appendRows(book: GasSpreadsheet, tab: TabName, rows: RawRow[], known?: GasCell[][]): void {
  if (rows.length === 0) return;
  const sheet = sheetOf(book, tab);
  // One read gives both the header row and where the data ends (each read is a round trip to the Sheet).
  const values = known ?? sheet.getDataRange().getValues();
  const headers = headersOf(values);
  checkHeaders(tab, headers);
  const numbers = new Set<string>(NUMBER_COLUMNS[tab] ?? []);
  const booleans = new Set<string>(BOOLEAN_COLUMNS[tab] ?? []);
  // Only the app's own columns are written, so helper formulas and columns people add are never overwritten.
  // The new row goes after the last row with app data (helper formulas can make the sheet look longer).
  const contract = new Set<string>(TABS[tab]);
  const own = headers.map((h, i) => (contract.has(h) ? i : -1)).filter((i) => i >= 0);
  // An empty row with a checkbox reads as `false`: not data, or new rows would land below hundreds of blank ones.
  let last = 1;
  values.forEach((row, i) => {
    if (i > 0 && own.some((c) => row[c] !== '' && row[c] !== null && row[c] !== undefined && row[c] !== false)) last = i + 1;
  });
  const start = last + 1;
  // One block per run of adjacent app columns (normally one): two Sheet calls each.
  const runs: number[][] = [];
  for (const c of own) {
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1] === c - 1) run.push(c);
    else runs.push([c]);
  }
  for (const run of runs) {
    const names = run.map((c) => headers[c]!);
    const range = sheet.getRange(start, run[0]! + 1, rows.length, run.length);
    range.setNumberFormats(rows.map(() => names.map((h) => formatOf(h, numbers, booleans))));
    range.setValues(rows.map((r) => names.map((h) => toCell(r[h], numbers.has(h), booleans.has(h)))));
  }
}

function formatOf(header: string, numbers: Set<string>, booleans: Set<string>): string {
  return numbers.has(header) || booleans.has(header) ? 'General' : '@';
}

function toCell(v: unknown, isNumber: boolean, isBoolean: boolean): GasCell {
  if (v === null || v === undefined || v === '') return '';
  if (isBoolean) return v === true || v === 'TRUE' || v === 'true';
  if (isNumber) {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : '';
  }
  return guardText(String(v));
}

/** How long a write waits for another write to finish before answering "busy". */
export const LOCK_WAIT_MS = 10000;

/** Runs `fn` while holding the script lock, so two writes never interleave (SPEC US-NFR-03). */
export function withScriptLock<T>(fn: () => T): T {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) throw new ActionError('busy', 'Busy right now. Try again.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/**
 * One column's cells for several rows, found by key: one read (none with `known`) and one small write per row.
 * Does nothing when the Sheet has no such column yet.
 */
export function setNumbers(book: GasSpreadsheet, tab: TabName, keyHeader: string, header: string, byKey: ReadonlyMap<string, number>, known?: GasCell[][]): void {
  const sheet = sheetOf(book, tab);
  const values = known ?? sheet.getDataRange().getValues();
  const headers = headersOf(values);
  const key = headers.indexOf(keyHeader);
  const col = headers.indexOf(header);
  if (key < 0 || col < 0) return;
  values.forEach((row, i) => {
    const g = i > 0 ? byKey.get(String(row[key] ?? '').replace(/\s+/g, '').toUpperCase()) : undefined;
    if (g !== undefined) sheet.getRange(i + 1, col + 1, 1, 1).setValues([[g]]);
  });
}

/**
 * Sets `patch` columns on every row whose `keyHeader` cell equals `keyValue` (compared as text, so a tg_id stored
 * as a number still matches). Returns how many rows changed. Call inside withScriptLock.
 */
export function updateWhere(book: GasSpreadsheet, tab: TabName, keyHeader: string, keyValue: string, patch: RawRow): number {
  const sheet = sheetOf(book, tab);
  const values = sheet.getDataRange().getValues();
  const headers = headersOf(values);
  checkHeaders(tab, headers);
  const keyCol = headers.indexOf(keyHeader);
  const numbers = new Set<string>(NUMBER_COLUMNS[tab] ?? []);
  const booleans = new Set<string>(BOOLEAN_COLUMNS[tab] ?? []);
  // Keys are compared without case or spaces, like the app reads them (codes and game ids are upper-cased on read;
  // ids the app makes are lower-case letters only, so this never merges two different ids).
  const asText = (v: GasCell) =>
    (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v).toFixed(0) : String(v ?? '')).replace(/\s+/g, '').toUpperCase();
  const wanted = keyValue.replace(/\s+/g, '').toUpperCase();
  const cols = Object.keys(patch)
    .map((h) => headers.indexOf(h))
    .filter((c) => c >= 0);
  if (cols.length === 0) return 0;
  const first = Math.min(...cols);
  const last = Math.max(...cols);
  let changed = 0;
  values.forEach((row, i) => {
    if (i === 0 || asText(row[keyCol] ?? '') !== wanted) return;
    // One span from the first to the last patched column: unpatched cells inside it are written back unchanged.
    const span = headers.slice(first, last + 1).map((h, j) =>
      h in patch ? toCell(patch[h], numbers.has(h), booleans.has(h)) : (row[first + j] ?? ''),
    );
    const range = sheet.getRange(i + 1, first + 1, 1, last - first + 1);
    range.setNumberFormats([headers.slice(first, last + 1).map((h) => formatOf(h, numbers, booleans))]);
    range.setValues([span]);
    changed++;
  });
  return changed;
}
