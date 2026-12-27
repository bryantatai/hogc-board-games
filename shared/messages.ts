// Telegram messages from the library bot (SPEC US-REM-01). Writes only queue a Reminders row (result "queued");
// a one-minute job sends them, so borrowing and returning never wait on Telegram. The 22:00 and 09:00 jobs queue
// "due tonight" and "overdue". A message goes out only when the member allowed the bot to write to them.
import { COPY_START_PREFIX, telegramStartLink } from './constants.ts';
import { daysBetween } from './dashboard.ts';
import { placeText } from './places.ts';
import type { LoanRow } from './rows.ts';
import { WEAK_SIGNAL_DBM, isOnline, type ScaleState } from './scale.ts';
import { sgtDate, sgtIso } from './time.ts';
import { isOpenLoan, type ReadDb } from './views.ts';

export const MESSAGE_KINDS = [
  'borrowed',
  'due_tonight',
  'overdue',
  'returned',
  'returned_for_you',
  'crew_checking',
  'crew_ok',
  'crew_missing',
] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export interface ReminderRow {
  at: string;
  loan_id: string;
  kind: string;
  /** queued · sent · skipped: <why> · error: <why> */
  result: string;
}

export interface Outgoing {
  chatId: string;
  text: string;
  /** An inline button that opens the Mini App on this copy (my copy → Return). */
  button?: { text: string; url: string };
}

export const QUEUED = 'queued';

export function isMessageKind(s: string): s is MessageKind {
  return (MESSAGE_KINDS as readonly string[]).includes(s);
}

export function queued(loanId: string, kind: MessageKind, now: Date): ReminderRow {
  return { at: sgtIso(now), loan_id: loanId, kind, result: QUEUED };
}

/** A message still queued after this long is dropped: "You borrowed…" hours later is only noise (PO, 27 Dec 2026). */
export const TOO_OLD_MS = 15 * 60_000;

export const isTooOld = (row: ReminderRow, now: Date): boolean => !(now.getTime() - Date.parse(row.at) <= TOO_OLD_MS);

/** The message for one queued row, or why it is skipped. Recipient: always the borrower. */
export function compose(db: ReadDb, row: ReminderRow): Outgoing | { skip: string } {
  if (!isMessageKind(row.kind)) return { skip: 'unknown kind' };
  const loan = db.loans().find((l) => l.loan_id === row.loan_id);
  if (!loan) return { skip: 'no loan' };
  const member = db.members().find((m) => m.tg_id === loan.tg_id);
  if (!member) return { skip: 'no member' };
  if (member.write_access !== 'allowed') return { skip: 'no write access' };
  const copy = db.copies().find((c) => c.code === loan.code);
  const title = db.games().find((g) => g.game_id === copy?.game_id)?.title ?? loan.code;
  const returnNow = { text: '↩️ Return now', url: telegramStartLink(`${COPY_START_PREFIX}${loan.code}`) };
  const returner = db.members().find((m) => m.tg_id === loan.returned_by)?.first_name || 'Someone';
  // Where it goes back: "(Games Cart · B3)", "(Games Cart)", "(shelf B3)", or nothing when neither is set.
  const place = placeText(copy?.location, copy?.shelf);
  const shelf = place ? ` (${place})` : '';
  const out = (text: string, button?: Outgoing['button']): Outgoing => ({ chatId: loan.tg_id, text, ...(button ? { button } : {}) });
  switch (row.kind) {
    case 'borrowed': {
      const sameDay = !loan.due_on || !loan.borrowed_at || loan.borrowed_at.slice(0, 10) === loan.due_on;
      return out(`🎲 You borrowed ${title} (${loan.code}) · back by ${sameDay ? 'end of day' : dayLabel(loan.due_on)}. Have fun!`);
    }
    case 'due_tonight':
      if (!isOpenLoan(loan)) return { skip: 'already returned' };
      return out(`🌙 ${title} is due back tonight. Bring it to the Helpdesk and scan it to return.`, returnNow);
    case 'overdue':
      if (!isOpenLoan(loan)) return { skip: 'already returned' };
      return out(`⚠️ ${title} (${loan.code}) is overdue. Please bring it back to the Helpdesk 🙏`, returnNow);
    case 'returned':
      return out(`✅ ${title} is returned${shelf}. Thank you!`);
    case 'returned_for_you':
      return out(`✅ ${returner} returned ${title} for you. Thank you both!`);
    case 'crew_checking':
      if (missedScale(db, loan.loan_id)) return out(`🛎️ The scale wasn't ready, so the crew will check ${title} from your photo. Please leave it at the Helpdesk.`);
      return out(`🛎️ The weight of ${title} looked off, so the crew will check it. Please leave it at the Helpdesk.`);
    case 'crew_ok':
      return out(`✅ The crew checked ${title}: all good. Thanks for returning it!`);
    case 'crew_missing':
      return out(`🧩 The crew checked ${title} and some pieces are missing. If you find them, please bring them to the Helpdesk 🙏`);
  }
}

/** Open loans due today that have no "due tonight" message yet (the 22:00 job). */
export function dueTonight(db: ReadDb, reminders: ReminderRow[], now: Date): LoanRow[] {
  const today = sgtDate(now);
  const sent = new Set(reminders.filter((r) => r.kind === 'due_tonight').map((r) => r.loan_id));
  return db.loans().filter((l) => isOpenLoan(l) && l.due_on === today && !sent.has(l.loan_id));
}

/** Open loans past their due day with no "overdue" message yet: one nudge per loan (the 09:00 job). */
export function overdue(db: ReadDb, reminders: ReminderRow[], now: Date): LoanRow[] {
  const today = sgtDate(now);
  const sent = new Set(reminders.filter((r) => r.kind === 'overdue').map((r) => r.loan_id));
  return db.loans().filter((l) => isOpenLoan(l) && l.due_on !== '' && daysBetween(l.due_on, today) > 0 && !sent.has(l.loan_id));
}

/** Bot API sendMessage body. Plain text (no parse_mode), so names and titles need no escaping. */
export function sendMessageBody(m: Outgoing): Record<string, unknown> {
  return {
    chat_id: m.chatId,
    text: m.text,
    disable_web_page_preview: true,
    ...(m.button ? { reply_markup: { inline_keyboard: [[{ text: m.button.text, url: m.button.url }]] } } : {}),
  };
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-06" → "Sat 6 Dec". */
export function dayLabel(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** The loan's latest try was a Weigh now that found the scale off or needing zeroing. */
function missedScale(db: ReadDb, loanId: string): boolean {
  const tries = db.attempts().filter((a) => a.loan_id === loanId);
  const last = tries.reduce<(typeof tries)[number] | null>((a, b) => (a === null || b.attempt > a.attempt ? b : a), null);
  return last !== null && last.weighed_by.startsWith('scale-off:');
}

/** How often ICs are told the scale missed a return: once per this long, however many returns miss it. */
export const SCALE_ALERT_EVERY_MS = 30 * 60_000;

/**
 * A return just missed the scale (a "crew_checking" row whose Weigh now found it off or needing zeroing): a message
 * to each IC who lets the bot write to them, saying what to do. The caller sends these at most once per
 * SCALE_ALERT_EVERY_MS. `scale` is what the backend knows of the scale now.
 */
export function scaleAlerts(db: ReadDb, row: ReminderRow, scale: ScaleState | null, now: number): Outgoing[] {
  if (row.kind !== 'crew_checking') return [];
  const loan = db.loans().find((l) => l.loan_id === row.loan_id);
  if (!loan || !missedScale(db, loan.loan_id)) return [];
  const copy = db.copies().find((c) => c.code === loan.code);
  const title = db.games().find((g) => g.game_id === copy?.game_id)?.title ?? loan.code;
  const text = isOnline(scale, now) && scale.needsTare ? zeroText(title) : offText(title, scale, now);
  const ics = new Set(db.crew().filter((c) => c.active && c.role === 'ic').map((c) => c.tg_id));
  return db
    .members()
    .filter((m) => ics.has(m.tg_id) && m.write_access === 'allowed')
    .map((m) => ({ chatId: m.tg_id, text }));
}

function zeroText(title: string): string {
  return [
    `⚖️ The scale needs zeroing, so a return of ${title} went to a crew check.`,
    '',
    'Take everything off the scale, then tap Zero on the crew dashboard (Today).',
  ].join('\n');
}

function offText(title: string, scale: ScaleState | null, now: number): string {
  const mins = scale ? Math.round((now - scale.seenAt) / 60_000) : null;
  const since = mins === null ? "It hasn't checked in today." : `Last heard from it ${mins} min ago.`;
  const weak = scale?.rssi !== undefined && scale.rssi < WEAK_SIGNAL_DBM ? ' Its Wi-Fi signal was weak: move the hotspot closer.' : '';
  return [
    `⚖️ The scale is offline, so a return of ${title} went to a crew check. ${since}${weak}`,
    '',
    'Please try:',
    '1. Is the scale plugged in, with its blue light on?',
    '2. Is the Wi-Fi or hotspot it uses on, and near the scale?',
    '3. Unplug the scale for 5 seconds, plug it back in, wait 1 minute.',
    '4. Still off? On your phone, join the Wi-Fi "HOGC-Scale" (password boardgames), open 192.168.4.1 and read the red line. It says why it can\'t connect.',
    '',
    'Returns still work meanwhile: crew check the photos. The scale also keeps retrying by itself every 2 minutes.',
  ].join('\n');
}
