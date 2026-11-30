// Daily housekeeping (03:00 Singapore): which return photos to delete (older than 30 days, unless a crew check still
// needs them) and the day's Health counts (counts only, no personal data).
import type { ReminderRow } from './messages.ts';
import type { AttemptRow } from './rows.ts';
import { sgtDate } from './time.ts';
import { isAwaitingCrew, type ReadDb } from './views.ts';

export const PHOTO_DAYS = 30;
export const DELETED = 'deleted';

/** Attempts whose photo should go now. */
export function photosToDelete(db: ReadDb, now: Date): AttemptRow[] {
  const cutoff = sgtDate(new Date(now.getTime() - PHOTO_DAYS * 86_400_000));
  const waiting = new Set(db.loans().filter(isAwaitingCrew).map((l) => l.loan_id));
  return db
    .attempts()
    .filter((a) => a.photo_file_id && a.photo_file_id !== DELETED && a.at !== '' && a.at.slice(0, 10) < cutoff && !waiting.has(a.loan_id));
}

/** Hidden moments keep no photo. */
export function hiddenMomentPhotos(db: ReadDb): { moment_id: string; photo_file_id: string }[] {
  return db.moments().filter((m) => m.status === 'hidden' && m.photo_file_id && m.photo_file_id !== DELETED);
}

export interface HealthRow {
  date: string;
  borrows: number;
  returns: number;
  flags: number;
  errors: number;
  median_scan_to_borrow_s: number | null;
}

/** Counts for one Singapore day ("YYYY-MM-DD"). */
export function healthFor(db: ReadDb, reminders: ReminderRow[], day: string): HealthRow {
  const loans = db.loans();
  return {
    date: day,
    borrows: loans.filter((l) => l.borrowed_at.startsWith(day)).length,
    returns: loans.filter((l) => l.returned_at.startsWith(day)).length,
    flags: loans.filter((l) => l.flagged_at.startsWith(day)).length,
    errors: reminders.filter((r) => r.at.startsWith(day) && r.result.startsWith('error')).length,
    median_scan_to_borrow_s: null,
  };
}

/** Yesterday in Singapore, for the 03:00 run. */
export function yesterday(now: Date): string {
  return sgtDate(new Date(now.getTime() - 86_400_000));
}
