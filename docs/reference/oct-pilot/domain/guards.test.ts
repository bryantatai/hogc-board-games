// guards.test.ts · BR-24, NFR-08 AC1/AC2, PO-06, L-11; QA table B-LIMITS (test-cases.md 1.13)
import { describe, expect, it } from 'vitest';
import { cleanPinInput, pinCheck, pinsSame, validPinSetting } from './pin';
import {
  EMPTY_PIN_STATE, LIMITS, mergeViews, pinDelayMs, pinLocked, recordRightPin, recordWrongPin, tryEvent, tryPhone, type PinState,
} from './rate-limit';

const T0 = 1_800_000_000_000;
const S = 1000;
const MIN = 60 * S;

describe('B-LIMITS: phone numbers per browser (10 distinct in a rolling 60 min)', () => {
  it('the 11th distinct number is refused; the same number again never counts twice', () => {
    let seen: { h: string; t: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const r = tryPhone(seen, `h${i}`, T0 + i * S, LIMITS.phonesPerBrowser);
      expect(r.allowed).toBe(true);
      seen = r.seen;
    }
    expect(tryPhone(seen, 'h10', T0 + 20 * S, LIMITS.phonesPerBrowser).allowed).toBe(false);
    expect(tryPhone(seen, 'h3', T0 + 20 * S, LIMITS.phonesPerBrowser).allowed).toBe(true);
  });
  it('released when the oldest is more than 60:00 old (60:00 still refused, 60:01 allowed)', () => {
    let seen: { h: string; t: number }[] = [];
    for (let i = 0; i < 10; i++) seen = tryPhone(seen, `h${i}`, T0 + (i === 0 ? 0 : 30 * MIN), LIMITS.phonesPerBrowser).seen;
    expect(tryPhone(seen, 'new', T0 + 60 * MIN, LIMITS.phonesPerBrowser).allowed).toBe(false);
    expect(tryPhone(seen, 'new', T0 + 60 * MIN + S, LIMITS.phonesPerBrowser).allowed).toBe(true);
  });
  it('per IP: 120 allowed, the 121st refused', () => {
    let seen: { h: string; t: number }[] = [];
    for (let i = 0; i < 120; i++) seen = tryPhone(seen, `h${i}`, T0, LIMITS.phonesPerIp).seen;
    expect(seen).toHaveLength(120);
    expect(tryPhone(seen, 'h120', T0, LIMITS.phonesPerIp).allowed).toBe(false);
  });
});

describe('B-LIMITS: wrong PINs per browser (5 in 15 min → 300 s lock)', () => {
  const wrongTimes = (n: number, from = T0) => {
    let s: PinState = EMPTY_PIN_STATE;
    for (let i = 0; i < n; i++) s = recordWrongPin(s, from + i * S);
    return s;
  };
  it('4 wrong PINs: not locked', () => {
    expect(pinLocked(wrongTimes(4), T0 + 5 * S).locked).toBe(false);
  });
  it('the 5th wrong locks for 300 s; lock + 299 s still refused, lock + 300 s released', () => {
    const s = wrongTimes(5);
    const lockAt = T0 + 4 * S;
    expect(pinLocked(s, lockAt + 299 * S)).toEqual({ locked: true, retryAt: lockAt + 300 * S });
    expect(pinLocked(s, lockAt + 300 * S).locked).toBe(false);
  });
  it('a correct PIN before the 5th resets the count', () => {
    let s = wrongTimes(4);
    s = recordRightPin();
    s = recordWrongPin(s, T0 + 10 * S);
    expect(pinLocked(s, T0 + 11 * S).locked).toBe(false);
    expect(s.wrong).toHaveLength(1);
  });
  it('wrong PINs older than 15 min don\'t count', () => {
    let s = wrongTimes(4);
    s = recordWrongPin(s, T0 + 3 * S + 15 * MIN + S);
    expect(pinLocked(s, T0 + 16 * MIN).locked).toBe(false);
  });
  it('replaying an old cookie can\'t reset the count: the stricter view wins', () => {
    const memory = wrongTimes(5);
    const oldCookie = wrongTimes(1);
    expect(pinLocked(mergeViews(oldCookie, memory), T0 + 10 * S).locked).toBe(true);
  });
  it('per IP: 29 allowed in 15 min, the 30th refused', () => {
    let times: number[] = [];
    for (let i = 0; i < 29; i++) times = tryEvent(times, T0 + i, LIMITS.wrongPinsPerIp).times;
    expect(tryEvent(times, T0 + 100, LIMITS.wrongPinsPerIp).allowed).toBe(true);
    times = tryEvent(times, T0 + 100, LIMITS.wrongPinsPerIp).times;
    expect(tryEvent(times, T0 + 200, LIMITS.wrongPinsPerIp).allowed).toBe(false);
  });
  it('every wrong PIN answers after ≥ 1 s; after 100 wrong in 60 min on the instance, every check ≥ 3 s', () => {
    expect(pinDelayMs([], T0, true)).toBe(1000);
    expect(pinDelayMs([], T0, false)).toBe(0);
    const hundred = Array.from({ length: 100 }, (_, i) => T0 - i * S);
    expect(pinDelayMs(hundred, T0, true)).toBe(1000);
    expect(pinDelayMs([...hundred, T0], T0, false)).toBe(3000);
  });
});

describe('B-LIMITS: saves (10 a minute per browser, 60 per IP)', () => {
  it('the 11th save in a minute is refused, and allowed again once the first is over a minute old', () => {
    let times: number[] = [];
    for (let i = 0; i < 10; i++) times = tryEvent(times, T0 + i * S, LIMITS.savesPerBrowser).times;
    const r = tryEvent(times, T0 + 30 * S, LIMITS.savesPerBrowser);
    expect(r.allowed).toBe(false);
    expect(r.retryAt).toBe(T0 + MIN + 1);
    expect(tryEvent(times, T0 + MIN + 1, LIMITS.savesPerBrowser).allowed).toBe(true);
  });
  it('per IP: the 61st is refused', () => {
    let times: number[] = [];
    for (let i = 0; i < 60; i++) times = tryEvent(times, T0 + i, LIMITS.savesPerIp).times;
    expect(tryEvent(times, T0 + 100, LIMITS.savesPerIp).allowed).toBe(false);
  });
});

describe('PIN settings (NFR-08 AC1, PO-06, L-11)', () => {
  it.each([
    ['739164', 'crew', true], ['12345', 'crew', false], ['7391640', 'crew', true], ['73a164', 'crew', false],
    ['55120937', 'ic', true], ['5512093', 'ic', false], ['551209371', 'ic', false], ['', 'ic', false],
  ] as const)('%j as the %s PIN → valid %s', (v, role, ok) => {
    expect(validPinSetting(v, role)).toBe(ok);
  });
  const eq = (a: string, b: string) => a === b;
  const settings = { crew: '739164', ic: '55120937' };
  it('the crew PIN opens crew; the IC PIN opens crew and IC (BR-21)', () => {
    expect(pinCheck('739164', settings, 'crew', eq)).toEqual({ ok: true, role: 'crew' });
    expect(pinCheck('55120937', settings, 'crew', eq)).toEqual({ ok: true, role: 'ic' });
    expect(pinCheck('739164', settings, 'ic', eq)).toEqual({ ok: false, reason: 'wrong' });
    expect(pinCheck('000000', settings, 'crew', eq)).toEqual({ ok: false, reason: 'wrong' });
  });
  it('a bad setting fails closed (pin_setup), even for the right digits', () => {
    expect(pinCheck('12345', { crew: '12345', ic: '55120937' }, 'crew', eq)).toEqual({ ok: false, reason: 'pin_setup' });
    expect(pinCheck('55120937', { crew: '12345', ic: '55120937' }, 'ic', eq)).toEqual({ ok: true, role: 'ic' });
    // B-04: on /crew the IC PIN still works when CREW_PIN is broken; crew PIN entry shows pin_setup
    expect(pinCheck('55120937', { crew: '12345', ic: '55120937' }, 'crew', eq)).toEqual({ ok: true, role: 'ic' });
    expect(pinCheck('5512093', { crew: '739164', ic: '5512093' }, 'ic', eq)).toEqual({ ok: false, reason: 'pin_setup' });
  });
  it('typed PINs: digits only, spaces ignored', () => {
    expect(cleanPinInput(' 739 164 ')).toBe('739164');
    expect(cleanPinInput('73916a')).toBeNull();
    expect(pinsSame('739164', '739164')).toBe(true);
  });
});
