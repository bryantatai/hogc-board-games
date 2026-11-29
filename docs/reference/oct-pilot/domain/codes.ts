// src/domain/codes.ts · BR-01, T-11, US-BOR-02 AC8, US-BOR-15 AC6, L-03 (pilot stickers in lower case)
// Pure. Turns whatever a person typed, scanned or opened into the canonical code BG-nnn-L, or null.
import type { QrId } from '@/lib/sheets/adapter';

const MAX_INPUT = 200;
const CODE_PART = /^bg[\s\-\u2010-\u2015\u2212]*(\d{1,3})[\s\-\u2010-\u2015\u2212]*([a-z])$/i;
export const CANONICAL_QR = /^BG-\d{3}-[A-Z]$/;
/** L-03: the pilot prints the address part in lower case (`/g/bg-012-b`). */
export const UPPER_CASE_QR = false;

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** BR-01: ignore case, spaces and hyphens; pad a 1–2 digit title number; one trailing slash; `%2D`; a pasted URL. */
export function parseCode(input: string | null | undefined): QrId | null {
  if (typeof input !== 'string' || input.length === 0 || input.length > MAX_INPUT) return null;
  let s = safeDecode(input.trim()).trim();
  const lower = s.toLowerCase();
  const gAt = lower.lastIndexOf('/g/');
  if (gAt >= 0) s = s.slice(gAt + 3);
  else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return null; // a URL without /g/
  if (s.endsWith('/')) s = s.slice(0, -1);
  const m = CODE_PART.exec(s.trim());
  if (!m) return null;
  const num = m[1]!.padStart(3, '0');
  return `BG-${num}-${m[2]!.toUpperCase()}` as QrId;
}

export function isCanonicalQr(s: string): s is QrId {
  return CANONICAL_QR.test(s);
}

/** The address part printed in the QR (L-03: lower case in the pilot). */
export function stickerPath(qrId: QrId, upper = UPPER_CASE_QR): string {
  return `/g/${upper ? qrId : qrId.toLowerCase()}`;
}

/** QR content: PUBLIC_BASE_URL + /g/<code> (US-IC-05, T-11). */
export function qrContent(baseUrl: string, qrId: QrId, upper = UPPER_CASE_QR): string {
  return `${baseUrl.replace(/\/+$/, '')}${stickerPath(qrId, upper)}`;
}

/** US-BOR-15 AC6: is a scanned text one of our stickers? A plain code counts too. */
export function isOurQr(text: string, baseUrl: string): QrId | 'not_ours' {
  const t = text.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) {
    let url: URL;
    let base: URL;
    try {
      url = new URL(t);
      base = new URL(baseUrl);
    } catch {
      return 'not_ours';
    }
    if (url.host.toLowerCase() !== base.host.toLowerCase()) return 'not_ours';
    if (!/^\/g\//i.test(url.pathname)) return 'not_ours';
    return parseCode(url.pathname) ?? 'not_ours';
  }
  return parseCode(t) ?? 'not_ours';
}

/** The bag cookie's short form: BG-012-B ⇄ 012B (architecture §7.2). */
export function shortCode(qrId: QrId): string {
  return qrId.slice(3, 6) + qrId.slice(7);
}

export function fromShortCode(s: string): QrId | null {
  const m = /^(\d{3})([A-Z])$/.exec(s);
  return m ? (`BG-${m[1]}-${m[2]}` as QrId) : null;
}

/** The title number (BG-012-B → "012"), for "other copies of this title". */
export function titleNumber(qrId: QrId): string {
  return qrId.slice(3, 6);
}

/** The copy letter (BG-012-B → "B"). */
export function copyLetter(qrId: QrId): string {
  return qrId.slice(7);
}

/** Shown back on the unknown page as plain text, cut to 20 characters (US-BOR-02 AC8). */
export function displayCode(raw: string): string {
  return Array.from(safeDecode(raw).trim()).slice(0, 20).join('');
}
