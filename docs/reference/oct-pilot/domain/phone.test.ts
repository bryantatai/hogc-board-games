// phone.test.ts · BR-09; QA table B-PHONE (test-cases.md 1.1) = US-ONB-01 phone examples
import { describe, expect, it } from 'vitest';
import type { Phone } from '@/lib/sheets/adapter';
import { last4, normalisePhone } from './phone';

describe('normalisePhone (BR-09, B-PHONE)', () => {
  it.each(['91234567', '81234567', '80000009'])('plain %s → as typed', (p) => {
    expect(normalisePhone(p)).toEqual({ ok: true, phone: p });
  });
  it.each([
    '9123 4567', '9123-4567', ' 91234567 ', '(9123) 4567',
    '+65 9123 4567', '+6591234567', '6591234567', '+65-9123-4567', '(+65) 9123 4567',
    '\u202a+65 9123 4567\u202c', '9123\u00a04567', '\uff19\uff11\uff12\uff13\uff14\uff15\uff16\uff17',
  ])('US-ONB-01 AC2: %j → 91234567', (p) => {
    expect(normalisePhone(p)).toEqual({ ok: true, phone: '91234567' });
  });
  it.each(['9123456', '912345678', '659123456', '', '65', '9123abcd', 'nine', '+60 12 345 6789', '+1 415 555 0100'])(
    'US-ONB-01 AC3: %j → length message', (p) => {
      expect(normalisePhone(p)).toEqual({ ok: false, error: 'length' });
    });
  it.each(['61234567', '31234567', '01234567', '65912345', '6512345678'])('US-ONB-01 AC4: %j → prefix message', (p) => {
    expect(normalisePhone(p)).toEqual({ ok: false, error: 'prefix' });
  });
  it('shows only the last 4 digits (BR-22)', () => {
    expect(last4('91234567' as Phone)).toBe('4567');
  });
});
