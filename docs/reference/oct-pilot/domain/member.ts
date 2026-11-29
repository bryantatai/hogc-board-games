// src/domain/member.ts · BR-10, US-ONB-03, R-08 (first word only), CR-08 / B-12 (CG codes), integration-spec §4 step 1
// Pure. Name and CG: Unicode NFC, control characters removed, spaces trimmed, 1 to 40 code points.
export const MAX_TEXT = 40;
export const CG_NONE = 'None';

export type TextResult = { ok: true; value: string } | { ok: false; error: 'empty' | 'too_long' };

// U+0000–U+001F, U+007F–U+009F, U+2028, U+2029 (spec §4 step 1)
const CONTROLS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

export function cleanText(input: string | null | undefined): TextResult {
  if (typeof input !== 'string') return { ok: false, error: 'empty' };
  const value = input.normalize('NFC').replace(CONTROLS, '').trim();
  const length = Array.from(value).length; // code points, the same on the screen and the server (BR-10)
  if (length === 0) return { ok: false, error: 'empty' };
  if (length > MAX_TEXT) return { ok: false, error: 'too_long' };
  return { ok: true, value };
}

export const cleanName = cleanText;

/** CR-08 (ruling B-12): CG codes look like BE5, FL3, CD20, ZP5, GD2, BW7. Letters then a number, however typed. */
const CG_CODE = /^([A-Za-z]{1,3})\s*-?\s*(\d{1,3})$/;

/** CR-08: a CG typed as a code ("be 5", "cd-20", "Fl3") is stored in the one form, upper case with no space or dash
 *  ("BE5", "CD20", "FL3"); anything else is stored as typed (trimmed). Leading zeros stay ("ZP05"). */
export function tidyCg(value: string): string {
  const m = CG_CODE.exec(value.trim());
  return m ? `${m[1]!.toUpperCase()}${m[2]}` : value.trim();
}

/** "Not in a CG yet" stores the word None (BR-10); a typed CG is cleaned, then tidied (CR-08). Every CG the app writes
 *  goes through here: S3 (a new member) and the paper-loan form's new member (US-IC-11). Server side, so the same
 *  with scripts off. */
export function cleanCg(input: string | null | undefined, none: boolean): TextResult {
  if (none) return { ok: true, value: CG_NONE };
  const r = cleanText(input);
  return r.ok ? { ok: true, value: tidyCg(r.value) } : r;
}

/** R-08: the first word of the name only (S2 known number, WhatsApp greeting). */
export function firstName(name: string): string {
  return name.trim().split(/\s+/u)[0] ?? '';
}
