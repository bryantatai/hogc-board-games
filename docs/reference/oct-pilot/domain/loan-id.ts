// src/domain/loan-id.ts · T-08, integration-spec §6.10, adapter promise C-13, US-NFR-09 AC4; QA table B-LOANID
// Pure. loan_id = "L-" + running number (≥ 4 digits) + 2 random digits, e.g. L-023147. The running number is
// 1 + the highest among app IDs in the fresh read (voided rows included, paper L-P… ignored), worked out as a
// number, never by sorting text. Two checkouts that read the same number get different suffixes (1 in 100 clash).
import type { LoanId } from '@/lib/sheets/adapter';

const APP_ID = /^L-(\d{6,})$/;
export const PAPER_ID = /^L-P\d{4,}$/;

export function runningNumberOf(id: string): number | null {
  const m = APP_ID.exec(id.trim());
  if (!m) return null;
  return Number(m[1]!.slice(0, -2));
}

/** `suffix` is a random whole number 0–99 (crypto random on the server). */
export function nextLoanId(existing: Iterable<string>, suffix: number): LoanId {
  let max = 0;
  for (const id of existing) {
    const n = runningNumberOf(id);
    if (n !== null && n > max) max = n;
  }
  const s = Math.trunc(suffix);
  if (!(s >= 0 && s <= 99)) throw new RangeError('loan_id suffix must be 0–99');
  return `L-${String(max + 1).padStart(4, '0')}${String(s).padStart(2, '0')}` as LoanId;
}

export function isAppLoanId(s: string): boolean {
  return APP_ID.test(s);
}
