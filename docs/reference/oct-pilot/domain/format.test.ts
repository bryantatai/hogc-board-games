// format.test.ts · US-NFR-12 AC2, microcopy §3.2, L-04; QA B-DUE last row ("Thu 7 Jan 2027")
import { describe, expect, it } from 'vitest';
import { parseSgTimestamp } from '@/lib/clock/sg-time';
import { clock, date, datetime, dayClock, gameName, gigabytes, listJoin, maskedPhone } from './format';

const ms = (s: string) => parseSgTimestamp(`${s}+08:00`)!;
const NOW = ms('2026-11-07T19:30:00');

describe('format (microcopy §3.2)', () => {
  it.each([
    ['2026-11-07T19:45:00', '7:45pm'], ['2026-11-07T10:05:00', '10:05am'], ['2026-11-07T12:00:00', '12:00pm'],
    ['2026-11-07T00:05:59', '12:05am'], ['2026-11-07T23:59:59', '11:59pm'],
  ])('clock %s → %s (no seconds, no leading zero)', (at, want) => expect(clock(ms(at))).toBe(want));
  it('day clock "Sat 7:32pm"', () => expect(dayClock(ms('2026-11-07T19:32:00'))).toBe('Sat 7:32pm'));
  it('date "Sun 8 Nov" in the current year', () => expect(date(ms('2026-11-08T23:59:59'), NOW)).toBe('Sun 8 Nov'));
  it('date with the year when it isn\'t the current SG year (L-04): "Thu 7 Jan 2027", "Sat 2 Jan 2027"', () => {
    expect(date(ms('2027-01-07T23:59:59'), ms('2026-12-24T10:00:00'))).toBe('Thu 7 Jan 2027');
    expect(date(ms('2027-01-02T10:00:00'), NOW)).toBe('Sat 2 Jan 2027');
  });
  it('the current year is the SG year: 31 Dec 23:00 SG is still 2026 even when UTC says so too', () => {
    expect(date(ms('2027-01-01T00:30:00'), ms('2026-12-31T23:30:00'))).toBe('Fri 1 Jan 2027');
  });
  it('datetime "Sat 7 Nov, 9:15pm" and with a year', () => {
    expect(datetime(ms('2026-11-07T21:15:00'), NOW)).toBe('Sat 7 Nov, 9:15pm');
    expect(datetime(ms('2027-01-02T21:15:00'), NOW)).toBe('Sat 2 Jan 2027, 9:15pm');
  });
  it('lists: "A and B", "A, B and C" (no Oxford comma)', () => {
    expect(listJoin(['Catan'])).toBe('Catan');
    expect(listJoin(['Catan', 'Azul'])).toBe('Catan and Azul');
    expect(listJoin(['Catan', 'Azul', 'Jaipur'])).toBe('Catan, Azul and Jaipur');
  });
  it('game names and masked phones', () => {
    expect(gameName('Codenames', 'B')).toBe('Codenames (Copy\u00a0B)');
    expect(maskedPhone('4567')).toBe('\u{2022}\u{2022}\u{2022}\u{2022}\u00a04567');
  });
});

describe('gigabytes (CR-09, G-07; microcopy setup.photos.used: one decimal under 10 GB, whole numbers from 10 GB)', () => {
  const GB = 1024 ** 3; // Google's 15 GB free limit is 15 × 1024³ bytes (16,106,127,360)
  it.each([
    [0, '0.0 GB'], [0.4 * GB, '0.4 GB'], [2.1 * GB, '2.1 GB'], [9.94 * GB, '9.9 GB'], [9.96 * GB, '10 GB'],
    [12.4 * GB, '12 GB'], [13.8 * GB, '14 GB'], [15 * GB, '15 GB'], [16_106_127_360, '15 GB'],
  ])('%d bytes → %j', (bytes, want) => expect(gigabytes(bytes)).toBe(want));
});
