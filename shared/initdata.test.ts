import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  MAX_AGE_READ_S,
  MAX_AGE_WRITE_S,
  dataCheckString,
  parseInitData,
  unsafeUser,
  validateInitData,
  type InitDataResult,
} from './initdata.ts';
import { TEST_BOT_TOKEN, nodeHmac, nowSec, signInitData, signedHmac } from './test-helpers.ts';

const read = (raw: unknown, deps = nodeHmac): InitDataResult =>
  validateInitData(raw, TEST_BOT_TOKEN, { maxAgeSec: MAX_AGE_READ_S, nowSec: nowSec() }, deps);
const write = (raw: unknown): InitDataResult =>
  validateInitData(raw, TEST_BOT_TOKEN, { maxAgeSec: MAX_AGE_WRITE_S, nowSec: nowSec() }, nodeHmac);

/** Signs already-decoded fields as Telegram does (independent of the code under test). */
function signRaw(fields: [string, string][]): string {
  const dcs = [...fields]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(TEST_BOT_TOKEN).digest();
  const hash = createHmac('sha256', secret).update(dcs).digest('hex');
  return new URLSearchParams([...fields, ['hash', hash]]).toString();
}

const baseFields = (): [string, string][] => [
  ['auth_date', String(nowSec())],
  ['chat_type', 'sender'],
];

describe('validateInitData', () => {
  it('accepts initData signed for our bot and returns the user with a string id', () => {
    const r = read(signInitData({ user: { id: 42, first_name: 'Jia Hui', username: 'jiahui' }, startParam: 'c_CDN-B' }));
    expect(r).toMatchObject({ ok: true, startParam: 'c_CDN-B', user: { id: '42', firstName: 'Jia Hui', username: 'jiahui' } });
  });

  it('works with Apps Script style signed bytes too', () => {
    expect(read(signInitData(), signedHmac).ok).toBe(true);
  });

  it('rejects a tampered field', () => {
    const raw = signInitData({ user: { id: 42, first_name: 'Jia' } });
    const forged = raw.replace('%3A42', '%3A43');
    expect(forged).not.toBe(raw);
    expect(read(forged)).toEqual({ ok: false, reason: 'bad_hash' });
  });

  it('rejects initData signed with another bot token', () => {
    expect(read(signInitData({ botToken: '654321:OTHER' }))).toEqual({ ok: false, reason: 'bad_hash' });
  });

  it('rejects a missing hash', () => {
    const raw = signInitData().replace(/&?hash=[0-9a-f]+/, '');
    expect(raw).not.toContain('hash=');
    expect(read(raw)).toEqual({ ok: false, reason: 'no_hash' });
  });

  it('rejects missing, malformed and repeated fields', () => {
    expect(read('')).toEqual({ ok: false, reason: 'missing' });
    expect(read(undefined)).toEqual({ ok: false, reason: 'missing' });
    expect(read('user=%E0%A4%A&hash=00')).toEqual({ ok: false, reason: 'malformed' });
    expect(read(signInitData() + '&auth_date=1')).toEqual({ ok: false, reason: 'malformed' });
  });

  it('applies the age windows: 24 h for reads, 1 h for writes', () => {
    const twoHoursOld = signInitData({ authDate: nowSec() - 2 * 3600 });
    expect(read(twoHoursOld).ok).toBe(true);
    expect(write(twoHoursOld)).toEqual({ ok: false, reason: 'expired' });
    expect(read(signInitData({ authDate: nowSec() - 25 * 3600 }))).toEqual({ ok: false, reason: 'expired' });
    expect(write(signInitData({ authDate: nowSec() - 3500 })).ok).toBe(true);
  });

  it('rejects an auth_date far in the future', () => {
    expect(read(signInitData({ authDate: nowSec() + 3600 }))).toEqual({ ok: false, reason: 'expired' });
  });

  it.each(['form', 'percent'] as const)('handles a name with spaces, + and unicode (%s encoding)', (encoding) => {
    const name = 'Zoë + Ah Boy 王小明 🎲';
    const r = read(signInitData({ user: { id: 7, first_name: name, last_name: 'a+b c' }, encoding }));
    expect(r).toMatchObject({ ok: true, user: { firstName: name, lastName: 'a+b c' } });
  });

  it('keeps every digit of a large user id', () => {
    // The user JSON is written by hand so the id never passes through a JavaScript number.
    const raw = signRaw([...baseFields(), ['user', '{"id":9007199254740993,"first_name":"Big"}']]);
    expect(read(raw)).toMatchObject({ ok: true, user: { id: '9007199254740993' } });
  });

  it('needs a user', () => {
    expect(read(signRaw(baseFields()))).toEqual({ ok: false, reason: 'no_user' });
  });
});

describe('parseInitData and dataCheckString', () => {
  it('splits at the first "=" only and sorts by key', () => {
    const fields = parseInitData('b=2&a=x%3Dy=z&hash=h')!;
    expect(fields).toEqual([
      ['b', '2'],
      ['a', 'x=y=z'],
      ['hash', 'h'],
    ]);
    expect(dataCheckString(fields)).toBe('a=x=y=z\nb=2');
  });
});

describe('unsafeUser', () => {
  it('reads the user without checking the hash (mock and display only)', () => {
    expect(unsafeUser('user=%7B%22id%22%3A5%2C%22first_name%22%3A%22A%22%7D&hash=x')).toMatchObject({ id: '5', firstName: 'A' });
    expect(unsafeUser('hash=x')).toBeNull();
  });
});
