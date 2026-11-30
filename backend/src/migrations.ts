// One-off changes to the live Sheet, each applied once (tracked in Script Properties) from the every-minute job,
// so nobody has to run anything by hand.
import approvals from '../../data/video-approvals.json';
import cleanup from '../../data/title-cleanup.json';
import { readConfig } from './config.ts';
import { openBook, withScriptLock } from './sheet.ts';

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

const MIGRATIONS: { id: string; run: (book: GasSpreadsheet) => string }[] = [
  { id: 'videos-2026-12-01', run: approveCheckedVideos },
  { id: 'titles-2026-12-01', run: cleanTitles },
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
