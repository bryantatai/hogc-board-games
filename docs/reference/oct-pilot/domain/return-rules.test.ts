// return-rules.test.ts · integration-spec §3.5 mapping table; RET-03 AC3/AC4/AC7, RET-05 AC2/AC3/AC5/AC6,
// RET-06 (no_scale), L-07 + L-08 fallback (contract CT-40 mirrors these at the adapter level)
import { describe, expect, it } from 'vitest';
import type { Game, QrId } from '@/lib/sheets/adapter';
import { evaluateReturn } from './return-rules';

const game = (over: Partial<Game>): Game => ({
  qrId: 'BG-007-A' as QrId, title: 'Catan', copy: 'A', zone: 'Strategy · 3', checkMethod: 'weight', refWeightG: 1250,
  toleranceG: 10, videoUrl: null, status: 'out', pilot: true, coverUrl: null, cover: null, ...over,
});
const catan = game({});
const codenames = game({ qrId: 'BG-012-A' as QrId, checkMethod: 'layout_card', refWeightG: null, toleranceG: null });

describe('the §3.5 mapping table', () => {
  it('weight within tolerance → ok, in', () => {
    expect(evaluateReturn(catan, { kind: 'weight', grams: 1240 }, 'stored')).toEqual({ checkResult: 'ok', flagReason: null, weightG: 1240, statusAfter: 'in' });
  });
  it('weight outside tolerance → flagged out_of_range, needs_check', () => {
    expect(evaluateReturn(catan, { kind: 'weight', grams: 1261 }, 'stored')).toEqual({ checkResult: 'flagged', flagReason: 'out_of_range', weightG: 1261, statusAfter: 'needs_check' });
  });
  it('"The scale isn\'t here" → flagged no_scale, weight blank (PO-02)', () => {
    expect(evaluateReturn(catan, { kind: 'no_scale' }, 'stored')).toEqual({ checkResult: 'flagged', flagReason: 'no_scale', weightG: null, statusAfter: 'needs_check' });
  });
  it('ref or tolerance not valid → flagged no_reference, reading kept (RET-03 AC7)', () => {
    expect(evaluateReturn(game({ toleranceG: 1250 }), { kind: 'weight', grams: 1250 }, 'stored')).toMatchObject({ checkResult: 'flagged', flagReason: 'no_reference', weightG: 1250 });
    expect(evaluateReturn(game({ refWeightG: null }), { kind: 'weight', grams: 1250 }, 'stored')).toMatchObject({ flagReason: 'no_reference' });
  });
  it('layout card: All here → layout_card, in; missing → reported_missing; couldn\'t check → card_not_checked', () => {
    expect(evaluateReturn(codenames, { kind: 'layout_card', answer: 'all_here' }, 'stored')).toEqual({ checkResult: 'layout_card', flagReason: null, weightG: null, statusAfter: 'in' });
    expect(evaluateReturn(codenames, { kind: 'layout_card', answer: 'missing' }, 'stored')).toMatchObject({ checkResult: 'flagged', flagReason: 'reported_missing', statusAfter: 'needs_check' });
    expect(evaluateReturn(codenames, { kind: 'layout_card', answer: 'not_checked' }, 'stored')).toMatchObject({ flagReason: 'card_not_checked' });
  });
  it('check_method blank or invalid → flagged bad_method, no check asked (RET-05 AC5)', () => {
    expect(evaluateReturn(game({ checkMethod: null }), { kind: 'none' }, 'stored')).toEqual({ checkResult: 'flagged', flagReason: 'bad_method', weightG: null, statusAfter: 'needs_check' });
  });
  it('a reading that does not fit the method is a programming error, never a guess', () => {
    expect(() => evaluateReturn(catan, { kind: 'layout_card', answer: 'all_here' }, 'stored')).toThrow(TypeError);
  });
});

describe('L-07 fallback with L-08 (A1, CT-40)', () => {
  it('a passed weight check → flagged photo_failed, reading kept', () => {
    expect(evaluateReturn(catan, { kind: 'weight', grams: 1250 }, 'fallback')).toEqual({ checkResult: 'flagged', flagReason: 'photo_failed', weightG: 1250, statusAfter: 'needs_check' });
  });
  it('layout card All here → flagged photo_failed', () => {
    expect(evaluateReturn(codenames, { kind: 'layout_card', answer: 'all_here' }, 'fallback')).toMatchObject({ checkResult: 'flagged', flagReason: 'photo_failed' });
  });
  it('an already-flagged return keeps its own reason (L-08)', () => {
    expect(evaluateReturn(catan, { kind: 'weight', grams: 1300 }, 'fallback')).toMatchObject({ flagReason: 'out_of_range' });
    expect(evaluateReturn(catan, { kind: 'no_scale' }, 'fallback')).toMatchObject({ flagReason: 'no_scale' });
  });
  it('paper rows are evaluated like stored ones', () => {
    expect(evaluateReturn(catan, { kind: 'weight', grams: 1250 }, 'paper')).toMatchObject({ checkResult: 'ok' });
  });
});
