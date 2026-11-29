// src/domain/borrowable.ts · BR-02, BR-25, BR-26, US-BOR-02, US-BOR-05/06, US-BOR-10. The `CheckoutRules.blockReason`
// body. Pure. Order: unknown code, already yours, out, catalogue problem, retired, not live. needs_check is borrowable.
// A duplicate qr_id is a blocking problem the adapter knows from the whole tab (C-14), so it answers
// catalogue_problem for those rows before calling this.
import type { BorrowBlock, CheckoutRules, Game, Loan, Phone } from '@/lib/sheets/adapter';
import { stampDue } from './time-rules';

export function blockReason(game: Game | undefined, openLoans: readonly Loan[], phone: Phone): BorrowBlock | null {
  if (!game) return 'unknown_code';
  const open = openLoans.filter((l) => l.qrId === game.qrId && l.isOpen);
  if (open.length > 0) return open.some((l) => l.phone === phone) ? 'already_yours' : 'out';
  if (game.status === null) return 'catalogue_problem';
  if (game.status === 'retired') return 'retired';
  if (!game.pilot) return 'not_live';
  return null;
}

/** What server/commands/borrow.ts passes to commitCheckout (architecture §8.5). */
export const checkoutRules: CheckoutRules = { blockReason, stamp: stampDue };

/** Copies of the same title number that can be borrowed now, in copy-letter order (table 2.1 note). */
export function freeCopies<G extends Pick<Game, 'qrId' | 'copy'>>(
  qrId: Game['qrId'], candidates: readonly G[], borrowable: (g: G) => boolean,
): G[] {
  const title = qrId.slice(3, 6);
  return candidates
    .filter((g) => g.qrId !== qrId && g.qrId.slice(3, 6) === title && borrowable(g))
    .sort((a, b) => (a.qrId < b.qrId ? -1 : a.qrId > b.qrId ? 1 : 0));
}
