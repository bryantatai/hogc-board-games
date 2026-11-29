// Copy codes such as "CDN-B": a 3-character game prefix (Games.game_id), a hyphen and the set letter.
// Pure functions, used by the seed generator, the Mini App, the backend and the sticker redirect pages.
import { COPY_START_PREFIX, SITE_URL, BOT_USERNAME } from './constants.ts';

/** What a code may look like once upper-cased. web/public/404.html repeats this rule. */
export const CODE_PATTERN = /^[A-Z0-9-]{2,12}$/;

/** Upper-cases and checks a code; null when it can't be one of ours. "cdn-b " → "CDN-B". */
export function normaliseCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const s = input.trim().toUpperCase();
  return CODE_PATTERN.test(s) ? s : null;
}

/** "c_CDN-B" → "CDN-B"; anything else → null. */
export function codeFromStartParam(startParam: string): string | null {
  if (!startParam.startsWith(COPY_START_PREFIX)) return null;
  return normaliseCode(startParam.slice(COPY_START_PREFIX.length));
}

export function startParamForCode(code: string): string {
  return COPY_START_PREFIX + code;
}

/** The address printed in the QR sticker. */
export function stickerUrl(code: string): string {
  return `${SITE_URL}c/${code}`;
}

/**
 * What the in-app scanner read → a code, or null when it isn't one of our stickers.
 * Accepts the sticker URL (any case), the t.me link with startapp=c_CODE, or a bare code.
 */
export function codeFromScan(text: string): string | null {
  const t = text.trim();
  if (!/^https?:\/\//i.test(t)) return normaliseCode(t);
  // No URL class here: shared/ also runs in Apps Script, which has none.
  const sticker = new RegExp(`^${escapeRegExp(SITE_URL.replace(/^https?:\/\//, ''))}c/([^/?#]+)/?(?:[?#].*)?$`, 'i');
  const tme = new RegExp(`^t\\.me/${escapeRegExp(BOT_USERNAME)}\\?(?:[^#]*&)?startapp=([^&#]+)`, 'i');
  const rest = t.replace(/^https?:\/\//i, '');
  const s = sticker.exec(rest);
  if (s) return normaliseCode(safeDecode(s[1]!));
  const m = tme.exec(rest);
  if (m) return codeFromStartParam(safeDecode(m[1]!));
  return null;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Game prefixes (Games.game_id). Rule, in plain words:
//   • Use the title's letters and digits in upper case; drop apostrophes and accents; ignore the word "THE".
//   • 3+ words: the first letter of the first three words ("Ticket to Ride" → TTR).
//   • 2 words: first letter, the next different consonant of word one, first letter of word two
//     ("Secret Hitler" → SCH, "Sushi Go" → SHG).
//   • 1 word: first letter, then the next new consonants, then vowels, kept in title order ("Codenames" → CDN,
//     "Coup" → COP, "Uno" → UNO).
//   • If that prefix is taken, the last character is swapped for the next unused letter of the title, then 2–9.
// Codes are made once (the seed, or Add game later) and then live in the Sheet, so they never change after printing.

const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

function titleWords(title: string): string[] {
  const plain = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/['’]/g, '');
  const words = plain.split(/[^A-Z0-9]+/).filter(Boolean);
  const withoutThe = words.filter((w) => w !== 'THE');
  return withoutThe.length > 0 ? withoutThe : words;
}

function singleWordPrefix(word: string): string {
  const chars = [...word];
  const picked = new Set<number>([0]);
  const used = new Set<string>([chars[0] ?? '']);
  for (let i = 1; i < chars.length && picked.size < 3; i++) {
    const c = chars[i]!;
    if (!VOWELS.has(c) && !used.has(c)) {
      picked.add(i);
      used.add(c);
    }
  }
  for (let i = 1; i < chars.length && picked.size < 3; i++) {
    const c = chars[i]!;
    if (!picked.has(i) && !used.has(c)) {
      picked.add(i);
      used.add(c);
    }
  }
  return [...picked]
    .sort((a, b) => a - b)
    .map((i) => chars[i])
    .join('');
}

/** The preferred prefix for a title, before checking for clashes. */
export function basePrefix(title: string): string {
  const words = titleWords(title);
  const first = words[0] ?? 'X';
  let base: string;
  if (words.length >= 3) {
    base = words
      .slice(0, 3)
      .map((w) => w[0])
      .join('');
  } else if (words.length === 2) {
    const consonant = [...first.slice(1)].find((c) => !VOWELS.has(c) && c !== first[0]) ?? first[1] ?? '';
    base = first[0] + consonant + words[1]![0];
  } else {
    base = singleWordPrefix(first);
  }
  const pool = words.join('');
  for (const c of pool + 'XXX') {
    if (base.length >= 3) break;
    if (!base.includes(c) || c === 'X') base += c;
  }
  return base.slice(0, 3);
}

/** A prefix for `title` that isn't in `taken`. Does not add it to `taken`. */
export function uniquePrefix(title: string, taken: ReadonlySet<string>): string {
  const base = basePrefix(title);
  if (!taken.has(base)) return base;
  const pool = [...new Set([...titleWords(title).join(''), ...'23456789'])];
  for (const c of pool) {
    const candidate = base.slice(0, 2) + c;
    if (!taken.has(candidate)) return candidate;
  }
  for (let n = 10; n < 100; n++) {
    const candidate = base[0] + String(n);
    if (!taken.has(candidate)) return candidate;
  }
  throw new Error(`No free prefix for "${title}"`);
}
