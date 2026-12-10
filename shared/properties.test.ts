// Property tests (fast-check): each rule is checked against hundreds of random inputs, not a few examples.
// Covers sign-in (initData), request parsing, return-day maths, CG cleaning and sticker codes.
import { describe, expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { MAX_AGE_READ_S, MAX_AGE_WRITE_S, validateInitData } from './initdata.ts';
import { TEST_BOT_TOKEN, nodeHmac, signInitData } from './test-helpers.ts';
import { cleanCg, dueDay } from './borrow.ts';
import { CODE_PATTERN, codeFromScan, codeFromStartParam, normaliseCode, startParamForCode, stickerUrl } from './codes.ts';
import { BOT_USERNAME } from './constants.ts';
import { ACTIONS } from './actions.ts';

const NOW = 1_800_000_000;
const check = (raw: unknown, maxAgeSec = MAX_AGE_READ_S, token = TEST_BOT_TOKEN) =>
  validateInitData(raw, token, { maxAgeSec, nowSec: NOW }, nodeHmac);

// Names as people really type them: any letters, emoji, spaces and URL-ish symbols.
const name = fc.string({ unit: 'grapheme', minLength: 1, maxLength: 40 });
const userId = fc.integer({ min: 1, max: 9_999_999_999 });
const encoding = fc.constantFrom<'form' | 'percent'>('form', 'percent');

describe('sign-in (initData)', () => {
  test.prop([userId, name, fc.option(name, { nil: undefined }), fc.string({ maxLength: 60 }), encoding, fc.integer({ min: 0, max: 3000 })])(
    'any genuine Telegram sign-in is accepted with the same id and name',
    (id, first, last, startParam, enc, ageS) => {
      const raw = signInitData({ user: { id, first_name: first, ...(last ? { last_name: last } : {}) }, startParam: startParam || undefined, authDate: NOW - ageS, encoding: enc });
      const r = check(raw, MAX_AGE_WRITE_S);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.user.id).toBe(String(id));
        expect(r.user.firstName).toBe(first);
        expect(r.startParam).toBe(startParam || '');
      }
    },
  );

  test.prop([userId, name, name, encoding])('changing the user after signing is refused (bad hash)', (id, first, other, enc) => {
    fc.pre(first !== other);
    const raw = signInitData({ user: { id, first_name: first }, authDate: NOW, encoding: 'form' });
    const params = new URLSearchParams(raw);
    params.set('user', JSON.stringify({ id, first_name: other }));
    const tampered = enc === 'form' ? params.toString() : [...params].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    expect(check(tampered)).toEqual({ ok: false, reason: 'bad_hash' });
  });

  test.prop([userId, name, fc.string({ minLength: 1, maxLength: 30 })])('a sign-in made with another bot token is refused', (id, first, token) => {
    fc.pre(token !== TEST_BOT_TOKEN);
    const raw = signInitData({ user: { id, first_name: first }, authDate: NOW, botToken: token });
    expect(check(raw)).toEqual({ ok: false, reason: 'bad_hash' });
  });

  test.prop([userId, fc.integer({ min: MAX_AGE_WRITE_S + 1, max: MAX_AGE_READ_S * 3 })])('writes refuse a sign-in older than an hour', (id, ageS) => {
    const raw = signInitData({ user: { id, first_name: 'A' }, authDate: NOW - ageS });
    expect(check(raw, MAX_AGE_WRITE_S)).toEqual({ ok: false, reason: 'expired' });
  });

  test.prop([fc.oneof(fc.string({ maxLength: 300 }), fc.anything())])('junk never signs anyone in and never throws', (junk) => {
    const r = check(junk);
    expect(r.ok).toBe(false);
  });
});

// ---- return day ----
const day = fc.date({ min: new Date('2024-01-01T00:00:00Z'), max: new Date('2030-12-31T00:00:00Z'), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10));
const plus = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe('return day', () => {
  test.prop([day, fc.integer({ min: -30, max: 30 }), fc.integer({ min: 0, max: 14 })])('a day is accepted only from today to today + max days', (today, offset, maxDays) => {
    const want = offset >= 0 && offset <= maxDays ? plus(today, offset) : null;
    expect(dueDay(plus(today, offset), today, maxDays)).toBe(want);
  });

  test.prop([day, fc.integer({ min: 0, max: 14 })])('no day picked means end of today', (today, maxDays) => {
    expect(dueDay(undefined, today, maxDays)).toBe(today);
    expect(dueDay('', today, maxDays)).toBe(today);
  });

  test.prop([day, fc.string({ maxLength: 20 })])('anything that is not a real date is refused', (today, junk) => {
    fc.pre(!/^\d{4}-\d\d-\d\d$/.test(junk));
    fc.pre(junk !== '');
    expect(dueDay(junk, today, 7)).toBeNull();
  });
});

// ---- CG ----
describe('CG cleaning', () => {
  test.prop([fc.anything()])('never throws; the result is null or a clean CG', (raw) => {
    const cg = cleanCg(raw);
    if (cg !== null) expect(cg).toMatch(/^[A-Z0-9][A-Z0-9 \-/&]{0,19}$/);
  });

  test.prop([fc.string({ maxLength: 30 })])('cleaning twice changes nothing', (raw) => {
    const once = cleanCg(raw);
    if (once !== null) expect(cleanCg(once)).toBe(once);
  });

  test.prop([fc.stringMatching(/^[a-zA-Z0-9]{1,2}[a-zA-Z0-9 ]{0,6}$/)])('any spacing and case of a normal CG is accepted', (raw) => {
    fc.pre(raw.trim() !== '');
    const cg = cleanCg(`  ${raw}  `);
    expect(cg).toBe(raw.replace(/\s+/g, ' ').trim().toUpperCase());
  });
});

// ---- sticker codes ----
const code = fc.stringMatching(/^[A-Z0-9]{3}-[A-Z0-9]{1,2}$/);
const randomCase = (s: string, flips: boolean[]) => [...s].map((c, i) => (flips[i % flips.length] ? c.toLowerCase() : c)).join('');

describe('sticker codes', () => {
  test.prop([code, fc.array(fc.boolean(), { minLength: 1, maxLength: 8 })])('the printed sticker URL scans back to its code, in any letter case', (c, flips) => {
    expect(codeFromScan(stickerUrl(c))).toBe(c);
    expect(codeFromScan(randomCase(stickerUrl(c), flips))).toBe(c);
    expect(codeFromScan(`  ${randomCase(c, flips)}  `)).toBe(c);
  });

  test.prop([code])('the Telegram deep link scans back to its code', (c) => {
    expect(codeFromScan(`https://t.me/${BOT_USERNAME}?startapp=${startParamForCode(c)}`)).toBe(c);
    expect(codeFromStartParam(startParamForCode(c))).toBe(c);
  });

  test.prop([fc.oneof(fc.string({ maxLength: 120 }), fc.webUrl())])('any scanned text gives null or a valid code, never an error', (text) => {
    const c = codeFromScan(text);
    if (c !== null) expect(c).toMatch(CODE_PATTERN);
  });

  test.prop([fc.anything()])('normalising never throws', (x) => {
    const c = normaliseCode(x);
    if (c !== null) expect(c).toMatch(CODE_PATTERN);
  });
});

// ---- requests ----
describe('request parsing', () => {
  const names = Object.keys(ACTIONS) as (keyof typeof ACTIONS)[];
  test.prop([fc.constantFrom(...names), fc.oneof(fc.anything(), fc.json().map((j) => JSON.parse(j) as unknown), fc.object())])(
    'every action rejects malformed payloads with null instead of throwing',
    (action, payload) => {
      const parsed = (ACTIONS[action] as { parse: (p: unknown) => unknown }).parse(payload);
      expect(parsed === null || typeof parsed === 'object').toBe(true);
    },
  );
});
