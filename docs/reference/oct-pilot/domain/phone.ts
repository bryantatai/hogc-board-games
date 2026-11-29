// src/domain/phone.ts · BR-09, US-ONB-01 (AC2–AC4, AC9), BR-22 (last 4 digits only)
// Pure. The same rules run on the screen and on the server (US-NFR-09 AC8).
import type { Phone } from '@/lib/sheets/adapter';

export type PhoneResult = { ok: true; phone: Phone } | { ok: false; error: 'length' | 'prefix' };

// Spaces (incl. no-break and thin), hyphens and dashes, brackets, and invisible marks (bidi, zero-width, BOM).
const SEPARATORS = /[\s\u{a0}\u{2000}-\u{200f}\u{2010}-\u{2015}\u{2028}-\u{202f}\u{205f}-\u{2064}\u{2212}\u{feff}\-()[\]]/gu;

function fullWidthToAscii(s: string): string {
  return s.replace(/[\uff10-\uff19\uff0b]/g, (c) =>
    c === '\uff0b' ? '+' : String.fromCharCode(c.charCodeAt(0) - 0xff10 + 0x30));
}

export function normalisePhone(input: string | null | undefined): PhoneResult {
  if (typeof input !== 'string' || input.length > 64) return { ok: false, error: 'length' };
  let s = fullWidthToAscii(input).replace(SEPARATORS, '');
  const hadPlus = s.startsWith('+');
  if (hadPlus) s = s.slice(1);
  if (!/^\d+$/.test(s)) return { ok: false, error: 'length' };
  if (s.length === 10 && s.startsWith('65')) s = s.slice(2);
  else if (hadPlus) return { ok: false, error: 'length' }; // +60…, +1…: not a Singapore mobile number
  if (s.length !== 8) return { ok: false, error: 'length' };
  if (!/^[89]/.test(s)) return { ok: false, error: 'prefix' };
  return { ok: true, phone: s as Phone };
}

export function isPhone(s: string): s is Phone {
  return /^[89]\d{7}$/.test(s);
}

/** BR-22: crew screens show only the last 4 digits. */
export function last4(phone: Phone): string {
  return phone.slice(-4);
}
