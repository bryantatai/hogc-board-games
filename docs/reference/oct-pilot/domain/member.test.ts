// member.test.ts · BR-10; QA table B-NAME (test-cases.md 1.2)
import { describe, expect, it } from 'vitest';
import { cleanCg, cleanName, firstName } from './member';

describe('cleanName / cleanCg (BR-10, B-NAME)', () => {
  it.each(['', '   '])('%j → empty', (s) => {
    expect(cleanName(s)).toEqual({ ok: false, error: 'empty' });
    expect(cleanCg(s, false)).toEqual({ ok: false, error: 'empty' });
  });
  it('40 code points accepted, 41 refused', () => {
    expect(cleanName('a'.repeat(40))).toEqual({ ok: true, value: 'a'.repeat(40) });
    expect(cleanName('a'.repeat(41))).toEqual({ ok: false, error: 'too_long' });
  });
  it('counts code points, not UTF-16 units: 39 × a + 😀 is 40', () => {
    expect(cleanName('a'.repeat(39) + '😀').ok).toBe(true);
  });
  it('accepts Chinese names as typed', () => {
    expect(cleanName('陈伟杰')).toEqual({ ok: true, value: '陈伟杰' });
  });
  it('removes tabs and line breaks, and trims', () => {
    expect(cleanName('Jun\tWei\nTan')).toEqual({ ok: true, value: 'JunWeiTan' });
    expect(cleanName('  Jun Wei  ')).toEqual({ ok: true, value: 'Jun Wei' });
  });
  it('"Not in a CG yet" stores None', () => {
    expect(cleanCg('anything', true)).toEqual({ ok: true, value: 'None' });
  });
  it('uses NFC so the same name counts the same everywhere', () => {
    expect(cleanName('é')).toEqual({ ok: true, value: 'é' });
  });
  it('first word only (R-08)', () => {
    expect(firstName('Jun Wei Tan')).toBe('Jun');
    expect(firstName('  Mei  Ling ')).toBe('Mei');
  });
});

describe('CG codes are tidied on save (CR-08, ruling B-12)', () => {
  it.each([
    ['be5', 'BE5'],
    ['Be 5', 'BE5'],
    ['CD-20', 'CD20'],
    [' fl 3 ', 'FL3'],
    ['Fl3', 'FL3'],
    ['cd - 20', 'CD20'],
    ['ZP05', 'ZP05'],
    ['gd2', 'GD2'],
    ['BW7', 'BW7'],
    ['bw-7', 'BW7'],
    ['Youth East', 'Youth East'],
    ['North 2', 'North 2'],
    ['BE5A', 'BE5A'],
    ['B1234', 'B1234'],
  ])('%j → %j', (typed, stored) => {
    expect(cleanCg(typed, false)).toEqual({ ok: true, value: stored });
  });
  it('empty is still an error; "Not in a CG yet" still saves None', () => {
    expect(cleanCg('', false)).toEqual({ ok: false, error: 'empty' });
    expect(cleanCg('   ', false)).toEqual({ ok: false, error: 'empty' });
    expect(cleanCg('be 5', true)).toEqual({ ok: true, value: 'None' });
  });
});
