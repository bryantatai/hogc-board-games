// Apps Script entry points. scripts/build-backend.ts bundles this file into backend/dist/Code.gs and appends
// top-level `function doGet(e)` / `function doPost(e)` stubs that call these exports, because Apps Script only
// sees plain top-level functions.
import { dispatch, fail } from '../../shared/actions.ts';
import { SERVICE_NAME } from '../../shared/constants.ts';
import { toSettingRow } from '../../shared/rows.ts';
import { authenticate } from './auth.ts';
import { readConfig } from './config.ts';
import { sheetDb } from './db.ts';
import { installTriggers } from './jobs.ts';
import { photoFolder, readPhoto, savePhoto } from './photos.ts';
export { dailyHousekeeping, remindDueTonight, remindOverdue, sendQueued } from './jobs.ts';
export { tidySheet } from './tidy.ts';
import { SetupError, openBook, readTable } from './sheet.ts';

function json(value: unknown): GasTextOutput {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function describe(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

/** Health check: open the /exec URL in a browser. Shows whether the Sheet and the token are set up. */
export function doGet(_e?: GasWebEvent): GasTextOutput {
  try {
    const cfg = readConfig();
    const settings = readTable(openBook(cfg.sheetId), 'Settings').map(toSettingRow);
    const schema = Number(settings.find((s) => s.key === 'schema_version')?.value) || null;
    return json({ ok: true, service: SERVICE_NAME, schema, bot_token: cfg.botToken ? 'set' : 'missing' });
  } catch (err) {
    console.error(`doGet failed: ${describe(err)}`);
    const message = err instanceof SetupError ? err.message : 'Something went wrong.';
    return json({ ok: false, service: SERVICE_NAME, code: 'error', message });
  }
}

/** The API: POST text/plain {action, initData, requestId, payload} → {ok, data} or {ok:false, code, message}. */
export function doPost(e?: GasWebEvent): GasTextOutput {
  try {
    const cfg = readConfig();
    if (!cfg.botToken) throw new SetupError('BOT_TOKEN is not set in Script Properties.');
    let body: unknown;
    try {
      body = JSON.parse(e?.postData?.contents ?? '');
    } catch {
      return json(fail('invalid', 'Bad request.'));
    }
    const result = dispatch(body, {
      db: sheetDb(() => openBook(cfg.sheetId), { savePhoto, readPhoto }),
      authenticate: (initData, maxAgeSec) => authenticate(initData, maxAgeSec, cfg.botToken),
    });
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
  const cfg = readConfig();
  const tabs = readTable(openBook(cfg.sheetId), 'Settings').length;
  const folder = photoFolder();
  const jobs = installTriggers();
  const message = `OK: Sheet readable (${tabs} settings), photo folder ${folder.getId()}, jobs: ${jobs.join(', ')}.`;
  console.info(message);
  return message;
}
