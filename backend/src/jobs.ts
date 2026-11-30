// Time-driven jobs (installed by authorize): send queued Telegram messages every minute, queue "due tonight" at
// 22:00 and "overdue" at 09:00 Singapore time. The bot token is read from Script Properties and never logged.
import { QUEUED, compose, dueTonight, overdue, queued, sendMessageBody, type ReminderRow } from '../../shared/messages.ts';
import { toReminderRow, type RawRow } from '../../shared/rows.ts';
import { setting } from '../../shared/views.ts';
import { readConfig } from './config.ts';
import { sheetDb } from './db.ts';
import { readPhoto, savePhoto } from './photos.ts';
import { openBook, readTable, withScriptLock } from './sheet.ts';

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
  if (!cfg.botToken) return 0;
  const book = openBook(cfg.sheetId);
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
    for (const p of pending) {
      const m = compose(db, p.reminder);
      if ('skip' in m) results.set(p.row, `skipped: ${m.skip}`);
      else toSend.push({ row: p.row, body: sendMessageBody(m) });
    }
    if (toSend.length > 0) {
      const url = `https://api.telegram.org/bot${cfg.botToken}/sendMessage`;
      const replies = UrlFetchApp.fetchAll(
        toSend.map((s) => ({ url, method: 'post', contentType: 'application/json', payload: JSON.stringify(s.body), muteHttpExceptions: true })),
      );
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

export const JOBS = ['sendQueued', 'remindDueTonight', 'remindOverdue'] as const;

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
  return [`sendQueued every minute`, `remindDueTonight ${due}:00`, `remindOverdue ${late}:00`];
}
