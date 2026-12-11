import { describe, expect, it } from 'vitest';
import { healthFor, photosToDelete, yesterday } from './housekeeping.ts';
import type { AttemptRow, LoanRow } from './rows.ts';
import { memoryDb } from './views.ts';

const NOW = new Date('2026-12-31T19:00:00Z'); // 1 Jan 2027, 03:00 SGT
const attempt = (id: string, loan: string, at: string, photo = 'f-' + id): AttemptRow => ({
  attempt_id: id, loan_id: loan, attempt: 1, typed_g: 1, photo_file_id: photo, verdict: 'ok', at, request_id: '', weighed_by: '',
});
const loan = (id: string, over: Partial<LoanRow> = {}): LoanRow => ({
  loan_id: id, code: 'X-A', tg_id: '1', borrowed_at: '', due_on: '', returned_at: 'x', returned_by: '', check_result: 'ok',
  flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '', ...over,
});

describe('housekeeping', () => {
  it('photos older than 30 days go, unless a crew check still needs them or they are gone already', () => {
    const db = memoryDb({
      loans: [loan('L1'), loan('L2', { check_result: 'crew', flagged_at: 'x' })],
      attempts: [
        attempt('A1', 'L1', '2026-11-30T10:00:00+08:00'),
        attempt('A2', 'L1', '2026-12-25T10:00:00+08:00'),
        attempt('A3', 'L2', '2026-11-01T10:00:00+08:00'),
        attempt('A4', 'L1', '2026-11-01T10:00:00+08:00', 'deleted'),
      ],
    });
    expect(photosToDelete(db, NOW).map((a) => a.attempt_id)).toEqual(['A1']);
  });

  it('health counts for yesterday', () => {
    expect(yesterday(NOW)).toBe('2026-12-31');
    const db = memoryDb({
      loans: [
        loan('L1', { borrowed_at: '2026-12-31T19:00:00+08:00', returned_at: '' }),
        loan('L2', { borrowed_at: '2026-12-30T19:00:00+08:00', returned_at: '2026-12-31T09:00:00+08:00', flagged_at: '2026-12-31T09:00:00+08:00' }),
      ],
    });
    const reminders = [{ at: '2026-12-31T22:00:00+08:00', loan_id: 'L1', kind: 'due_tonight', result: 'error: 403' }];
    expect(healthFor(db, reminders, '2026-12-31')).toEqual({
      date: '2026-12-31', borrows: 1, returns: 1, flags: 1, errors: 1, median_scan_to_borrow_s: null,
    });
  });
});
