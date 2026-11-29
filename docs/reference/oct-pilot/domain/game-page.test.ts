// game-page.test.ts · decision table 2.1 (first match wins) and QA table B-S1 (test-cases.md 1.12);
// copy-status and borrowable (BR-02, R-04, T-04) on the same rows.
import { describe, expect, it } from 'vitest';
import type { Game, Loan, LoanId, Phone, QrId, SgTimestamp } from '@/lib/sheets/adapter';
import { parseSgTimestamp } from '@/lib/clock/sg-time';
import { blockReason, freeCopies } from './borrowable';
import { copyState, isBorrowable, staleMirror } from './copy-status';
import { decideGamePage, type GamePageInput } from './game-page';

const NOW = parseSgTimestamp('2026-11-07T19:30:00+08:00')!;
const H = 3_600_000;
type G = NonNullable<GamePageInput['game']>;
const g = (over: Partial<G> = {}): G => ({ status: 'in', pilot: true, hasVideo: true, ...over });
const input = (over: Partial<GamePageInput>): GamePageInput => ({
  game: g(), openLoan: null, blocking: false, bag: { count: 0, hasThis: false }, rememberedFirst: null, nowMs: NOW, ...over,
});
const decide = (over: Partial<GamePageInput>) => {
  const d = decideGamePage(input(over));
  return `${d.status}/${d.state}/${d.primary ?? 'none'}`;
};
const mineRecent = { mine: true, borrowedAtMs: NOW - 1 * H };
const mineOld = { mine: true, borrowedAtMs: NOW - 3 * H };
const other = { mine: false, borrowedAtMs: NOW - 1 * H };

describe('B-S1: game-page state (first match wins)', () => {
  it('code not in Games, or malformed → unknown / Type the code', () => {
    expect(decide({ game: null })).toBe('unknown/default/type.submit_open');
  });
  it('mine, < 3 h, has video → out watch_first / Watch how-to (Return it second)', () => {
    const d = decideGamePage(input({ openLoan: mineRecent }));
    expect([d.status, d.state, d.primary, d.secondary]).toEqual(['out', 'watch_first', 'common.watch_howto', ['game.cta.return']]);
  });
  it('mine, ≥ 3 h or no video → out mine / Return it', () => {
    expect(decide({ openLoan: mineOld })).toBe('out/mine/game.cta.return');
    expect(decide({ openLoan: mineRecent, game: g({ hasVideo: false }) })).toBe('out/mine/game.cta.return');
  });
  it('mine, copy retired → out mine / Return it (2b comes before 2c)', () => {
    expect(decide({ openLoan: mineOld, game: g({ status: 'retired' }) })).toBe('out/mine/game.cta.return');
  });
  it('open loan, copy retired (someone else) → 2c retired_out / Return it', () => {
    expect(decide({ openLoan: other, game: g({ status: 'retired' }) })).toBe('out/retired_out/game.cta.return');
  });
  it.each([
    ['pilot = no', g({ pilot: false })], ['status in (stale mirror)', g({ status: 'in' })], ['status blank', g({ status: null })],
    ['status needs_check', g({ status: 'needs_check' })],
  ])('open loan, %s → 2d out other / Return it', (_label, game) => {
    expect(decide({ openLoan: other, game })).toBe('out/other/game.cta.return');
  });
  it('no loan, duplicate qr_id, or status blank → blocked / none', () => {
    expect(decide({ blocking: true })).toBe('blocked/default/none');
    expect(decide({ game: g({ status: null }) })).toBe('blocked/default/none');
  });
  it('no loan, blocking problem and retired → blocked (3 before 4)', () => {
    expect(decide({ blocking: true, game: g({ status: 'retired' }) })).toBe('blocked/default/none');
  });
  it('no loan, retired, pilot = no → retired (4 before 5)', () => {
    expect(decide({ game: g({ status: 'retired', pilot: false }) })).toBe('retired/default/none');
  });
  it('no loan, pilot = no, needs_check → not_live', () => {
    expect(decide({ game: g({ pilot: false, status: 'needs_check' }) })).toBe('not_live/default/none');
  });
  it('no loan, needs_check, Jun remembered → needs_check / "Borrow as Jun"', () => {
    expect(decide({ game: g({ status: 'needs_check' }), rememberedFirst: 'Jun' })).toBe('needs_check/default/game.cta.borrow_as');
  });
  it('no loan, status out (stale mirror), anon → in / Borrow', () => {
    expect(decide({ game: g({ status: 'out' }) })).toBe('in/default/game.cta.borrow');
  });
  it('no loan, status in: anon / Jun / bag has 2 / copy in bag', () => {
    expect(decide({})).toBe('in/default/game.cta.borrow');
    expect(decide({ rememberedFirst: 'Jun' })).toBe('in/default/game.cta.borrow_as');
    const d = decideGamePage(input({ bag: { count: 2, hasThis: false } }));
    expect([d.state, d.primary, d.bagCount]).toEqual(['bag_has', 'game.cta.add.other', 2]);
    expect(decide({ bag: { count: 1, hasThis: false } })).toBe('in/bag_has/game.cta.add.one');
    expect(decide({ bag: { count: 3, hasThis: true } })).toBe('in/in_bag/game.cta.in_bag');
  });
  // US-BOR-04 AC1 (stories v1.4, DEF-12): every known copy with a valid video shows Watch how-to, whatever its state.
  it('Watch how-to on every known copy with a video (2c, 2d, 3, 4, 5, 6, 7 incl. bag_has / in_bag); none on row 1 or without a video', () => {
    const video = (over: Partial<GamePageInput>) => decideGamePage(input(over)).secondary.includes('common.watch_howto');
    const rows: [string, Partial<GamePageInput>][] = [
      ['2b mine', { openLoan: mineOld }],
      ['2c retired_out', { game: g({ status: 'retired' }), openLoan: other }],
      ['2d other', { openLoan: other }],
      ['3 blocked', { blocking: true }],
      ['3 blank status', { game: g({ status: null }) }],
      ['4 retired', { game: g({ status: 'retired' }) }],
      ['5 not_live', { game: g({ pilot: false }) }],
      ['6 needs_check', { game: g({ status: 'needs_check' }) }],
      ['7 default', {}],
      ['7 bag_has', { bag: { count: 2, hasThis: false } }],
      ['7 in_bag', { bag: { count: 2, hasThis: true } }],
      ['6 in_bag', { game: g({ status: 'needs_check' }), bag: { count: 1, hasThis: true } }],
    ];
    for (const [name, over] of rows) {
      expect(video(over), name).toBe(true);
      const without = { ...over, game: { ...(over.game ?? g()), hasVideo: false } };
      expect(video(without), `${name} without a video`).toBe(false);
    }
    expect(video({ game: null }), '1 unknown').toBe(false);
    // 2a: Watch how-to is the main action, so not repeated as a secondary
    expect(decideGamePage(input({ openLoan: mineRecent })).secondary).toEqual(['game.cta.return']);
  });
});

const game = (over: Partial<Game> = {}): Game => ({
  qrId: 'BG-063-A' as QrId, title: 'Splendor', copy: 'A', zone: 'Strategy · 4', checkMethod: 'weight', refWeightG: 950,
  toleranceG: 6, videoUrl: null, status: 'in', pilot: true, coverUrl: null, cover: null, ...over,
});
const loan = (phone: string | null, over: Partial<Loan> = {}): Loan => ({
  loanId: 'L-023147' as LoanId, qrId: 'BG-063-A' as QrId, phone: phone as Phone | null, borrowedAt: '2026-11-07T18:00:00+08:00' as SgTimestamp,
  dueAt: '2026-11-07T23:59:59+08:00' as SgTimestamp, context: 'weekend', returnedAt: null, remindedAt: null, requestId: null,
  voidedAt: null, remindCount: 0, source: 'app', isOpen: true, ...over,
});
const JUN = '91234567' as Phone;

describe('blockReason (BR-02) and copy status (T-04)', () => {
  it.each([
    ['unknown code', undefined, [], 'unknown_code'],
    ['already yours', game(), [loan('91234567')], 'already_yours'],
    ['out to someone else', game(), [loan('87654321')], 'out'],
    ['erased phone on the open loan', game(), [loan(null)], 'out'],
    ['blank status', game({ status: null }), [], 'catalogue_problem'],
    ['retired', game({ status: 'retired' }), [], 'retired'],
    ['pilot = no', game({ pilot: false }), [], 'not_live'],
    ['needs a check (R-04: can be borrowed)', game({ status: 'needs_check' }), [], null],
    ['stale out mirror (T-04: counts as on the shelf)', game({ status: 'out' }), [], null],
    ['a closed or voided loan does not count', game(), [loan('87654321', { isOpen: false })], null],
  ] as const)('%s → %s', (_l, gm, loans, want) => {
    expect(blockReason(gm, loans, JUN)).toBe(want);
  });

  it('copy state and stale mirrors', () => {
    expect(copyState({ game: { status: 'out', pilot: true }, openLoans: 0, blocking: false })).toBe('in');
    expect(staleMirror({ game: { status: 'out', pilot: true }, openLoans: 0, blocking: false })).toBe('out_without_loan');
    expect(staleMirror({ game: { status: 'in', pilot: true }, openLoans: 1, blocking: false })).toBe('not_out_with_loan');
    expect(isBorrowable({ game: { status: 'needs_check', pilot: true }, openLoans: 0, blocking: false })).toBe(true);
    expect(isBorrowable({ game: { status: 'in', pilot: true }, openLoans: 0, blocking: true })).toBe(false);
  });

  it('free copies of the title, in copy-letter order', () => {
    const all = [game({ qrId: 'BG-063-C' as QrId }), game({ qrId: 'BG-063-B' as QrId }), game({ qrId: 'BG-064-A' as QrId }), game()];
    expect(freeCopies('BG-063-A' as QrId, all, () => true).map((x) => x.qrId)).toEqual(['BG-063-B', 'BG-063-C']);
  });
});
