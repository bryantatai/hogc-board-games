// ids.test.ts · BR-05 (request_id), T-08 / B-LOANID (loan_id, test-cases.md 1.15)
import { describe, expect, it } from 'vitest';
import { nextLoanId, runningNumberOf } from './loan-id';
import { isRequestId, newRequestId, refOf } from './request-id';

describe('request_id (BR-05)', () => {
  it('is "r-" + 20 characters of [a-z2-7]', () => {
    const id = newRequestId((n) => Uint8Array.from({ length: n }, (_, i) => i * 13));
    expect(isRequestId(id)).toBe(true);
    expect(id).toHaveLength(22);
  });
  it('rejects anything else', () => {
    for (const s of ['r-ABCDEFGHIJKLMNOPQRST', 'r-abc', 'x-aaaaaaaaaaaaaaaaaaaa', 42]) expect(isRequestId(s)).toBe(false);
  });
  it('the reference is the first 6 characters after r- (NFR-03 AC7)', () => {
    expect(refOf('r-k3j9x2abcdefghijklmn')).toBe('k3j9x2');
  });
});

describe('loan_id (B-LOANID)', () => {
  it('starts at L-0001xx on an empty Loans tab', () => {
    expect(nextLoanId([], 47)).toBe('L-000147');
  });
  it('is 1 + the highest running number, as a number (F-loanid-9998)', () => {
    const ids = ['L-999842', 'L-999717', 'L-P0001', 'L-023147'];
    expect(nextLoanId(ids, 5)).toBe('L-999905');
    expect(nextLoanId([...ids, 'L-999905'], 63)).toBe('L-1000063');
  });
  it('ignores paper IDs and counts voided rows (the caller passes every app ID it read)', () => {
    expect(runningNumberOf('L-P0001')).toBeNull();
    expect(runningNumberOf('L-999717')).toBe(9997);
  });
  it('two checkouts reading the same number get different suffixes', () => {
    expect(nextLoanId(['L-023147'], 18)).not.toBe(nextLoanId(['L-023147'], 52));
  });
});
