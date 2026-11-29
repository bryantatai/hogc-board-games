// src/domain/request-id.ts · BR-05, US-NFR-03 AC7, integration-spec §3.4 (request_id = "r-" + 20 × [a-z2-7])
// Pure: the random source is injected (crypto bytes on the server and the phone).
import type { RequestId } from '@/lib/sheets/adapter';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
const PATTERN = /^r-[a-z2-7]{20}$/;

/** `bytes` must give at least 20 random bytes. */
export function newRequestId(bytes: (n: number) => Uint8Array): RequestId {
  const b = bytes(20);
  let s = 'r-';
  for (let i = 0; i < 20; i++) s += ALPHABET[(b[i] ?? 0) & 31];
  return s as RequestId;
}

export function isRequestId(s: unknown): s is RequestId {
  return typeof s === 'string' && PATTERN.test(s);
}

/** The reference people read out (NFR-03 AC7): the first 6 characters after "r-". */
export function refOf(id: RequestId | string): string {
  return id.startsWith('r-') ? id.slice(2, 8) : id.slice(0, 6);
}
