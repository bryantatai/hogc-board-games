// Formula guard for free text stored in the Sheet (ported from the October pilot).
// Text starting with = + - @ (or their full-width forms) is stored with ONE leading apostrophe so Sheets never
// runs it as a formula; on read that one apostrophe is removed, so screens show exactly what was typed.

const RISKY_START = /^[=+\-@＝＋－＠]/;
const GUARDED = /^'[=+\-@＝＋－＠]/;

export function isFormulaLike(text: string): boolean {
  return RISKY_START.test(text);
}

/** Write side: add one apostrophe in front of a risky start. */
export function guardText(text: string): string {
  return RISKY_START.test(text) ? `'${text}` : text;
}

/** Read side: remove the one apostrophe that guardText added (and only that one). */
export function unguardText(text: string): string {
  return GUARDED.test(text) ? text.slice(1) : text;
}
