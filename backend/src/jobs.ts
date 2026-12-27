// Time-driven jobs (installed by authorize): send queued Telegram messages every minute, queue "due tonight" at
// 22:00 and "overdue" at 09:00 Singapore time. The bot token is read from Script Properties and never logged.
import { QUEUED, SCALE_ALERT_EVERY_MS, compose, dueTonight, isTooOld, overdue, queued, scaleAlerts, sendMessageBody, type ReminderRow } from '../../shared/messages.ts';
import { toReminderRow, type RawRow } from '../../shared/rows.ts';
import { DELETED, healthFor, hiddenMomentPhotos, photosToDelete, yesterday } from '../../shared/housekeeping.ts';
import { setting } from '../../shared/views.ts';
import { readConfig } from './config.ts';
import { sheetDb, warmStartupCache } from './db.ts';
import { readPhoto, savePhoto } from './photos.ts';
import { appendRows, openBook, readTable, updateWhere, withScriptLock } from './sheet.ts';
import { runMigrations } from './migrations.ts';
import { cacheScaleStore, logScaleIfOffline, sheetScaleLog } from './scale-store.ts';
import { tidyIfNeeded } from './tidy.ts';

/** Bot API errors are short JSON; keep only the description, never the URL (it contains the token). */
function describeError(code: number, body: string): string {
  try {
    const d = (JSON.parse(body) as { description?: string }).description;
    return `error: ${code} ${d ?? ''}`.trim().slice(0, 120);
  } catch {
    return `error: ${code}`;
  }
}

/** Sends every queued Reminders row and writes its result (sent / skipped: … / error: …). */
export function sendQueued(now = new Date()): number {
  const cfg = readConfig();
  // The scale log's "offline" row: no report arrives when the scale goes quiet, so this job notices instead.
  logScaleIfOffline(sheetScaleLog(() => openBook(cfg.sheetId)), cacheScaleStore());
  if (!cfg.botToken) return 0;
  ensureTriggers();
  tidyIfNeeded();
  runMigrations();
  const book = openBook(cfg.sheetId);
  try {
    warmStartupCache(() => book);
  } catch (err) {
    console.warn(`cache warm-up failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  return withScriptLock(() => {
    const sheet = book.getSheetByName('Reminders');
    if (!sheet) return 0;
    const values = sheet.getDataRange().getValues();
    const headers = (values[0] ?? []).map((h) => String(h ?? '').trim());
    const resultCol = headers.indexOf('result');
    const pending: { row: number; reminder: ReminderRow }[] = [];
    values.forEach((v, i) => {
      if (i === 0) return;
      const obj: RawRow = {};
      headers.forEach((h, c) => (obj[h] = v[c]));
      const r = toReminderRow(obj);
      if (r.result === QUEUED) pending.push({ row: i + 1, reminder: r });
    });
    if (pending.length === 0 || resultCol < 0) return 0;

    const db = sheetDb(() => book, { savePhoto, readPhoto });
    const results = new Map<number, string>();
    const toSend: { row: number; body: Record<string, unknown> }[] = [];
    const scale = cacheScaleStore().state();
    const alerts: Record<string, unknown>[] = [];
    for (const p of pending) {
      if (isTooOld(p.reminder, now)) {
        results.set(p.row, 'skipped: too old');
        continue;
      }
      const m = compose(db, p.reminder);
      if ('skip' in m) results.set(p.row, `skipped: ${m.skip}`);
      else toSend.push({ row: p.row, body: sendMessageBody(m) });
      // A return missed the scale: ICs hear what to do (at most once per half hour, however many miss it).
      if (alerts.length === 0) alerts.push(...scaleAlerts(db, p.reminder, scale, now.getTime()).map(sendMessageBody));
    }
    sendScaleAlerts(cfg.botToken, alerts);
    if (toSend.length > 0) {
      const url = `https://api.telegram.org/bot${cfg.botToken}/sendMessage`;
      let replies: GasHttpResponse[] = [];
      try {
        replies = UrlFetchApp.fetchAll(
          toSend.map((s) => ({ url, method: 'post', contentType: 'application/json', payload: JSON.stringify(s.body), muteHttpExceptions: true })),
        );
      } catch (err) {
        // Network failure: mark the batch (never re-sent automatically). The error text can contain the URL, which
        // contains the token, so only the error's name is logged.
        console.warn(`sendQueued: network error (${err instanceof Error ? err.name : 'unknown'})`);
        for (const s of toSend) results.set(s.row, 'error: network');
      }
      replies.forEach((res, k) => {
        const code = res.getResponseCode();
        results.set(toSend[k]!.row, code === 200 ? `sent ${now.toISOString().slice(11, 16)}Z` : describeError(code, res.getContentText()));
      });
    }
    for (const [row, result] of results) sheet.getRange(row, resultCol + 1).setValues([[result]]);
    console.info(`sendQueued: ${results.size} message(s)`);
    return results.size;
  });
}

const ALERT_KEY = 'scale:icalert:v1';

/** Sends the IC scale alerts, unless they went out in the last half hour. Never throws. */
function sendScaleAlerts(botToken: string, bodies: Record<string, unknown>[]): void {
  if (bodies.length === 0) return;
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get(ALERT_KEY)) return;
    cache.put(ALERT_KEY, '1', SCALE_ALERT_EVERY_MS / 1000);
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const replies = UrlFetchApp.fetchAll(
      bodies.map((b) => ({ url, method: 'post', contentType: 'application/json', payload: JSON.stringify(b), muteHttpExceptions: true })),
    );
    console.info(`scale alert: sent to ${replies.filter((r) => r.getResponseCode() === 200).length} of ${bodies.length} IC(s)`);
  } catch (err) {
    // The error text can contain the URL, which contains the token: log only its name.
    console.warn(`scale alert: not sent (${err instanceof Error ? err.name : 'unknown'})`);
  }
}

function queueFor(pick: typeof dueTonight, kind: 'due_tonight' | 'overdue', now: Date): number {
  const cfg = readConfig();
  const book = openBook(cfg.sheetId);
  const n = withScriptLock(() => {
    const db = sheetDb(() => book, { savePhoto, readPhoto });
    const reminders = readTable(book, 'Reminders').map(toReminderRow);
    const loans = pick(db, reminders, now);
    for (const l of loans) db.queueMessage(queued(l.loan_id, kind, now));
    return loans.length;
  });
  if (n > 0) sendQueued(now);
  return n;
}

export function remindDueTonight(): number {
  return queueFor(dueTonight, 'due_tonight', new Date());
}

export function remindOverdue(): number {
  return queueFor(overdue, 'overdue', new Date());
}

/** 03:00: delete return photos older than 30 days (not those a crew check still needs) and write yesterday's Health row. */
export function dailyHousekeeping(now = new Date()): string {
  const cfg = readConfig();
  const book = openBook(cfg.sheetId);
  return withScriptLock(() => {
    const db = sheetDb(() => book, { savePhoto, readPhoto });
    let deleted = 0;
    for (const a of photosToDelete(db, now)) {
      try {
        DriveApp.getFileById(a.photo_file_id).setTrashed(true);
      } catch (err) {
        console.warn(`photo ${a.attempt_id} already gone: ${err instanceof Error ? err.message : String(err)}`);
      }
      updateWhere(book, 'ReturnAttempts', 'attempt_id', a.attempt_id, { photo_file_id: DELETED });
      deleted++;
    }
    for (const m of hiddenMomentPhotos(db)) {
      try {
        DriveApp.getFileById(m.photo_file_id).setTrashed(true);
      } catch (err) {
        console.warn(`moment photo ${m.moment_id} already gone: ${err instanceof Error ? err.message : String(err)}`);
      }
      updateWhere(book, 'Moments', 'moment_id', m.moment_id, { photo_file_id: DELETED });
      deleted++;
    }
    const day = yesterday(now);
    const done = readTable(book, 'Health').some((r) => String(r.date ?? '').startsWith(day));
    if (!done) {
      const reminders = readTable(book, 'Reminders').map(toReminderRow);
      appendRows(book, 'Health', [healthFor(db, reminders, day) as unknown as RawRow]);
    }
    const msg = `housekeeping: ${deleted} photo(s) deleted, health ${done ? 'already written' : 'written'} for ${day}`;
    console.info(msg);
    return msg;
  });
}

export const JOBS = ['sendQueued', 'remindDueTonight', 'remindOverdue', 'dailyHousekeeping'] as const;

/** Adds any missing job trigger (so new jobs start without running authorize again). Cheap when all exist. */
export function ensureTriggers(): void {
  const have = new Set(ScriptApp.getProjectTriggers().map((t) => t.getHandlerFunction()));
  if (!JOBS.every((j) => have.has(j))) installTriggers();
  if (!have.has(CHANGE_HANDLER)) installChangeTrigger();
}

const CHANGE_HANDLER = 'onSheetChange';

/**
 * The Sheet's "on change" trigger, so rows added or deleted by hand reach the app at once (main.ts onSheetChange).
 * Tried once: if Google refuses it, the cached copies still expire by themselves.
 */
function installChangeTrigger(): void {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('CHANGE_TRIGGER') === 'tried') return;
  props.setProperty('CHANGE_TRIGGER', 'tried');
  try {
    ScriptApp.newTrigger(CHANGE_HANDLER).forSpreadsheet(openBook(readConfig().sheetId)).onChange().create();
    console.info('onSheetChange trigger installed');
  } catch (err) {
    console.warn(`onSheetChange trigger not installed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** (Re)creates this script's triggers. Hours come from Settings (reminder_due_hour 22, reminder_overdue_hour 9). */
export function installTriggers(): string[] {
  const cfg = readConfig();
  const db = sheetDb(() => openBook(cfg.sheetId), { savePhoto, readPhoto });
  const hour = (key: string, fallback: number) => {
    const n = Number(setting(db, key));
    return Number.isInteger(n) && n >= 0 && n <= 23 && setting(db, key) !== '' ? n : fallback;
  };
  for (const t of ScriptApp.getProjectTriggers()) {
    if ((JOBS as readonly string[]).includes(t.getHandlerFunction())) ScriptApp.deleteTrigger(t);
  }
  ScriptApp.newTrigger('sendQueued').timeBased().everyMinutes(1).create();
  const due = hour('reminder_due_hour', 22);
  const late = hour('reminder_overdue_hour', 9);
  ScriptApp.newTrigger('remindDueTonight').timeBased().everyDays(1).atHour(due).nearMinute(0).inTimezone('Asia/Singapore').create();
  ScriptApp.newTrigger('remindOverdue').timeBased().everyDays(1).atHour(late).nearMinute(0).inTimezone('Asia/Singapore').create();
  ScriptApp.newTrigger('dailyHousekeeping').timeBased().everyDays(1).atHour(3).nearMinute(0).inTimezone('Asia/Singapore').create();
  return [`sendQueued every minute`, `remindDueTonight ${due}:00`, `remindOverdue ${late}:00`, `dailyHousekeeping 3:00`];
}
