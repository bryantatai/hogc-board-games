// src/domain/format.ts · US-NFR-12 AC2, microcopy §3.1–§3.2, L-04 (the year only when it isn't the current SG year)
// Pure. Times are always Asia/Singapore from the server clock: "7:45pm", "Sat 7:32pm", "Sun 8 Nov",
// "Sat 7 Nov, 9:15pm", "Sat 2 Jan 2027". Never ISO dates, never seconds.
import { t } from '@/copy/t';
import { sgParts } from '@/lib/clock/sg-time';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function clockParams(ms: number) {
  const p = sgParts(ms);
  const h12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return { h: String(h12), mm: String(p.minute).padStart(2, '0'), am_pm: p.hour < 12 ? 'am' : 'pm', p };
}

/** time.clock: "7:45pm", "10:05am", "12:00pm". */
export function clock(ms: number): string {
  const c = clockParams(ms);
  return t('time.clock', { h: c.h, mm: c.mm, am_pm: c.am_pm });
}

/** time.day_clock: "Sat 7:32pm" (used within the last 6 days). */
export function dayClock(ms: number): string {
  const c = clockParams(ms);
  return t('time.day_clock', { weekday: WEEKDAYS[c.p.weekday], h: c.h, mm: c.mm, am_pm: c.am_pm });
}

/** time.date: "Sun 8 Nov"; L-04: "Sat 2 Jan 2027" only when the year isn't the current SG year. */
export function date(ms: number, nowMs: number): string {
  const p = sgParts(ms);
  const s = t('time.date', { weekday: WEEKDAYS[p.weekday], day: p.day, month: MONTHS[p.month - 1]! });
  return p.year === sgParts(nowMs).year ? s : `${s} ${p.year}`;
}

/** time.datetime: "Sat 7 Nov, 9:15pm" (with the year rule of date()). */
export function datetime(ms: number, nowMs: number): string {
  const p = sgParts(ms);
  const c = clockParams(ms);
  const sameYear = p.year === sgParts(nowMs).year;
  const s = t('time.datetime', { weekday: WEEKDAYS[p.weekday], day: p.day, month: MONTHS[p.month - 1]!, h: c.h, mm: c.mm, am_pm: c.am_pm });
  return sameYear ? s : s.replace(`${MONTHS[p.month - 1]},`, `${MONTHS[p.month - 1]} ${p.year},`);
}

/** fmt.list_join: "A and B"; three or more "A, B and C" (no Oxford comma). */
export function listJoin(items: readonly string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0]!;
  const head = items.slice(0, -1).join(', ');
  return t('fmt.list_join', { a: head, b: items[items.length - 1]! });
}

/** fmt.game: "Codenames (Copy B)". */
export function gameName(title: string, copy: string): string {
  return t('fmt.game', { title, copy });
}

/** fmt.phone_masked: "•••• 4567" (crew S10 only, BR-22). */
export function maskedPhone(last4: string): string {
  return t('fmt.phone_masked', { last4 });
}

const GIB = 1024 ** 3;
/** CR-09 (G-07), microcopy `setup.photos.used`: Drive storage in GB (Google's 15 GB = 15 × 1024³ bytes), one decimal
 *  under 10 GB ("0.4 GB", "2.1 GB"), whole numbers from 10 GB ("12 GB", "15 GB"). */
export function gigabytes(bytes: number): string {
  const tenths = Math.round((Math.max(0, bytes) / GIB) * 10) / 10;
  return tenths < 10 ? `${tenths.toFixed(1)} GB` : `${Math.round(bytes / GIB)} GB`;
}
