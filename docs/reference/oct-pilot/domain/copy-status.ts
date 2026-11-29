// src/domain/copy-status.ts · BR-02 (R-04), BR-19, BR-25 (T-04: out = has an open loan), BR-26, US-IC-06 AC1/AC2,
// integration-spec §3.7. Pure: the status a copy shows, worked out from Games + Loans, never trusted from the cell.
import type { Game } from '@/lib/sheets/adapter';

export type CopyState = 'out' | 'blocked' | 'retired' | 'not_live' | 'needs_check' | 'in';

export interface CopyFacts {
  game: Pick<Game, 'status' | 'pilot'>;
  /** Open loans for this copy (BR-26: returned_at and voided_at both blank). */
  openLoans: number;
  /** US-IC-06 AC1 blocking problems on this row: duplicate qr_id, malformed qr_id. A blank or unknown status is one too. */
  blocking: boolean;
}

/** Table 2.1 order without the phone-specific rows: open loan, blocking, retired, not live, needs check, in. */
export function copyState(f: CopyFacts): CopyState {
  if (f.openLoans > 0) return 'out';
  if (f.blocking || f.game.status === null) return 'blocked';
  if (f.game.status === 'retired') return 'retired';
  if (!f.game.pilot) return 'not_live';
  if (f.game.status === 'needs_check') return 'needs_check';
  return 'in'; // status in, or status out with no open loan (a stale mirror, T-04)
}

/** T-04 / NFR-11 AC4: the status cell disagrees with Loans (a catalogue warning, never a block). */
export function staleMirror(f: CopyFacts): 'out_without_loan' | 'not_out_with_loan' | null {
  if (f.openLoans === 0 && f.game.status === 'out') return 'out_without_loan';
  if (f.openLoans > 0 && (f.game.status === 'in' || f.game.status === 'needs_check')) return 'not_out_with_loan';
  return null;
}

/** BR-02: can be borrowed (a copy that needs a check can, with a note: R-04). */
export function isBorrowable(f: CopyFacts): boolean {
  const s = copyState(f);
  return s === 'in' || s === 'needs_check';
}
