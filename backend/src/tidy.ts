// Applies tidy-plan.ts to the live Sheet: Guide tab, header styling and notes, drop-downs / tick boxes, hidden
// technical columns, helper columns, highlight rules, and the data clean-up. Safe to run again (it replaces what it
// set before). Runs once automatically per TIDY_VERSION (from sendQueued); also runnable from the editor: tidySheet.
import { TABS, type TabName } from '../../shared/rows.ts';
import { readConfig } from './config.ts';
import { dropCached } from './db.ts';
import { openBook, withScriptLock } from './sheet.ts';
import { CLEAN, GUIDE_TAB, STYLE, TIDY_VERSION, columnLetter, headerColour, helpersFor, highlightsFor } from './tidy-plan.ts';

const HELPER_MARK = '↳';
const PROTECT_NOTE = 'HOGC header row (rename = the app stops working)';

const GUIDE: string[][] = [
  ['HOGC Board Games: how this Sheet works'],
  [''],
  ['The app reads and writes this Sheet. Most changes are easier in the app (Crew dashboard): shelves, statuses, checks, videos, moments.'],
  ['Do not rename tabs or the header row (row 1). Moving columns is fine. Grey "↳ … (auto)" columns are filled in automatically: do not type in them.'],
  [''],
  ['Games: one row per game (title, players, minutes, mood, hook line, videos and their "watched and OK" ticks).'],
  ['Copies: one row per box. code = the QR sticker. status Active / Inactive / Missing. weight_g = the crew weight; member_last_g (blue) = the last weight a member took.'],
  ['Members: people who borrowed (Telegram id, first name, CG). Hidden columns hold technical details.'],
  ['Loans: every borrow. returned_at blank = still out. Red = overdue, yellow = due today, orange = crew must check. Blue columns = weights members took.'],
  ['ReturnAttempts: each return try (typed grams, scale photo, verdict).'],
  ['StatusEvents: history of status changes (who, why).'],
  ['Reminders: every bot message (sent / skipped / error).'],
  ['Crew: who has crew access (tick active). role ic = Helpdesk in charge.'],
  ['Settings: tolerance_default_g, reminder hours, featured (crew picks for the Featured carousel), …'],
  ['Health: daily counts (no personal data).'],
  ['Moments: shared photos; yellow = waiting for crew. Approve or hide them in the app.'],
  [''],
  ['Hover a header cell to see what the column means. Full guide: docs/07-release/maintainer-runbook.md in the repo.'],
];

function headerRow(sheet: GasSheet): string[] {
  const n = Math.max(1, sheet.getLastColumn());
  return sheet.getRange(1, 1, 1, n).getValues()[0]!.map((h) => String(h ?? '').trim());
}

function guideTab(book: GasSpreadsheet): void {
  const sheet = book.getSheetByName(GUIDE_TAB) ?? book.insertSheet(GUIDE_TAB, 0);
  sheet.getRange(1, 1, GUIDE.length, 1).setValues(GUIDE);
  sheet.getRange(1, 1).setFontWeight('bold').setFontSize(16);
  sheet.setColumnWidth(1, 980);
  sheet.getRange(1, 1, GUIDE.length, 1).setWrap(true);
  sheet.setTabColor('#111111');
}

/** Trims and normalises the columns in CLEAN; writes a column back only when something changed. Returns cells fixed. */
function cleanse(sheet: GasSheet, tab: TabName, headers: string[]): number {
  const rules = CLEAN[tab];
  if (!rules) return 0;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  let fixed = 0;
  for (const [name, fix] of Object.entries(rules)) {
    const c = headers.indexOf(name) + 1;
    if (c < 1) continue;
    const range = sheet.getRange(2, c, lastRow - 1, 1);
    const values = range.getValues();
    let changed = false;
    const next = values.map(([v]) => {
      if (v === '' || v === null) return [v];
      const w = fix(v);
      if (w !== v) {
        changed = true;
        fixed++;
      }
      return [w as GasCell];
    });
    if (changed) range.setValues(next);
  }
  return fixed;
}

function styleTab(book: GasSpreadsheet, tab: TabName, all: Record<TabName, string[]>): void {
  const sheet = book.getSheetByName(tab);
  if (!sheet) return;
  const style = STYLE[tab];
  let headers = all[tab];

  // Helper columns: reuse an existing "↳ …" column with the same header, else add after the last column.
  for (const h of helpersFor(tab, all)) {
    let c = headers.indexOf(h.header) + 1;
    if (c < 1) c = headers.length + 1;
    sheet.getRange(1, c).setFormula(h.formula);
    sheet.getRange(1, c, 1, 1).setBackground('#EBEBE7');
    headers = headerRow(sheet);
  }
  const n = headers.length;
  const maxRows = Math.max(2, sheet.getMaxRows());

  sheet.setTabColor(style.color);
  sheet.setFrozenRows(1);
  const head = sheet.getRange(1, 1, 1, n);
  head.setFontWeight('bold');
  headers.forEach((h, i) => {
    const cell = sheet.getRange(1, i + 1);
    if (h.startsWith(HELPER_MARK)) cell.setBackground('#EBEBE7').setFontColor('#5c5c58').setNote('Filled in automatically. Do not type here.');
    else cell.setBackground(headerColour(tab, h)).setFontColor('#111111').setNote(style.notes[h] ?? '');
  });

  for (const p of sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE)) {
    if (p.getDescription() === PROTECT_NOTE) p.remove();
  }
  head.protect().setDescription(PROTECT_NOTE).setWarningOnly(true);

  const at = (name: string) => headers.indexOf(name) + 1;
  for (const [name, list] of Object.entries(style.lists ?? {})) {
    if (at(name) < 1) continue;
    const rule = SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build();
    sheet.getRange(2, at(name), maxRows - 1, 1).setDataValidation(rule);
  }
  for (const name of style.checkboxes ?? []) {
    if (at(name) < 1) continue;
    sheet.getRange(2, at(name), maxRows - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
  }

  const rows = sheet.getRange(2, 1, maxRows - 1, n);
  sheet.setConditionalFormatRules(
    highlightsFor(tab, all).map((h) => SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(h.formula).setBackground(h.background).setRanges([h.column ? sheet.getRange(2, at(h.column), maxRows - 1, 1) : rows]).build()),
  );

  sheet.autoResizeColumns(1, n);
  for (const name of ['pitch', 'hook_url', 'howto_url', 'hook_title', 'howto_title', 'status_reason', 'caption']) {
    if (at(name) > 0) sheet.setColumnWidth(at(name), 240);
  }
  for (const name of style.hidden) if (at(name) > 0) sheet.hideColumns(at(name));
}

/** Tidies every tab. Returns a short report (also logged). */
export function tidySheet(): string {
  const cfg = readConfig();
  const book = openBook(cfg.sheetId);
  return withScriptLock(() => {
    const tabs = (Object.keys(TABS) as TabName[]).filter((t) => book.getSheetByName(t));
    const all = {} as Record<TabName, string[]>;
    for (const t of tabs) all[t] = headerRow(book.getSheetByName(t)!);
    let fixed = 0;
    for (const t of tabs) fixed += cleanse(book.getSheetByName(t)!, t, all[t]);
    guideTab(book);
    for (const t of tabs) styleTab(book, t, all);
    PropertiesService.getScriptProperties().setProperty('TIDY_VERSION', TIDY_VERSION);
    dropCached(tabs);
    const msg = `tidySheet v${TIDY_VERSION}: ${tabs.length} tabs styled, ${fixed} cell(s) cleaned (columns ${columnLetter(1)}…)`;
    console.info(msg);
    return msg;
  });
}

/** Runs tidySheet once per TIDY_VERSION (called from the every-minute job, so no one has to remember). */
export function tidyIfNeeded(): void {
  const done = PropertiesService.getScriptProperties().getProperty('TIDY_VERSION');
  if (done === TIDY_VERSION) return;
  try {
    tidySheet();
  } catch (err) {
    console.error(`tidySheet failed: ${err instanceof Error ? err.message : String(err)}`);
    // Don't retry every minute: mark this version as tried; run tidySheet from the editor after fixing.
    PropertiesService.getScriptProperties().setProperty('TIDY_VERSION', TIDY_VERSION);
  }
}
