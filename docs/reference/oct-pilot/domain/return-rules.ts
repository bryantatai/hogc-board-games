// src/domain/return-rules.ts · BR-14, BR-17, BR-19, US-RET-03, US-RET-05, US-RET-06 (no_scale, PO-02), US-RET-10,
// L-07 / L-08 (photo fallback), integration-spec §3.5 table. This is the `ReturnRules.evaluate` body (A1).
// Pure. "Retired stays retired" is applied by the adapter (it knows the fresh status), not here.
import type { CheckResult, FlagReason, Game, ReturnReading, ReturnRules } from '@/lib/sheets/adapter';
import { weightOutcome } from './weight';

export interface ReturnEvaluation {
  checkResult: CheckResult; flagReason: FlagReason | null; weightG: number | null; statusAfter: 'in' | 'needs_check';
}

const flagged = (flagReason: FlagReason, weightG: number | null = null): ReturnEvaluation =>
  ({ checkResult: 'flagged', flagReason, weightG, statusAfter: 'needs_check' });

function checkOnly(game: Game, reading: ReturnReading): ReturnEvaluation {
  if (game.checkMethod === 'weight') {
    if (reading.kind === 'no_scale') return flagged('no_scale');                 // PO-02: a photo of the box
    if (reading.kind !== 'weight') throw new TypeError('a weight copy needs a weight reading or no_scale');
    const outcome = weightOutcome(reading.grams, game.refWeightG, game.toleranceG);
    if (outcome === 'ok') return { checkResult: 'ok', flagReason: null, weightG: reading.grams, statusAfter: 'in' };
    return flagged(outcome, reading.grams);                                        // out_of_range | no_reference
  }
  if (game.checkMethod === 'layout_card') {
    if (reading.kind !== 'layout_card') throw new TypeError('a layout-card copy needs a layout_card answer');
    if (reading.answer === 'all_here') return { checkResult: 'layout_card', flagReason: null, weightG: null, statusAfter: 'in' };
    return flagged(reading.answer === 'missing' ? 'reported_missing' : 'card_not_checked');
  }
  return flagged('bad_method');                                                    // RET-05 AC5: no check asked
}

/**
 * A1 / L-08: with `photo === 'fallback'` (two server-seen failed uploads, PHOTO_FALLBACK on) a check that PASSED
 * becomes flagged / photo_failed / needs_check, keeping the reading; a check that already flags keeps its reason.
 */
export function evaluateReturn(game: Game, reading: ReturnReading, photo: 'stored' | 'fallback' | 'paper'): ReturnEvaluation {
  const r = checkOnly(game, reading);
  if (photo === 'fallback' && r.checkResult !== 'flagged') return flagged('photo_failed', r.weightG);
  return r;
}

export const returnRules: ReturnRules = { evaluate: evaluateReturn };

/** The reading the screen must collect for this copy (RET-03 AC1, RET-05 AC1, AC5). */
export function readingKindFor(game: Pick<Game, 'checkMethod'>): 'weight' | 'layout_card' | 'none' {
  return game.checkMethod ?? 'none';
}
