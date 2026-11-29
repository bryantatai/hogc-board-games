// src/domain/weight.ts · BR-14, BR-15, US-RET-03 AC3/AC4/AC7, US-RET-04 (AC1–AC9), US-IC-04 AC1
// Pure. The reading is cleaned and checked in the US-RET-04 AC7 order:
//   1 clean-up · 2 empty · 3 not a number · 4 kg question · 5 rounding · 6 range 10–9999 · 7 ±50% question · 8 tolerance
// Arithmetic is done on the decimal digits as text, so 1.2345 kg is 1235 g (binary floats would give 1234).
// The usual weight never leaves the server (RET-03 AC2): the screen gets only the step results below.

export const MIN_GRAMS = 10;
export const MAX_GRAMS = 9999;

export type ReadingParse =
  | { kind: 'empty' }                       // AC1 "Type the number on the scale"
  | { kind: 'invalid' }                     // AC3 "That doesn't look like a reading in grams…"
  | { kind: 'kg_question'; grams: number }  // AC2 "Did you mean {grams} g?"
  | { kind: 'grams'; grams: number };       // rounded whole grams, before the range check

interface Decimal { int: string; frac: string }

function toAsciiDigits(s: string): string {
  // Full-width digits, full stop and comma (U+FF10–FF19, U+FF0E, U+FF0C) → ASCII.
  return s.replace(/[\u{ff10}-\u{ff19}\u{ff0e}\u{ff0c}]/gu, (c) => {
    const code = c.codePointAt(0)!;
    if (code === 0xff0e) return '.';
    if (code === 0xff0c) return ',';
    return String.fromCharCode(code - 0xff10 + 0x30);
  });
}

/** Step 1: trim; full-width → ASCII; spaces between digits removed; trailing g / gm / gram(s) removed. */
export function cleanReading(text: string): { cleaned: string; kg: boolean } {
  let s = toAsciiDigits(text).trim();
  let kg = false;
  const kgMatch = /^(.*?)\s*kg$/i.exec(s);
  if (kgMatch) {
    kg = true;
    s = kgMatch[1]!.trim();
  } else {
    s = s.replace(/\s*(grams?|gm|g)$/i, '');
  }
  s = s.replace(/(\d)\s+(?=\d)/g, '$1').trim();
  // A comma followed by exactly 3 digits (then not a digit) is a thousands separator; any other comma is a point.
  s = s.replace(/,(?=\d{3}(?!\d))/g, '').replace(/,/g, '.');
  return { cleaned: s, kg };
}

function parseDecimal(s: string): Decimal | null {
  const m = /^(\d*)(?:\.(\d+))?$/.exec(s);
  if (!m || (m[1] === '' && m[2] === undefined)) return null;
  return { int: m[1] || '0', frac: m[2] ?? '' };
}

function isZero(d: Decimal): boolean {
  return /^0*$/.test(d.int) && /^0*$/.test(d.frac);
}

/** Rounds `d × 10^shift` half up to a whole number, using the digits as text. */
function roundHalfUp(d: Decimal, shift: number): number {
  const digits = d.int + d.frac.padEnd(shift, '0');
  const pointAt = d.int.length + shift;
  const whole = digits.slice(0, pointAt).replace(/^0+(?=\d)/, '') || '0';
  const next = digits.charAt(pointAt);
  const n = Number(whole);
  return next !== '' && next >= '5' ? n + 1 : n;
}

/** Steps 1–5. */
export function parseReading(text: string | null | undefined): ReadingParse {
  if (typeof text !== 'string') return { kind: 'empty' };
  if (text.length > 40) return { kind: 'invalid' };
  const { cleaned, kg } = cleanReading(text);
  if (cleaned === '') return kg ? { kind: 'invalid' } : { kind: 'empty' };
  const d = parseDecimal(cleaned);
  if (!d || isZero(d)) return { kind: 'invalid' };
  const value = Number(`${d.int}.${d.frac || '0'}`);
  const hasPoint = d.frac !== '' || cleaned.includes('.');
  const looksLikeKg = kg || (hasPoint && value < 10) || (!hasPoint && value >= 1 && value <= 9);
  // AC2 asks the kg question for anything typed with "kg" or read as kg, and AC7 runs it before the range check, so
  // `10kg` is "Did you mean 10000 g?" → Yes → AC3 (as B-READ's 9.9995 row; QA TC-RET-16e).
  if (looksLikeKg) return { kind: 'kg_question', grams: roundHalfUp(d, 3) };
  return { kind: 'grams', grams: roundHalfUp(d, 0) };
}

export function inRange(grams: number): boolean {
  return Number.isInteger(grams) && grams >= MIN_GRAMS && grams <= MAX_GRAMS;
}

/** Step 7: more than 50% away from the usual weight (exactly 50% doesn't prompt). */
export function isFarFromUsual(grams: number, ref: number): boolean {
  return 2 * Math.abs(grams - ref) > ref;
}

/** BR-14: |weight − ref| ≤ tolerance, inclusive. */
export function passes(grams: number, ref: number, tol: number): boolean {
  return Math.abs(grams - ref) <= tol;
}

/** A whole-number cell as the IC typed it: `1250`, `1250.0`, `1,250`, ` 1250 `, `1250g` (spec 3.1). */
export function parseWholeNumberCell(v: string | number | boolean | null | undefined): number | null {
  if (typeof v === 'number') return Number.isInteger(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\s,]/g, '').replace(/g$/i, '');
  const m = /^(\d+)(?:\.0+)?$/.exec(s);
  return m ? Number(m[1]) : null;
}

/** US-RET-03 AC7 + US-IC-04 AC1: ref 10–9999, tolerance a whole number ≥ 1 and below ref. */
export function validReference(ref: number | null, tol: number | null): { ref: number; tol: number } | null {
  if (ref === null || tol === null) return null;
  if (!Number.isInteger(ref) || !Number.isInteger(tol)) return null;
  if (ref < MIN_GRAMS || ref > MAX_GRAMS) return null;
  if (tol < 1 || tol >= ref) return null;
  return { ref, tol };
}

/** What the Return screen (and the server, AC9) asks or says next for a typed reading. */
export type ReadingStep =
  | { step: 'error_empty' }
  | { step: 'error_invalid' }
  | { step: 'kg_question'; grams: number }
  | { step: 'far_question'; grams: number }
  | { step: 'ready'; grams: number };

/**
 * The whole AC7 order for one submit. `kgConfirmed` = the returner tapped "Yes, {grams} g"; `farConfirmed` =
 * "Save this reading". `ref` is the usual weight when valid (null skips the ±50% question, step 7).
 */
export function readingStep(
  text: string | null | undefined,
  answers: { kgConfirmed?: boolean; farConfirmed?: boolean },
  ref: number | null,
): ReadingStep {
  const p = parseReading(text);
  if (p.kind === 'empty') return { step: 'error_empty' };
  if (p.kind === 'invalid') return { step: 'error_invalid' };
  if (p.kind === 'kg_question' && !answers.kgConfirmed) return { step: 'kg_question', grams: p.grams };
  const grams = p.grams;
  if (!inRange(grams)) return { step: 'error_invalid' };
  if (ref !== null && isFarFromUsual(grams, ref) && !answers.farConfirmed) return { step: 'far_question', grams };
  return { step: 'ready', grams };
}

/** Step 8 for a saved reading. */
export function weightOutcome(grams: number, ref: number | null, tol: number | null): 'ok' | 'out_of_range' | 'no_reference' {
  const r = validReference(ref, tol);
  if (!r) return 'no_reference';
  return passes(grams, r.ref, r.tol) ? 'ok' : 'out_of_range';
}
