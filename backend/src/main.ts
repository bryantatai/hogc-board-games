// Apps Script entry points. scripts/build-backend.ts bundles this file into backend/dist/Code.gs and appends
// top-level `function doGet(e)` / `function doPost(e)` stubs that call these exports, because Apps Script only
// sees plain top-level functions.
import { dispatch, fail } from '../../shared/actions.ts';
import { SERVICE_NAME } from '../../shared/constants.ts';
import { TABS, toSettingRow, type TabName } from '../../shared/rows.ts';
import { authenticate } from './auth.ts';
import { readConfig } from './config.ts';
import { CACHED_TABS, dropCached, sheetDb, warmStartupCache } from './db.ts';
import { installTriggers } from './jobs.ts';
import { photoFolder, readPhoto, savePhoto } from './photos.ts';
import { cacheChangeLog, cacheScaleStore, handleScaleReport, sheetScaleLog } from './scale-store.ts';
import { isOnline } from '../../shared/scale.ts';
export { dailyHousekeeping, remindDueTonight, remindOverdue, sendQueued } from './jobs.ts';
export { tidySheet } from './tidy.ts';
import { telegramStatus, usernameLookup } from './telegram.ts';
import { SetupError, openBook, readTable } from './sheet.ts';

function json(value: unknown): GasTextOutput {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function describe(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

/** Health check: open the /exec URL in a browser. Shows whether the Sheet and the token are set up. */
export function doGet(e?: GasWebEvent): GasTextOutput {
  try {
    const t0 = Date.now();
    const cfg = readConfig();
    const t1 = Date.now();
    const book = openBook(cfg.sheetId);
    const t2 = Date.now();
    const settings = readTable(book, 'Settings').map(toSettingRow);
    const t3 = Date.now();
    const schema = Number(settings.find((s) => s.key === 'schema_version')?.value) || null;
    // ms: where the time goes inside the script (properties, opening the Sheet, reading one tab).
    if (e?.parameter?.speed === '1') return json({ ok: true, service: SERVICE_NAME, speed: speedCheck(cfg.sheetId) });
    // /exec?telegram=1: can the script reach Telegram? One word, no data.
    if (e?.parameter?.telegram === '1') return json({ ok: true, service: SERVICE_NAME, telegram: telegramStatus(cfg.botToken) });
    return json({
      ok: true,
      service: SERVICE_NAME,
      schema,
      bot_token: cfg.botToken ? 'set' : 'missing',
      scale: scaleHealth(cfg.scaleKey),
      ms: { props: t1 - t0, open: t2 - t1, read: t3 - t2 },
    });
  } catch (err) {
    console.error(`doGet failed: ${describe(err)}`);
    const message = err instanceof SetupError ? err.message : 'Something went wrong.';
    return json({ ok: false, service: SERVICE_NAME, code: 'error', message });
  }
}

/** For the health check: is a scale set up and reporting? Never the weight (this page is public). */
function scaleHealth(scaleKey: string): { key: 'set' | 'missing'; online: boolean; seenSecondsAgo: number | null } {
  const s = cacheScaleStore().state();
  const now = Date.now();
  return { key: scaleKey ? 'set' : 'missing', online: isOnline(s, now), seenSecondsAgo: s ? Math.round((now - s.seenAt) / 1000) : null };
}

/** Reads that put the first screens up. They may use cached Members, Crew and live loans (see db.ts). */
// crew.live runs every few seconds while a crew dashboard is open: it must only need the cached Crew tab.
const STARTUP_ACTIONS: readonly string[] = ['boot', 'browse', 'copy.get', 'session', 'loan.weigh', 'loan.weighBefore', 'crew.live', 'crew.scale', 'crew.scaleZero', 'crew.contact'];

/** A member's own writes. Inside the lock they may take Games, Settings and Crew from the cache (see db.ts). */
const MEMBER_WRITES: readonly string[] = ['loan.borrow', 'loan.borrowMany', 'loan.return', 'member.writeAccess', 'moment.post'];

/**
 * Simple trigger: someone edited a cell by hand in the Sheet. The cached copy of that tab is dropped, so the app
 * shows the edit at once. (Runs only when the script is attached to the Sheet.)
 */
export function onEdit(e?: GasEditEvent): void {
  try {
    const name = e?.range?.getSheet().getName() ?? '';
    if (Object.prototype.hasOwnProperty.call(TABS, name)) dropCached([name as TabName]);
    cacheChangeLog().bump();
  } catch {
    // The cached copies expire by themselves.
  }
}

/**
 * Installed "on change" trigger (the every-minute job installs it): a row was added or deleted by hand, or the
 * Sheet changed in some other way a cell edit doesn't cover. Every cached tab is dropped. Plain cell edits are left
 * to onEdit, which knows the tab.
 */
export function onSheetChange(e?: GasChangeEvent): void {
  if (e?.changeType === 'EDIT') return;
  dropCached(CACHED_TABS);
  cacheChangeLog().bump();
}

/**
 * /exec?speed=1: times what a start-up read needs, both ways. Numbers only, no data.
 *  - cacheMs: loading the six start-up tables the way boot does now (openedSheet says if the cache had to be filled)
 *  - sheetMs: reading Members, Crew and Loans straight from the Sheet, as every start-up did before
 */
function speedCheck(sheetId: string): { cacheMs: number; openedSheet: boolean; sheetMs: number } {
  let openedSheet = false;
  const t0 = Date.now();
  warmStartupCache(() => {
    openedSheet = true;
    return openBook(sheetId);
  });
  const t1 = Date.now();
  const book = openBook(sheetId);
  for (const tab of ['Members', 'Crew', 'Loans'] as const) readTable(book, tab);
  return { cacheMs: t1 - t0, openedSheet, sheetMs: Date.now() - t1 };
}

/** The API: POST text/plain {action, initData, requestId, payload} → {ok, data} or {ok:false, code, message}. */
export function doPost(e?: GasWebEvent): GasTextOutput {
  const began = Date.now();
  try {
    const cfg = readConfig();
    let body: unknown;
    try {
      body = JSON.parse(e?.postData?.contents ?? '');
    } catch {
      return json(fail('invalid', 'Bad request.'));
    }
    const action = typeof body === 'object' && body !== null ? String((body as { action?: unknown }).action) : '';
    // The connected scale: signed with its own key, not Telegram. No Sheet and no lock, except to add a ScaleLog row
    // when something changed (it came online, restarted, needs zeroing).
    if (action === 'scale.report') {
      return json(handleScaleReport(body as Record<string, unknown>, cfg.scaleKey, cacheScaleStore(), sheetScaleLog(() => openBook(cfg.sheetId))));
    }
    if (!cfg.botToken) throw new SetupError('BOT_TOKEN is not set in Script Properties.');
    let openedSheet = false;
    const book = () => {
      openedSheet = true;
      return openBook(cfg.sheetId);
    };
    const result = dispatch(body, {
      db: sheetDb(book, { savePhoto, readPhoto }, { startup: STARTUP_ACTIONS.includes(action), memberWrite: MEMBER_WRITES.includes(action) }),
      scale: cacheScaleStore(),
      changes: cacheChangeLog(),
      usernameOf: usernameLookup(cfg.botToken),
      authenticate: (initData, maxAgeSec) => authenticate(initData, maxAgeSec, cfg.botToken),
    });
    // Timing for the Executions log: how long the script itself took, and whether it had to open the Sheet.
    if (STARTUP_ACTIONS.includes(action) || MEMBER_WRITES.includes(action)) console.info(`${action}: ${Date.now() - began} ms, ${openedSheet ? 'Sheet' : 'cache only'}`);
    return json(result);
  } catch (err) {
    console.error(`doPost failed: ${describe(err)}`);
    return json(fail('error', err instanceof SetupError ? 'The library is not set up yet.' : 'Something went wrong.'));
  }
}

/**
 * Run once from the Apps Script editor (select "authorize", then Run) after a deploy that needs new Google
 * permissions: it asks for them, and creates the return-photo folder if there is none yet.
 */
export function authorize(): string {
  // Stops here and shows Google's permission screen if any permission was left out before.
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  const cfg = readConfig();
  const tabs = readTable(openBook(cfg.sheetId), 'Settings').length;
  const folder = photoFolder();
  const jobs = installTriggers();
  const message = `OK: Sheet readable (${tabs} settings), photo folder ${folder.getId()}, jobs: ${jobs.join(', ')}, Telegram: ${telegramStatus(cfg.botToken)}.`;
  console.info(message);
  return message;
}
