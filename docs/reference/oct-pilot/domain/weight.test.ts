// weight.test.ts · BR-14, BR-15; US-RET-04 AC8 table; QA tables B-READ, B-WEIGHT, B-REF (test-cases.md 1.10, 1.11)
import { describe, expect, it } from 'vitest';
import { parseReading, parseWholeNumberCell, passes, readingStep, validReference, weightOutcome } from './weight';

const REF = 1250;
const TOL = 10;
/** The full flow with "Yes" to every question, as the returner would tap through. */
function savedAs(text: string): string {
  const s = readingStep(text, { kgConfirmed: true, farConfirmed: true }, REF);
  if (s.step !== 'ready') return s.step;
  return `${s.grams}:${weightOutcome(s.grams, REF, TOL)}`;
}

describe('US-RET-04 AC8 examples (usual 1250 g, tolerance 10 g)', () => {
  it('(empty) → "Type the number on the scale"', () => {
    expect(readingStep('', {}, REF)).toEqual({ step: 'error_empty' });
    expect(readingStep('   ', {}, REF)).toEqual({ step: 'error_empty' });
  });
  it.each(['1250', '1240', '1260'])('%s → ok', (t) => expect(savedAs(t)).toMatch(/:ok$/));
  it.each(['1239', '1261'])('%s → flagged out_of_range', (t) => expect(savedAs(t)).toMatch(/:out_of_range$/));
  it.each(['1,250', '1 250', ' 1250 ', '1250g', '1250 g', '\u{ff11}\u{ff12}\u{ff15}\u{ff10}'])('%j read as 1250 → ok', (t) => {
    expect(readingStep(t, {}, REF)).toEqual({ step: 'ready', grams: 1250 });
  });
  it.each([['1250.4', 1250], ['1250.5', 1251], ['1250.6', 1251]])('%s → %i g (half up)', (t, g) => {
    expect(readingStep(t, {}, REF)).toEqual({ step: 'ready', grams: g });
  });
  it.each(['1.25', '1.25kg', '1.25 kg', '1.25KG', '1,25', '1.250'])('%s → "Did you mean 1250 g?"', (t) => {
    expect(readingStep(t, {}, REF)).toEqual({ step: 'kg_question', grams: 1250 });
  });
  it('1kg → "Did you mean 1000 g?" → Yes → 20% away, no prompt → flagged', () => {
    expect(readingStep('1kg', {}, REF)).toEqual({ step: 'kg_question', grams: 1000 });
    expect(readingStep('1kg', { kgConfirmed: true }, REF)).toEqual({ step: 'ready', grams: 1000 });
    expect(savedAs('1kg')).toBe('1000:out_of_range');
  });
  it('0.5 → "Did you mean 500 g?" → Yes → 60% away → the ±50% question', () => {
    expect(readingStep('0.5', {}, REF)).toEqual({ step: 'kg_question', grams: 500 });
    expect(readingStep('0.5', { kgConfirmed: true }, REF)).toEqual({ step: 'far_question', grams: 500 });
  });
  it('1.2345 → "Did you mean 1235 g?" (decimal arithmetic, not floats)', () => {
    expect(readingStep('1.2345', {}, REF)).toEqual({ step: 'kg_question', grams: 1235 });
  });
  it.each([['9.99', 9990], ['5', 5000]])('%s → "Did you mean %i g?" → Yes → ±50% question', (t, g) => {
    expect(readingStep(t, {}, REF)).toEqual({ step: 'kg_question', grams: g });
    expect(readingStep(t, { kgConfirmed: true }, REF)).toEqual({ step: 'far_question', grams: g });
  });
  it('10kg → 10,000 g is above 9999 → AC3 message', () => {
    expect(readingStep('10kg', { kgConfirmed: true }, REF)).toEqual({ step: 'error_invalid' });
    expect(readingStep('10kg', {}, REF)).toEqual({ step: 'kg_question', grams: 10000 }); // the question first (TC-RET-16e)
  });
  it.each(['10', '9999'])('%s is in range → ±50% question', (t) => {
    expect(readingStep(t, {}, REF)).toEqual({ step: 'far_question', grams: Number(t) });
  });
  it.each([['625', false], ['624', true], ['1875', false], ['1876', true]])('%s: far from usual? %s (exactly 50% does not prompt)', (t, far) => {
    expect(readingStep(t, {}, REF).step).toBe(far ? 'far_question' : 'ready');
  });
  it.each(['0', '0.0', '-5', '10000', 'abc', '12a'])('%s → AC3 message, can\'t save', (t) => {
    expect(readingStep(t, { kgConfirmed: true, farConfirmed: true }, REF)).toEqual({ step: 'error_invalid' });
  });
  it('any reading with no valid usual weight: no ±50% question; saved as no_reference', () => {
    expect(readingStep('10', {}, null)).toEqual({ step: 'ready', grams: 10 });
    expect(weightOutcome(1250, null, null)).toBe('no_reference');
  });
});

describe('B-READ: QA rows', () => {
  it.each(['1250gm', '1250 GRAMS', '1250 gram'])('%s → 1250 → ok', (t) => expect(savedAs(t)).toBe('1250:ok'));
  it.each(['1.2.3', '--5', '12,34,5'])('%s → not a reading in grams', (t) => {
    expect(parseReading(t)).toEqual({ kind: 'invalid' });
  });
  it('\u{ff11}.\u{ff12}\u{ff15} → "Did you mean 1250 g?"', () => {
    expect(readingStep('\u{ff11}.\u{ff12}\u{ff15}', {}, REF)).toEqual({ step: 'kg_question', grams: 1250 });
  });
  it('0.0049 → "Did you mean 5 g?" → Yes → below 10 → not a reading', () => {
    expect(readingStep('0.0049', {}, REF)).toEqual({ step: 'kg_question', grams: 5 });
    expect(readingStep('0.0049', { kgConfirmed: true }, REF)).toEqual({ step: 'error_invalid' });
  });
  it('9.9995 → "Did you mean 10000 g?" → Yes → above 9999 → AC3', () => {
    expect(readingStep('9.9995', {}, REF)).toEqual({ step: 'kg_question', grams: 10000 });
    expect(readingStep('9.9995', { kgConfirmed: true }, REF)).toEqual({ step: 'error_invalid' });
  });
  it.each([['1250.49', 1250], ['1250.50', 1251]])('%s → %i', (t, g) => expect(readingStep(t, {}, REF)).toEqual({ step: 'ready', grams: g }));
  it.each([['1260.4', '1260:ok'], ['1260.5', '1261:out_of_range']])('%s → %s', (t, want) => expect(savedAs(t)).toBe(want));
  it('626 (ref 1250) is 49.9% away → no prompt → flagged', () => {
    expect(readingStep('626', {}, REF)).toEqual({ step: 'ready', grams: 626 });
    expect(savedAs('626')).toBe('626:out_of_range');
  });
});

describe('B-WEIGHT and B-REF (BR-14, RET-03 AC7)', () => {
  it.each([[1239, false], [1240, true], [1250, true], [1260, true], [1261, false]])('BG-007-A ref 1250 tol 10: %i passes? %s', (g, ok) => {
    expect(passes(g, 1250, 10)).toBe(ok);
  });
  it.each([[1827, false], [1828, true], [1844, true], [1845, false]])('BG-030-B ref 1836 tol 8: %i passes? %s', (g, ok) => {
    expect(passes(g, 1836, 8)).toBe(ok);
  });
  it.each([['1,250', 1250], ['1250.0', 1250], [' 1250 ', 1250], [1250, 1250], ['1250g', 1250]])('cell %j → %i', (v, n) => {
    expect(parseWholeNumberCell(v)).toBe(n);
  });
  it.each(['', 'abc', '10.5', 10.5, null])('cell %j → not a whole number', (v) => {
    expect(parseWholeNumberCell(v as string)).toBeNull();
  });
  it.each([
    [1250, 10, true], [5, 1, false], [10000, 10, false], [1250, 0, false], [1250, 1250, false], [null, 10, false], [1250, null, false],
  ] as const)('validReference(%s, %s) → %s', (ref, tol, ok) => {
    expect(validReference(ref, tol) !== null).toBe(ok);
  });
});
