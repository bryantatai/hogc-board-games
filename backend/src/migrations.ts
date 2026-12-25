// One-off changes to the live Sheet, each applied once (tracked in Script Properties) from the every-minute job,
// so nobody has to run anything by hand.
import approvals from '../../data/video-approvals.json';
import cleanup from '../../data/title-cleanup.json';
import ranks from '../../data/loan-ranks.json';
import newGames from '../../data/new-games.json';
import shorts from '../../data/shorts.json';
import { DEFAULT_SHEET_TOLERANCE_G } from '../../shared/before.ts';
import { DEFAULT_PLACES } from '../../shared/places.ts';
import { sgtIso } from '../../shared/time.ts';
import { appendRows, readTable } from './sheet.ts';
import { readConfig } from './config.ts';
import { dropCached } from './db.ts';
import { openBook, updateWhere, withScriptLock } from './sheet.ts';
import { STYLE, headerColour, memberFar } from './tidy-plan.ts';

interface Approval {
  gameId: string;
  which: 'hook' | 'howto';
  url: string;
}

const DONE = 'MIGRATIONS_DONE';

/** Ticks hook_ok / howto_ok for the checked videos, only where the Sheet still has the same link. */
function approveCheckedVideos(book: GasSpreadsheet): string {
  const sheet = book.getSheetByName('Games');
  if (!sheet) return 'no Games tab';
  const values = sheet.getDataRange().getValues();
  const headers = (values[0] ?? []).map((h) => String(h ?? '').trim());
  const col = (h: string) => headers.indexOf(h);
  const [id, hookUrl, hookOk, howUrl, howOk] = ['game_id', 'hook_url', 'hook_ok', 'howto_url', 'howto_ok'].map(col);
  if ([id, hookUrl, hookOk, howUrl, howOk].some((c) => c! < 0)) return 'Games columns missing';
  const list = (approvals as { approve: Approval[] }).approve;
  let ticked = 0;
  const hooks = values.slice(1).map((r) => [r[hookOk!]]);
  const hows = values.slice(1).map((r) => [r[howOk!]]);
  values.slice(1).forEach((r, i) => {
    const gid = String(r[id!] ?? '').trim().toUpperCase();
    for (const a of list.filter((x) => x.gameId === gid)) {
      const url = String(r[a.which === 'hook' ? hookUrl! : howUrl!] ?? '').trim();
      if (url !== a.url) continue;
      (a.which === 'hook' ? hooks : hows)[i] = [true];
      ticked++;
    }
  });
  if (values.length > 1) {
    sheet.getRange(2, hookOk! + 1, values.length - 1, 1).setValues(hooks);
    sheet.getRange(2, howOk! + 1, values.length - 1, 1).setValues(hows);
  }
  // Let the app see it at once (the catalogue is cached for a minute).
  try {
    CacheService.getScriptCache().put('ver:Games', String(Date.now()), 21_600);
  } catch {
    // No cache: it shows within a minute anyway.
  }
  return `${ticked} video(s) ticked`;
}

/** Old names of the three renamed games (a title is only changed when it still has its old or new name). */
const RENAMED: Record<string, string> = { 'walk the plank': 'Walk the Plank', kingdominos: 'Kingdomino', 'mono deal': 'Monopoly Deal' };

/** Tidy video titles ("How to play X · 3 min", "X: trailer") and the three renamed games, matched by game_id. */
function cleanTitles(book: GasSpreadsheet): string {
  const sheet = book.getSheetByName('Games');
  if (!sheet) return 'no Games tab';
  const values = sheet.getDataRange().getValues();
  const headers = (values[0] ?? []).map((h) => String(h ?? '').trim());
  const [id, title, hookT, hookU, howT, howU] = ['game_id', 'title', 'hook_title', 'hook_url', 'howto_title', 'howto_url'].map((h) => headers.indexOf(h));
  if ([id, title, hookT, hookU, howT, howU].some((c) => c! < 0)) return 'Games columns missing';
  const byId = new Map((cleanup as { rows: { id: string; title: string; hook_title: string; howto_title: string }[] }).rows.map((r) => [r.id, r]));
  let changed = 0;
  const cols = [title!, hookT!, howT!].map((c) => values.slice(1).map((r) => [r[c]]));
  values.slice(1).forEach((r, i) => {
    const want = byId.get(String(r[id!] ?? '').trim().toUpperCase());
    if (!want) return;
    const cur = String(r[title!] ?? '').trim();
    if (RENAMED[cur.toLowerCase()] === want.title && cur !== want.title) {
      cols[0]![i] = [want.title];
      changed++;
    }
    if (String(r[hookU!] ?? '').trim() && want.hook_title && r[hookT!] !== want.hook_title) {
      cols[1]![i] = [want.hook_title];
      changed++;
    }
    if (String(r[howU!] ?? '').trim() && want.howto_title && r[howT!] !== want.howto_title) {
      cols[2]![i] = [want.howto_title];
      changed++;
    }
  });
  if (values.length > 1) [title!, hookT!, howT!].forEach((c, k) => sheet.getRange(2, c + 1, values.length - 1, 1).setValues(cols[k]!));
  try {
    CacheService.getScriptCache().put('ver:Games', String(Date.now()), 21_600);
  } catch {
    // shows within a minute anyway
  }
  return `${changed} title(s) cleaned`;
}

/** loans_rank from the real borrow history (by game_id; games added later keep theirs). */
function realRanks(book: GasSpreadsheet): string {
  const sheet = book.getSheetByName('Games');
  if (!sheet) return 'no Games tab';
  const values = sheet.getDataRange().getValues();
  const headers = (values[0] ?? []).map((h) => String(h ?? '').trim());
  const id = headers.indexOf('game_id');
  const rank = headers.indexOf('loans_rank');
  if (id < 0 || rank < 0) return 'Games columns missing';
  const byId = new Map((ranks as { ranks: { id: string; rank: number }[] }).ranks.map((r) => [r.id, r.rank]));
  let changed = 0;
  const col = values.slice(1).map((r) => {
    const want = byId.get(String(r[id] ?? '').trim().toUpperCase());
    if (want === undefined || r[rank] === want) return [r[rank]];
    changed++;
    return [want];
  });
  if (values.length > 1) sheet.getRange(2, rank + 1, values.length - 1, 1).setValues(col);
  try {
    CacheService.getScriptCache().put('ver:Games', String(Date.now()), 21_600);
  } catch {
    // shows within a minute anyway
  }
  return `${changed} rank(s) set from the loan history`;
}

/** Games the loan history shows were borrowed but missing; their copies start unweighed (crew weigh them in the app). */
function addMissingGames(book: GasSpreadsheet): string {
  const games = readTable(book, 'Games').map((r) => String(r.game_id ?? '').trim().toUpperCase());
  const copies = readTable(book, 'Copies').map((r) => String(r.code ?? '').trim().toUpperCase());
  const at = sgtIso(new Date());
  const list = (newGames as { games: { game_id: string; title: string; players: string; minutes: string; mood: string; pitch: string; loans_rank: number; copies: string[] }[] }).games;
  const gameRows = list
    .filter((g) => !games.includes(g.game_id))
    .map((g) => ({ game_id: g.game_id, title: g.title, players: g.players, minutes: g.minutes, mood: g.mood, pitch: g.pitch, loans_rank: g.loans_rank, hook_ok: false, howto_ok: false, active: true }));
  const copyRows = list.flatMap((g) =>
    g.copies
      .filter((c) => !copies.includes(c))
      .map((c) => ({ code: c, game_id: g.game_id, set_letter: c.split('-')[1] ?? '', shelf: '?', status: 'Active', status_reason: 'Added (loan history)', updated_at: at })),
  );
  appendRows(book, 'Games', gameRows);
  appendRows(book, 'Copies', copyRows);
  try {
    const cache = CacheService.getScriptCache();
    cache.put('ver:Games', String(Date.now()), 21_600);
    cache.put('ver:Copies', String(Date.now()), 21_600);
  } catch {
    // shows within a minute anyway
  }
  return `${gameRows.length} game(s) and ${copyRows.length} copy(ies) added`;
}

/** Visible, editable rows for settings that until now only had built-in defaults. */
function addSettingRows(book: GasSpreadsheet): string {
  const have = new Set(readTable(book, 'Settings').map((r) => String(r.key ?? '').trim()));
  const rows = [
    { key: 'max_loan_days', value: '7' },
    { key: 'max_games_per_borrow', value: '3' },
    { key: 'featured', value: '' },
  ].filter((r) => !have.has(r.key));
  appendRows(book, 'Settings', rows);
  try {
    CacheService.getScriptCache().put('ver:Settings', String(Date.now()), 21_600);
  } catch {
    // shows within a minute anyway
  }
  return `${rows.length} setting row(s) added`;
}

/** "See it in action" → official portrait Shorts, only where crew have not changed the hook link meanwhile. */
function useShorts(book: GasSpreadsheet): string {
  const sheet = book.getSheetByName('Games');
  if (!sheet) return 'no Games tab';
  const values = sheet.getDataRange().getValues();
  const headers = (values[0] ?? []).map((h) => String(h ?? '').trim());
  const at = (h: string) => headers.indexOf(h);
  const id = at('game_id');
  if (id < 0 || at('hook_url') < 0 || at('howto_url') < 0) return 'Games columns missing';
  const list = (shorts as { swaps: { gameId: string; which?: 'hook' | 'howto'; from: string; url: string; title: string }[] }).swaps;
  let n = 0;
  values.slice(1).forEach((r, i) => {
    for (const s of list.filter((x) => x.gameId === String(r[id] ?? '').trim().toUpperCase())) {
      const w = s.which ?? 'hook';
      const [url, title, ok] = [at(`${w}_url`), at(`${w}_title`), at(`${w}_ok`)];
      if ([url, title, ok].some((c) => c < 0)) continue;
      const now = String(r[url] ?? '').trim();
      if (now !== s.from && now !== s.url) continue;
      const row = i + 2;
      sheet.getRange(row, url + 1, 1, 1).setValues([[s.url]]);
      sheet.getRange(row, title + 1, 1, 1).setValues([[s.title]]);
      sheet.getRange(row, ok + 1, 1, 1).setValues([[true]]);
      n++;
    }
  });
  try {
    CacheService.getScriptCache().put('ver:Games', String(Date.now()), 21_600);
  } catch {
    // shows within a minute anyway
  }
  return `${n} video link(s) set`;
}

/**
 * The connected scale (PO, 11 Dec 2026): a weighed_by column on ReturnAttempts, and two settings. scale_returns
 * starts "off", so nothing changes for anyone until crew set it to "crew" (crew try it) or "on" (everyone).
 */
function addScaleSetup(book: GasSpreadsheet): string {
  const done: string[] = [];
  const sheet = book.getSheetByName('ReturnAttempts');
  if (sheet) {
    const width = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, Math.max(width, 1)).getValues()[0]!.map((h) => String(h ?? '').trim());
    if (!headers.includes('weighed_by')) {
      sheet.getRange(1, width + 1, 1, 1).setValues([['weighed_by']]);
      done.push('weighed_by column');
    }
  }
  const have = new Set(readTable(book, 'Settings').map((r) => String(r.key ?? '').trim()));
  const rows = [
    { key: 'scale_returns', value: 'off' },
    { key: 'tolerance_scale_g', value: '3' },
  ].filter((r) => !have.has(r.key));
  appendRows(book, 'Settings', rows);
  if (rows.length) done.push(`${rows.length} setting row(s)`);
  try {
    CacheService.getScriptCache().putAll({ 'ver:Settings': String(Date.now()), 'ver:ReturnAttempts': String(Date.now()) }, 21_600);
  } catch {
    // shows within a minute anyway
  }
  return done.join(', ') || 'already there';
}

/** Where each box is kept (PO, 22 Dec 2026): a location column on Copies, next to the shelf code. Starts blank. */
function addCopyLocation(book: GasSpreadsheet): string {
  const sheet = book.getSheetByName('Copies');
  if (!sheet) return 'no Copies tab';
  const width = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, Math.max(width, 1)).getValues()[0]!.map((h) => String(h ?? '').trim());
  if (headers.includes('location')) return 'already there';
  // At the end, so no column people added (like "↳ game (auto)") is written over; the app finds it by name.
  sheet.getRange(1, width + 1, 1, 1).setValues([['location']]);
  // The same header note and colour the tidy step gives the other columns (tidy itself has already run by now).
  sheet.getRange(1, width + 1).setBackground('#FFF4D2').setFontColor('#111111').setNote(STYLE.Copies.notes.location ?? '');
  try {
    CacheService.getScriptCache().put('ver:Copies', String(Date.now()), 21_600);
  } catch {
    // shows within a minute anyway
  }
  return 'location column';
}

/** The places crew tap for a box's location (PO, 22 Dec 2026): an editable Settings row, comma-separated. */
function addPlacesSetting(book: GasSpreadsheet): string {
  const have = new Set(readTable(book, 'Settings').map((r) => String(r.key ?? '').trim()));
  if (have.has('locations')) return 'already there';
  appendRows(book, 'Settings', [{ key: 'locations', value: DEFAULT_PLACES.join(', ') }]);
  try {
    CacheService.getScriptCache().put('ver:Settings', String(Date.now()), 21_600);
  } catch {
    // shows within a minute anyway
  }
  return 'locations setting row';
}

/**
 * Weighing before borrowing (PO, 25 Dec 2026): the member weights get their own blue columns (member_last_g right
 * beside the crew weight; before and after on Loans, inside the app's own columns so no helper formula sits between
 * them), and two settings. The crew weight itself is not touched.
 */
function addMemberWeights(book: GasSpreadsheet): string {
  const done: string[] = [];
  const headersOf = (sheet: GasSheet) => sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0]!.map((h) => String(h ?? '').trim());
  const insert = (tab: 'Copies' | 'Loans', name: string, after: string) => {
    const sheet = book.getSheetByName(tab);
    if (!sheet) return;
    const headers = headersOf(sheet);
    const at = headers.indexOf(after) + 1;
    if (headers.includes(name) || at < 1) return;
    sheet.insertColumnAfter(at);
    sheet.getRange(1, at + 1, 1, 1).setValues([[name]]);
    sheet.getRange(1, at + 1).setBackground(headerColour(tab, name)).setFontColor('#111111').setNote(STYLE[tab].notes[name] ?? '');
    sheet.getRange(2, at + 1, Math.max(sheet.getMaxRows() - 1, 1), 1).setNumberFormat(name === 'before_by' ? '@' : 'General');
    done.push(`${tab}.${name}`);
  };
  insert('Copies', 'member_last_g', 'weight_g');
  insert('Loans', 'member_before_g', 'check_result');
  insert('Loans', 'before_by', 'member_before_g');
  insert('Loans', 'member_after_g', 'before_by');

  const copies = book.getSheetByName('Copies');
  if (copies && done.includes('Copies.member_last_g')) {
    const headers = headersOf(copies);
    copies.getRange(1, headers.indexOf('weight_g') + 1).setNote(STYLE.Copies.notes.weight_g ?? '');
    const far = memberFar({ Copies: headers });
    const range = copies.getRange(2, headers.indexOf('member_last_g') + 1, Math.max(copies.getMaxRows() - 1, 1), 1);
    const rule = SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(far.formula).setBackground(far.background).setRanges([range]).build();
    copies.setConditionalFormatRules([...copies.getConditionalFormatRules(), rule]);
  }
  const have = new Set(readTable(book, 'Settings').map((r) => String(r.key ?? '').trim()));
  const rows = [
    { key: 'borrow_weigh', value: 'on' },
    { key: 'tolerance_sheet_g', value: String(DEFAULT_SHEET_TOLERANCE_G) },
  ].filter((r) => !have.has(r.key));
  appendRows(book, 'Settings', rows);
  if (rows.length) done.push(`${rows.length} setting row(s)`);
  dropCached(['Copies', 'Loans', 'Settings']);
  return done.join(', ') || 'already there';
}

/** No limit on games per borrow or games out (PO, 25 Dec 2026). Both rows stay visible: typing a number brings a limit back. */
function noBorrowLimits(book: GasSpreadsheet): string {
  const have = new Set(readTable(book, 'Settings').map((r) => String(r.key ?? '').trim()));
  const keys = ['max_games_per_borrow', 'max_open_loans'];
  for (const key of keys.filter((k) => have.has(k))) updateWhere(book, 'Settings', 'key', key, { value: 'none' });
  appendRows(book, 'Settings', keys.filter((k) => !have.has(k)).map((key) => ({ key, value: 'none' })));
  dropCached(['Settings']);
  return 'no limits';
}

const MIGRATIONS: { id: string; run: (book: GasSpreadsheet) => string }[] = [
  { id: 'videos-2026-12-01', run: approveCheckedVideos },
  { id: 'titles-2026-12-01', run: cleanTitles },
  { id: 'new-games-2026-12-01', run: addMissingGames },
  { id: 'settings-2026-12-01', run: addSettingRows },
  { id: 'ranks-2026-12-01', run: realRanks },
  { id: 'shorts-2026-12-01', run: useShorts },
  { id: 'shorts-po-2026-12-01', run: useShorts },
  { id: 'shorts-po2-2026-12-01', run: useShorts },
  { id: 'shorts-po3-2026-12-01', run: useShorts },
  { id: 'videos-po4-2026-12-01', run: useShorts },
  { id: 'scale-2026-12-11', run: addScaleSetup },
  { id: 'location-2026-12-22', run: addCopyLocation },
  { id: 'places-2026-12-22', run: addPlacesSetting },
  { id: 'member-weights-2026-12-25', run: addMemberWeights },
  { id: 'no-limits-2026-12-25', run: noBorrowLimits },
];

export function runMigrations(): void {
  const props = PropertiesService.getScriptProperties();
  const done = new Set((props.getProperty(DONE) ?? '').split(',').filter(Boolean));
  const todo = MIGRATIONS.filter((m) => !done.has(m.id));
  if (todo.length === 0) return;
  const book = openBook(readConfig().sheetId);
  withScriptLock(() => {
    for (const m of todo) {
      try {
        console.info(`migration ${m.id}: ${m.run(book)}`);
      } catch (err) {
        console.error(`migration ${m.id} failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      done.add(m.id);
      props.setProperty(DONE, [...done].join(','));
    }
  });
}
