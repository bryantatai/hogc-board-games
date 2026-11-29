// src/domain/formula-guard.ts · integration-spec §4 steps 2, 4 and 5 (formula and CSV injection), US-ONB-03 AC7,
// US-NFR-09 AC1. Pure. Free text that starts with = + - @ (or the full-width \uff1d \uff0b \uff0d \uff20) is stored with ONE leading
// apostrophe; on read that one apostrophe is removed, so screens show exactly what the member typed.
const RISKY_START = /^[=+\-@\uff1d\uff0b\uff0d\uff20]/;
const GUARDED = /^'[=+\-@\uff1d\uff0b\uff0d\uff20]/;

export function isFormulaLike(text: string): boolean {
  return RISKY_START.test(text);
}

/** Write side: add one apostrophe in front of a risky start. Characters after the first never change. */
export function guardText(text: string): string {
  return RISKY_START.test(text) ? `'${text}` : text;
}

/** Read side: remove the one apostrophe that guardText added (and only that one). */
export function unguardText(text: string): string {
  return GUARDED.test(text) ? text.slice(1) : text;
}

/** CSV export: every text cell gets the same guard (spec §4 step 5), then CSV quoting. */
export function csvCell(text: string): string {
  const g = guardText(text);
  return /[",\r\n]/.test(g) ? `"${g.replace(/"/g, '""')}"` : g;
}
