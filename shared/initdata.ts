// Telegram Mini App sign-in: checks that `initData` really came from Telegram for our bot.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
//
// Pure: the HMAC function is passed in, so the same code runs in Apps Script (Utilities) and in Node tests
// (node:crypto). No URLSearchParams either, because Apps Script doesn't have it.

/** Bytes as plain numbers. Apps Script uses signed bytes (-128…127); Node uses 0…255. Both work here. */
export type Bytes = number[];

export interface HmacDeps {
  /** UTF-8 bytes of a string. Apps Script: Utilities.newBlob(s).getBytes(). */
  bytes(s: string): Bytes;
  /** HMAC-SHA256 of `value` keyed with `key`. Apps Script: Utilities.computeHmacSha256Signature(value, key). */
  hmacSha256(value: Bytes, key: Bytes): Bytes;
}

export interface TelegramUser {
  /** Telegram user id as a string (ids can need up to 52 bits). */
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  languageCode: string;
  allowsWriteToPm: boolean;
}

export type InitDataFailure = 'missing' | 'malformed' | 'no_hash' | 'bad_hash' | 'expired' | 'no_user';

export type InitDataResult =
  | { ok: true; user: TelegramUser; authDate: number; startParam: string }
  | { ok: false; reason: InitDataFailure };

/** Seconds a sign-in stays valid: 1 hour for writes, 24 hours for reads (SPEC US-NFR-02). */
export const MAX_AGE_WRITE_S = 3600;
export const MAX_AGE_READ_S = 86400;
/** auth_date may be this far in the future (phone clock drift) before it counts as invalid. */
const MAX_CLOCK_SKEW_S = 300;

function decode(s: string): string {
  return decodeURIComponent(s.replace(/\+/g, ' '));
}

/**
 * Step 1: "a=1&b=2" → [["a","1"],["b","2"]]. Splits each pair at the first "=" only, then decodes both sides
 * after turning "+" into a space (form encoding). Null when it isn't a well-formed query string.
 */
export function parseInitData(raw: string): [string, string][] | null {
  const out: [string, string][] = [];
  const seen = new Set<string>();
  for (const part of raw.split('&')) {
    if (part === '') continue;
    const eq = part.indexOf('=');
    if (eq <= 0) return null;
    let key: string;
    let value: string;
    try {
      key = decode(part.slice(0, eq));
      value = decode(part.slice(eq + 1));
    } catch {
      return null; // a broken %-escape
    }
    if (seen.has(key)) return null; // a repeated field is never sent by Telegram
    seen.add(key);
    out.push([key, value]);
  }
  return out;
}

/** Step 2: every field except `hash`, sorted by key (plain string comparison), as "key=value" lines. */
export function dataCheckString(fields: readonly [string, string][]): string {
  return fields
    .filter(([k]) => k !== 'hash')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
}

export function toHex(bytes: Bytes): string {
  return bytes.map((b) => (b & 0xff).toString(16).padStart(2, '0')).join('');
}

/** Steps 3–4: the hash Telegram would have made for these fields with this bot token. */
export function expectedHash(dcs: string, botToken: string, deps: HmacDeps): string {
  const secret = deps.hmacSha256(deps.bytes(botToken), deps.bytes('WebAppData'));
  return toHex(deps.hmacSha256(deps.bytes(dcs), secret));
}

/** Compares two strings without stopping at the first difference. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The user id from the raw JSON, so a large id never loses digits through a JavaScript number. */
function rawUserId(userJson: string): string | null {
  const m = /"id"\s*:\s*(\d+)/.exec(userJson);
  return m ? m[1]! : null;
}

export interface ValidateOptions {
  maxAgeSec: number;
  /** Current time in seconds (passed in so tests can fix the clock). */
  nowSec: number;
}

/** Steps 1–6. Never throws; never echoes the token. */
export function validateInitData(raw: unknown, botToken: string, opts: ValidateOptions, deps: HmacDeps): InitDataResult {
  if (typeof raw !== 'string' || raw.trim() === '') return { ok: false, reason: 'missing' };
  const fields = parseInitData(raw);
  if (!fields) return { ok: false, reason: 'malformed' };
  const get = (k: string) => fields.find(([key]) => key === k)?.[1];

  const hash = get('hash');
  if (!hash) return { ok: false, reason: 'no_hash' };
  if (!sameText(expectedHash(dataCheckString(fields), botToken, deps), hash.toLowerCase())) {
    return { ok: false, reason: 'bad_hash' };
  }

  const authDate = Number(get('auth_date'));
  if (!Number.isInteger(authDate) || authDate <= 0) return { ok: false, reason: 'malformed' };
  const age = opts.nowSec - authDate;
  if (age > opts.maxAgeSec || age < -MAX_CLOCK_SKEW_S) return { ok: false, reason: 'expired' };

  const userJson = get('user');
  if (!userJson) return { ok: false, reason: 'no_user' };
  let u: Record<string, unknown>;
  try {
    u = JSON.parse(userJson) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  const id = rawUserId(userJson) ?? (typeof u.id === 'number' ? String(u.id) : null);
  if (!id) return { ok: false, reason: 'no_user' };

  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    ok: true,
    authDate,
    startParam: get('start_param') ?? '',
    user: {
      id,
      firstName: text(u.first_name),
      lastName: text(u.last_name),
      username: text(u.username),
      languageCode: text(u.language_code),
      allowsWriteToPm: u.allows_write_to_pm === true,
    },
  };
}

/**
 * Reads the user from initData WITHOUT checking the hash. Only for the local mock API and for display;
 * the server always calls validateInitData.
 */
export function unsafeUser(raw: string): TelegramUser | null {
  const fields = parseInitData(raw);
  const userJson = fields?.find(([k]) => k === 'user')?.[1];
  if (!userJson) return null;
  try {
    const u = JSON.parse(userJson) as Record<string, unknown>;
    const id = rawUserId(userJson);
    if (!id) return null;
    const text = (v: unknown) => (typeof v === 'string' ? v : '');
    return {
      id,
      firstName: text(u.first_name),
      lastName: text(u.last_name),
      username: text(u.username),
      languageCode: text(u.language_code),
      allowsWriteToPm: u.allows_write_to_pm === true,
    };
  } catch {
    return null;
  }
}
