// Weighing before borrowing, and how a return is judged with a before weight. All weights here are made up.
import { describe, expect, it } from 'vitest';
import { dispatch } from './actions.ts';
import { BMSG, BEFORE_MS, beforeFields, parseBeforeWeight, sheetToleranceFor, weighBefore, weighBorrowFor } from './before.ts';
import { borrowMany } from './borrow.ts';
import { borrowFor, resolveCheck } from './crew.ts';
import { dashboardView } from './dashboard.ts';
import type { TelegramUser } from './initdata.ts';
import { judge, returnCopy } from './returns.ts';
import type { CopyRow, GameRow, LoanRow, MemberRow } from './rows.ts';
import { memoryScaleStore, type ScaleState } from './scale.ts';
import { memoryDb, type Tables } from './views.ts';

const NOW = new Date('2026-12-25T05:00:00Z');
const PHOTO = '/9j/' + 'A'.repeat(400);
const RID = 'r-aaaaaaaaaaaaaaaaaaaa';
const rid = (c: string) => `r-${c.repeat(20)}`;

const game = (id: string): GameRow => ({
  game_id: id, title: id, players: '', minutes: '', mood: '', pitch: '', loans_rank: 1, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true,
});
const copy = (code: string, weight: number | null, over: Partial<CopyRow> = {}): CopyRow => ({
  code, game_id: code.split('-')[0]!, set_letter: 'A', shelf: 'A2', weight_g: weight, tolerance_g: null,
  status: 'Active', status_reason: '', updated_at: '', location: '', ...over,
});
const member = (tgId: string): MemberRow => ({
  tg_id: tgId, first_name: `M${tgId}`, username: '', cg: 'BE5', consent_version: '1', consent_at: '', write_access: 'unknown', created_at: '',
});
const user = (id: string): TelegramUser => ({ id, firstName: 'X', lastName: '', username: '', languageCode: '', allowsWriteToPm: false });
const ME = user('100');
const CREW = user('900');

function setup(settings: { key: string; value: string }[] = []) {
  const t: Tables = {
    games: ['AAA', 'BBB', 'CCC'].map(game),
    copies: [copy('AAA-A', 500), copy('BBB-A', 700), copy('CCC-A', null)],
    loans: [],
    members: [member('100'), member('200')],
    crew: [{ tg_id: '900', name: 'Crew', role: 'crew', active: true }],
    settings: [{ key: 'tolerance_default_g', value: '10' }, ...settings],
    attempts: [],
    statusEvents: [],
    reminders: [],
  };
  return { t, db: memoryDb(t) };
}

let clock = 1_000_000;
const scaleWith = (state: Partial<ScaleState> | null) =>
  memoryScaleStore(state && { scaleId: 's', state: 'placed', grams: 500, placement: 'p1', seenAt: clock, placedAt: clock, ...state }, () => clock);

const errorOf = (o: { ok: boolean }) => (o as unknown as { message: string }).message;

describe('who weighs before borrowing', () => {
  it('on: everyone · crew: crew only · off or not set: nobody', () => {
    const roles = (v?: string) => (['member', 'crew', 'ic'] as const).map((r) => weighBorrowFor(setup(v === undefined ? [] : [{ key: 'borrow_weigh', value: v }]).db, r));
    expect(roles('on')).toEqual([true, true, true]);
    expect(roles(' On ')).toEqual([true, true, true]);
    expect(roles('crew')).toEqual([false, true, true]);
    expect(roles('off')).toEqual([false, false, false]);
    expect(roles()).toEqual([false, false, false]);
  });

  it('the far-off limit: Settings, else 20 g, and never tighter than the box has', () => {
    expect(sheetToleranceFor(setup().db, { tolerance_g: null })).toBe(20);
    expect(sheetToleranceFor(setup([{ key: 'tolerance_sheet_g', value: '35' }]).db, { tolerance_g: null })).toBe(35);
    expect(sheetToleranceFor(setup([{ key: 'tolerance_sheet_g', value: 'lots' }]).db, { tolerance_g: null })).toBe(20);
    expect(sheetToleranceFor(setup().db, { tolerance_g: 40 })).toBe(40);
  });
});

describe('one weighing', () => {
  it('typed: fine near the crew weight; far off asks once, then takes it', () => {
    const { db } = setup();
    const s = scaleWith(null);
    expect(weighBefore(db, s, ME, { code: 'aaa-a', typedG: 512 }, 'B-1')).toEqual({ ok: true, data: { weighId: '', scale: 'ok', check: 'ok' } });
    expect(weighBefore(db, s, ME, { code: 'BBB-A', typedG: 600 }, 'B-2')).toMatchObject({ data: { check: 'retry' } });
    expect(weighBefore(db, s, ME, { code: 'BBB-A', typedG: 600 }, 'B-3')).toMatchObject({ data: { check: 'ok' } });
    // Someone else's first try is their own.
    expect(weighBefore(db, s, user('200'), { code: 'BBB-A', typedG: 600 }, 'B-4')).toMatchObject({ data: { check: 'retry' } });
  });

  it('tries cannot be used to guess the crew weight: only the first answer says anything', () => {
    const { db } = setup();
    const s = scaleWith(null);
    weighBefore(db, s, ME, { code: 'AAA-A', typedG: 500 }, 'B-0');
    const answers = [1, 100, 300, 480, 500, 520, 900].map((g) => JSON.stringify(weighBefore(db, s, ME, { code: 'AAA-A', typedG: g }, 'B-x')));
    expect(new Set(answers).size).toBe(1);
  });

  it('a box crew never weighed is never "off"', () => {
    expect(weighBefore(setup().db, scaleWith(null), ME, { code: 'CCC-A', typedG: 5 }, 'B-1')).toMatchObject({ data: { check: 'ok' } });
  });

  it.each([0, -5, 1.5, 20_001, Number.NaN])('typed %s is refused', (g) => {
    expect(errorOf(weighBefore(setup().db, null, ME, { code: 'AAA-A', typedG: g }, 'B-1'))).toBe(BMSG.badWeight);
  });

  it('connected scale: keeps the weight under an id and never says it', () => {
    const { db } = setup();
    const s = scaleWith({ grams: 501.4 });
    const out = weighBefore(db, s, ME, { code: 'AAA-A' }, 'B-1');
    expect(out).toEqual({ ok: true, data: { weighId: 'B-1', scale: 'ok', check: 'ok' } });
    expect(s.captures.get('B-1')).toMatchObject({ code: 'AAA-A', grams: 501.4, tgId: '100', loanId: '' });
  });

  it('scale off, not zeroed, or none at all: says so', () => {
    const { db } = setup();
    const off = { ok: true, data: { weighId: '', scale: 'offline', check: 'ok' } };
    expect(weighBefore(db, null, ME, { code: 'AAA-A' }, 'B-1')).toEqual(off);
    expect(weighBefore(db, scaleWith(null), ME, { code: 'AAA-A' }, 'B-1')).toEqual(off);
    expect(weighBefore(db, scaleWith({ needsTare: true }), ME, { code: 'AAA-A' }, 'B-1')).toEqual(off);
    expect(weighBefore(db, scaleWith({ seenAt: clock - 200_000 }), ME, { code: 'AAA-A' }, 'B-1')).toEqual(off);
  });

  it('nothing on the scale: asks for the box', () => {
    expect(errorOf(weighBefore(setup().db, scaleWith({ state: 'empty', grams: 0, placement: '' }), ME, { code: 'AAA-A' }, 'B-1'))).toBe(BMSG.emptyScale);
  });

  it('several games: the last box still on the scale is not weighed again as the next one', () => {
    const { db } = setup();
    const s = scaleWith({ grams: 500 });
    weighBefore(db, s, ME, { code: 'AAA-A' }, 'B-1');
    expect(errorOf(weighBefore(db, s, ME, { code: 'BBB-A', others: ['B-1'] }, 'B-2'))).toBe(BMSG.swapBox);
    s.putState({ scaleId: 's', state: 'placed', grams: 700, placement: 'p2', seenAt: s.now(), placedAt: s.now() });
    expect(weighBefore(db, s, ME, { code: 'BBB-A', others: ['B-1'] }, 'B-2')).toMatchObject({ data: { weighId: 'B-2', check: 'ok' } });
  });

  it('unknown sticker, or a box that is out', () => {
    const { t, db } = setup();
    expect(weighBefore(db, null, ME, { code: 'ZZZ-Z', typedG: 5 }, 'B')).toMatchObject({ ok: false, code: 'not_found' });
    borrowMany(db, user('200'), RID, { codes: ['AAA-A'] }, NOW);
    expect(t.loans).toHaveLength(1);
    expect(weighBefore(db, null, ME, { code: 'AAA-A', typedG: 5 }, 'B')).toMatchObject({ ok: false, code: 'conflict' });
  });

  it('only well-formed weights get in', () => {
    expect(parseBeforeWeight({ code: 'AAA-A', typedG: 5 })).toEqual({ code: 'AAA-A', typedG: 5 });
    expect(parseBeforeWeight({ code: 'AAA-A', weighId: 'B-1', extra: 1 })).toEqual({ code: 'AAA-A', weighId: 'B-1' });
    expect(parseBeforeWeight({ code: 'AAA-A', skipped: true })).toEqual({ code: 'AAA-A', skipped: true });
    for (const bad of [null, 'x', {}, { code: 'A' }, { code: 1, typedG: 5 }, { code: 'A', typedG: '5' }, { code: 'A', typedG: -1 }, { code: 'A', typedG: 1.5 }, { code: 'A', weighId: 'x'.repeat(41) }, { code: 'A', skipped: 'yes' }]) {
      expect(parseBeforeWeight(bad)).toBeNull();
    }
  });
});

describe('borrowing several games keeps a before weight for each', () => {
  it('scale, typed and not weighed side by side; the crew weight is never touched', () => {
    const { t, db } = setup();
    const s = scaleWith({ grams: 498.6 });
    weighBefore(db, s, ME, { code: 'AAA-A' }, 'B-1');
    const weights = [{ code: 'AAA-A', weighId: 'B-1' }, { code: 'BBB-A', typedG: 640 }, { code: 'CCC-A', skipped: true as const }];
    const out = borrowMany(db, ME, RID, { codes: ['aaa-a', 'BBB-A', 'CCC-A'], weights }, NOW, s);
    expect(out).toMatchObject({ ok: true, many: { failed: [] } });
    expect(JSON.stringify(out)).not.toMatch(/498|640|weight|before/);
    expect(t.loans.map((l) => [l.code, l.member_before_g, l.before_by, l.member_after_g])).toEqual([
      ['AAA-A', 498.6, 'member: scale', null],
      ['BBB-A', 640, 'member: typed', null],
      ['CCC-A', null, 'member: not weighed', null],
    ]);
    expect(t.copies.map((c) => c.weight_g)).toEqual([500, 700, null]);
    expect(t.copies.map((c) => c.member_last_g ?? null)).toEqual([498.6, 640, null]);
  });

  it("someone else's, another game's, or an old weighing does not count, and never blocks the borrow", () => {
    const { db } = setup();
    const s = scaleWith({ grams: 500 });
    weighBefore(db, s, ME, { code: 'AAA-A' }, 'B-1');
    const none = { member_before_g: null, before_by: '' };
    const w = { code: 'AAA-A', weighId: 'B-1' };
    expect(beforeFields(s, ME, 'AAA-A', w, 'member')).toEqual({ member_before_g: 500, before_by: 'member: scale' });
    expect(beforeFields(s, user('200'), 'AAA-A', w, 'member')).toEqual(none);
    expect(beforeFields(s, ME, 'BBB-A', w, 'member')).toEqual(none);
    expect(beforeFields(s, ME, 'AAA-A', { code: 'AAA-A', weighId: 'B-nope' }, 'member')).toEqual(none);
    clock += BEFORE_MS + 1;
    expect(beforeFields(s, ME, 'AAA-A', w, 'member')).toEqual(none);
  });

  it('an app from before this (no weights sent) still borrows', () => {
    const { t, db } = setup([{ key: 'borrow_weigh', value: 'on' }]);
    expect(borrowMany(db, ME, RID, { codes: ['AAA-A'] }, NOW)).toMatchObject({ ok: true });
    expect(t.loans[0]).toMatchObject({ member_before_g: null, before_by: '' });
  });

  it('crew lending: the Sheet says crew weighed it, or skipped it', () => {
    const { t, db } = setup();
    borrowFor(db, CREW, RID, { code: 'AAA-A', name: 'Guest', cg: 'BE5', weight: { code: 'AAA-A', typedG: 501 } }, NOW);
    borrowFor(db, CREW, rid('b'), { code: 'BBB-A', name: 'Guest', cg: 'BE5', weight: { code: 'BBB-A', skipped: true } }, NOW);
    borrowFor(db, CREW, rid('c'), { code: 'CCC-A', name: 'Guest', cg: 'BE5' }, NOW);
    expect(t.loans.map((l) => [l.member_before_g, l.before_by])).toEqual([[501, 'crew: typed'], [null, 'crew: not weighed'], [null, '']]);
  });
});

describe('judging a return', () => {
  const loan = (before: number | null, by = 'member: scale'): LoanRow => ({
    loan_id: 'L-1', code: 'AAA-A', tg_id: '100', borrowed_at: '', due_on: '', returned_at: '', returned_by: '', check_result: '',
    member_before_g: before, before_by: by, member_after_g: null, flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '',
  });
  // [what happened, crew weight, before, after, attempt, verdict], with 3 g allowed on the scale and 20 g from the crew weight.
  it.each([
    ['all the same', 500, 500, 500, 1, 'ok'],
    ['no before weight: as it always was, ok', 500, null, 502, 1, 'ok'],
    ['no before weight: as it always was, retry', 500, null, 515, 1, 'retry'],
    ['no before weight: as it always was, crew', 500, null, 515, 2, 'crew'],
    ['the crew weight is a bit out of date, the game is whole', 500, 515, 516, 1, 'ok'],
    ['exactly 20 g from the crew weight is still fine', 500, 520, 520, 1, 'ok'],
    ['came back as it left, but both far from the crew weight: crew, with no second try', 500, 540, 540, 1, 'crew'],
    ['something was lost during this loan', 500, 515, 508, 1, 'retry'],
    ['something was lost during this loan, second try', 500, 515, 508, 2, 'crew'],
    ['the before weight was mistyped, but it is right now', 500, 900, 501, 1, 'ok'],
    ['never weighed by crew: before and after agree', null, 300, 302, 1, 'ok'],
    ['never weighed by crew: they differ', null, 300, 280, 1, 'retry'],
    ['never weighed at all', null, null, 300, 1, 'crew'],
  ] as const)('%s', (_, crewG, before, after, attempt, verdict) => {
    expect(judge(setup().db, copy('AAA-A', crewG), loan(before), after, 3, attempt)).toBe(verdict);
  });

  it('a typed before weight gets a kitchen scale’s allowance, even when the return is on the connected scale', () => {
    const c = copy('AAA-A', 480);
    expect(judge(setup().db, c, loan(490, 'member: typed'), 498, 3, 1)).toBe('ok');
    expect(judge(setup().db, c, loan(490, 'member: scale'), 498, 3, 1)).toBe('retry');
    expect(judge(setup().db, c, loan(484, 'member: typed'), 496, 3, 1)).toBe('retry');
  });
});

describe('the whole way round', () => {
  const ret = (db: ReturnType<typeof memoryDb>, code: string, typedG: number, id: string) => returnCopy(db, ME, id, { code, typedG, photo: PHOTO }, NOW);

  it('borrow, return, crew check, new crew weight: the next return is fine by itself', () => {
    const { t, db } = setup();
    borrowMany(db, ME, RID, { codes: ['AAA-A'], weights: [{ code: 'AAA-A', typedG: 540 }] }, NOW);
    expect(dashboardView(db, NOW).out[0]).toMatchObject({ code: 'AAA-A', beforeOff: true });
    expect(ret(db, 'AAA-A', 541, rid('b'))).toMatchObject({ ok: true, result: { verdict: 'crew' } });
    expect(t.loans[0]).toMatchObject({ member_before_g: 540, member_after_g: 541, check_result: 'crew' });
    expect(dashboardView(db, NOW).checks[0]).toMatchObject({ expectedG: 500, beforeG: 540, sameAsBefore: true, newG: 541 });

    expect(resolveCheck(db, CREW, t.loans[0]!.loan_id, 'ok', NOW, true)).toMatchObject({ ok: true });
    expect(t.copies[0]).toMatchObject({ weight_g: 541, status: 'Active' });
    expect(t.statusEvents).toEqual([expect.objectContaining({ code: 'AAA-A', from: 'Active', to: 'Active', by: '900', reason: 'Crew weight 500 g → 541 g (return check)' })]);
    // Tapped twice: the same answer, and no second change.
    expect(resolveCheck(db, CREW, t.loans[0]!.loan_id, 'ok', NOW, true)).toMatchObject({ ok: true });
    expect(t.statusEvents).toHaveLength(1);

    borrowMany(db, ME, rid('c'), { codes: ['AAA-A'] }, NOW);
    expect(ret(db, 'AAA-A', 540, rid('d'))).toMatchObject({ result: { verdict: 'ok' } });
  });

  it('without the tick, or with pieces missing, the crew weight stays', () => {
    for (const [outcome, tick] of [['ok', false], ['missing', true]] as const) {
      const { t, db } = setup();
      borrowMany(db, ME, RID, { codes: ['AAA-A'], weights: [{ code: 'AAA-A', typedG: 540 }] }, NOW);
      ret(db, 'AAA-A', 540, rid('b'));
      resolveCheck(db, CREW, t.loans[0]!.loan_id, outcome, NOW, tick);
      expect(t.copies[0]!.weight_g).toBe(500);
    }
  });

  it('a member cannot set the crew weight', () => {
    const { t, db } = setup();
    borrowMany(db, ME, RID, { codes: ['AAA-A'], weights: [{ code: 'AAA-A', typedG: 540 }] }, NOW);
    ret(db, 'AAA-A', 540, rid('b'));
    expect(resolveCheck(db, ME, t.loans[0]!.loan_id, 'ok', NOW, true)).toMatchObject({ ok: false, code: 'forbidden' });
    expect(t.copies[0]!.weight_g).toBe(500);
  });

  it('a first try that is off is not kept as the after weight; the one that decides it is', () => {
    const { t, db } = setup();
    borrowMany(db, ME, RID, { codes: ['AAA-A'], weights: [{ code: 'AAA-A', typedG: 500 }] }, NOW);
    expect(ret(db, 'AAA-A', 400, rid('b'))).toMatchObject({ result: { verdict: 'retry' } });
    expect(t.loans[0]!.member_after_g).toBeNull();
    expect(t.copies[0]!.member_last_g).toBe(500);
    expect(ret(db, 'AAA-A', 499, rid('c'))).toMatchObject({ result: { verdict: 'ok' } });
    expect(t.loans[0]!.member_after_g).toBe(499);
    expect(dashboardView(db, NOW).games.find((g) => g.gameId === 'AAA')!.copies[0]).toMatchObject({ weightG: 500, memberG: 499 });
  });

  it('bad weights in a request are refused by the API', () => {
    const { db } = setup();
    const call = (action: string, payload: unknown) => dispatch({ action, initData: 'x', requestId: RID, payload }, { db, scale: scaleWith(null), authenticate: () => ME });
    expect(call('loan.borrowMany', { codes: ['AAA-A'], weights: 'no' })).toMatchObject({ ok: false, code: 'invalid' });
    expect(call('loan.borrowMany', { codes: ['AAA-A'], weights: [{ code: 'AAA-A', typedG: -1 }] })).toMatchObject({ ok: false, code: 'invalid' });
    expect(call('loan.weighBefore', { code: 'AAA-A', typedG: 'x' })).toMatchObject({ ok: false, code: 'invalid' });
    expect(call('loan.weighBefore', { code: 'AAA-A', others: [1] })).toMatchObject({ ok: false, code: 'invalid' });
    expect(call('loan.borrowMany', { codes: ['AAA-A'], weights: [{ code: 'AAA-A', typedG: 500 }] })).toMatchObject({ ok: true });
  });
});
