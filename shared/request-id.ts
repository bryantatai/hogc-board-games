// Every write carries a request id so a repeated tap returns the first result (ported from the October pilot).
// Format: "r-" + 20 characters of a-z2-7. The random source is passed in (crypto.getRandomValues on the phone).

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
const PATTERN = /^r-[a-z2-7]{20}$/;

/** `bytes(n)` must return at least n random bytes. */
export function newRequestId(bytes: (n: number) => ArrayLike<number>): string {
  const b = bytes(20);
  let s = 'r-';
  for (let i = 0; i < 20; i++) s += ALPHABET[(b[i] ?? 0) & 31];
  return s;
}

export function isRequestId(s: unknown): s is string {
  return typeof s === 'string' && PATTERN.test(s);
}
