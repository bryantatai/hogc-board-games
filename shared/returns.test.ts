import { describe, expect, it } from 'vitest';
import { dispatch } from './actions.ts';
import { MSG, borrow } from './borrow.ts';
import type { TelegramUser } from './initdata.ts';
import { RMSG, isJpegBase64, returnCopy, returnUnweighed, toleranceFor, verdictFor } from './returns.ts';
import type { CopyRow, GameRow, LoanRow, MemberRow } from './rows.ts';
import { copyView, memoryDb, type Tables } from './views.ts';

const NOW = new Date('2026-11-30T13:05:00Z');
const PHOTO = '/9j/' + 'A'.repeat(400);
const RID = 'r-aaaaaaaaaaaaaaaaaaaa';
const RID2 = 'r-bbbbbbbbbbbbbbbbbbbb';

const game = (id: string, title: string): GameRow => ({
  game_id: id, title, players: '', minutes: '', mood: '', pitch: '', loans_rank: 1, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true,
});
const copy = (code: string, weight: number | null, over: Partial<CopyRow> = {}): CopyRow => ({
  code, game_id: code.split('-')[0]!, set_letter: code.split('-')[1]!, shelf: 'A2', weight_g: weight, tolerance_g: null,
  status: 'Active', status_reason: '', updated_at: '', location: '', ...over,
});
const member = (tgId: string): MemberRow => ({
  tg_id: tgId, first_name: 'X', username: '', cg: 'BE5', consent_version: '1', consent_at: '', write_access: 'unknown', created_at: '',
});
const loan = (id: string, code: string, tgId: string, over: Partial<LoanRow> = {}): LoanRow => ({
  loan_id: id, code, tg_id: tgId, borrowed_at: '', due_on: '2026-11-30', returned_at: '', returned_by: '', check_result: '',
  flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '', ...over,
});
const user = (id: string): TelegramUser => ({ id, firstName: 'X', lastName: '', username: '', languageCode: '', allowsWriteToPm: false });

function setup(over: Partial<Tables> = {}) {
  const t: Tables = {
    games: [game('CDN', 'Codenames'), game('JNS', 'Jungle Speed')],
    copies: [copy('CDN-B', 500), copy('JNS-A', 700, { tolerance_g: 3 }), copy('JNS-B', null)],
    loans: [loan('L-1', 'CDN-B', '100'), loan('L-2', 'JNS-A', '100'), loan('L-3', 'JNS-B', '200')],
    members: [member('100'), member('200')],
    crew: [],
    settings: [{ key: 'tolerance_default_g', value: '10' }],
    attempts: [],
    ...over,
  };
  return { t, db: memoryDb(t) };
}

const ret = (db: ReturnType<typeof memoryDb>, me: string, code: string, typedG: number, rid = RID) =>
  returnCopy(db, user(me), rid, { code, typedG, photo: PHOTO }, NOW);

describe('rules', () => {
  it('verdict: within tolerance is ok; off is retry, then crew; unknown weight goes to crew', () => {
    expect(verdictFor(505, 500, 10, 1)).toBe('ok');
    expect(verdictFor(490, 500, 10, 2)).toBe('ok');
    expect(verdictFor(511, 500, 10, 1)).toBe('retry');
    expect(verdictFor(511, 500, 10, 2)).toBe('crew');
    expect(verdictFor(500, null, 10, 1)).toBe('crew');
  });

  it('tolerance: the copy, then Settings, then 10 g', () => {
    const { db } = setup();
    expect(toleranceFor(db, copy('X-A', 1, { tolerance_g: 3 }))).toBe(3);
    expect(toleranceFor(db, copy('X-A', 1))).toBe(10);
    expect(toleranceFor(memoryDb({ settings: [{ key: 'tolerance_default_g', value: '25' }] }), copy('X-A', 1))).toBe(25);
    expect(toleranceFor(memoryDb({}), copy('X-A', 1))).toBe(10);
  });

  it('accepts only base64 JPEGs of a sane size', () => {
    expect(isJpegBase64(PHOTO)).toBe(true);
    expect(isJpegBase64('iVBORw0KGgo' + 'A'.repeat(400))).toBe(false); // PNG
    expect(isJpegBase64('/9j/' + 'A'.repeat(10))).toBe(false);
    expect(isJpegBase64('/9j/' + 'A'.repeat(900_000))).toBe(false);
    expect(isJpegBase64('/9j/<script>' + 'A'.repeat(400))).toBe(false);
  });
});

describe('returnUnweighed (crew skip the weighing)', () => {
  const crew = [{ tg_id: '900', name: 'Crew', role: 'crew' as const, active: true }, { tg_id: '901', name: 'Left', role: 'crew' as const, active: false }];
  const skip = (db: ReturnType<typeof memoryDb>, me: string, code = 'cdn-b', rid = RID) => returnUnweighed(db, user(me), rid, code, NOW);

  it('closes the loan without a photo or weight, frees the box, tells the borrower and leaves a "crew" try', () => {
    const { t, db } = setup({ crew });
    expect(skip(db, '900')).toMatchObject({ ok: true, result: { verdict: 'ok', code: 'CDN-B', forSomeoneElse: true } });
    expect(t.loans[0]).toMatchObject({ returned_at: '2026-11-30T21:05:00+08:00', returned_by: '900', check_result: 'ok', flagged_at: '' });
    expect(t.attempts).toEqual([expect.objectContaining({ loan_id: 'L-1', attempt: 1, typed_g: null, photo_file_id: '', verdict: 'ok', weighed_by: 'crew', request_id: RID })]);
    expect(copyView(db, '100', 'CDN-B')?.status).toBe('free');
    expect(t.loans[1]!.returned_at).toBe('');
  });

  it('works after a weight that looked off, and for a box never weighed', () => {
    const { t, db } = setup({ crew });
    ret(db, '900', 'CDN-B', 470);
    expect(skip(db, '900', 'CDN-B', RID2)).toMatchObject({ ok: true });
    expect(t.attempts.map((a) => [a.attempt, a.verdict, a.weighed_by])).toEqual([[1, 'retry', 'typed'], [2, 'ok', 'crew']]);
    expect(skip(db, '900', 'JNS-B', 'r-cccccccccccccccccccc')).toMatchObject({ ok: true, result: { verdict: 'ok' } });
  });

  it('refuses members, past crew, their own loan, unknown stickers and boxes already back, and changes nothing', () => {
    const { t, db } = setup({ crew, loans: [loan('L-1', 'CDN-B', '100'), loan('L-2', 'JNS-A', '900')] });
    for (const me of ['100', '200', '901']) expect(skip(db, me)).toEqual({ ok: false, code: 'forbidden', message: RMSG.crewOnly });
    expect(skip(db, '900', 'JNS-A')).toEqual({ ok: false, code: 'invalid', message: RMSG.ownGame });
    expect(skip(db, '900', 'ZZZ-A')).toMatchObject({ ok: false, code: 'not_found' });
    expect(skip(db, '900', 'JNS-B')).toMatchObject({ ok: false, code: 'conflict' });
    expect(t.attempts).toEqual([]);
    expect(t.loans.every((l) => l.returned_at === '')).toBe(true);
  });

  it('a repeated request answers the same and writes nothing more; a second tap finds it already back', () => {
    const { t, db } = setup({ crew });
    const first = skip(db, '900');
    expect(skip(db, '900')).toEqual(first);
    expect(t.attempts).toHaveLength(1);
    expect(skip(db, '900', 'CDN-B', RID2)).toMatchObject({ ok: false, code: 'conflict' });
  });
});

describe('returnCopy', () => {
  it('a weight in range closes the loan and saves one attempt with the photo', () => {
    const { t, db } = setup();
    const out = ret(db, '100', 'cdn-b', 506);
    expect(out).toEqual({
      ok: true,
      result: { verdict: 'ok', code: 'CDN-B', title: 'Codenames', gameId: 'CDN', shelf: 'A2', location: '', triesLeft: 0, forSomeoneElse: false },
    });
    expect(t.loans[0]).toMatchObject({ returned_at: '2026-11-30T21:05:00+08:00', returned_by: '100', check_result: 'ok', flagged_at: '' });
    expect(t.attempts).toEqual([
      {
        attempt_id: 'A-aaaaaaaaaaaaaaaaaaaa', loan_id: 'L-1', attempt: 1, typed_g: 506, photo_file_id: 'memory-photo-1',
        verdict: 'ok', at: '2026-11-30T21:05:00+08:00', request_id: RID, weighed_by: 'typed',
      },
    ]);
    expect(copyView(db, '100', 'CDN-B')?.status).toBe('free');
  });

  it('off once: retry, the loan stays open; off twice: crew, closed and flagged, and nobody can borrow it', () => {
    const { t, db } = setup();
    expect(ret(db, '100', 'CDN-B', 470)).toMatchObject({ ok: true, result: { verdict: 'retry', triesLeft: 1 } });
    expect(t.loans[0]!.returned_at).toBe('');
    expect(ret(db, '100', 'CDN-B', 471, RID2)).toMatchObject({ ok: true, result: { verdict: 'crew', triesLeft: 0 } });
    expect(t.loans[0]).toMatchObject({ check_result: 'crew', flagged_at: '2026-11-30T21:05:00+08:00', returned_by: '100' });
    expect(t.attempts.map((a) => [a.attempt, a.verdict])).toEqual([
      [1, 'retry'],
      [2, 'crew'],
    ]);
    expect(copyView(db, '200', 'CDN-B')).toMatchObject({ status: 'checking', availableCount: 0 });
    expect(borrow(db, user('200'), 'r-cccccccccccccccccccc', { code: 'CDN-B' }, NOW)).toEqual({ ok: false, code: 'conflict', message: MSG.checking });
  });

  it('the copy tolerance overrides the default', () => {
    const { db } = setup();
    expect(ret(db, '100', 'JNS-A', 705)).toMatchObject({ result: { verdict: 'retry' } });
  });

  it('no expected weight on file: straight to crew', () => {
    const { t, db } = setup();
    expect(ret(db, '200', 'JNS-B', 300)).toMatchObject({ result: { verdict: 'crew' } });
    expect(t.loans[2]!.check_result).toBe('crew');
  });

  it('returning for someone else closes their loan with me as returned_by', () => {
    const { t, db } = setup();
    expect(ret(db, '200', 'CDN-B', 500)).toMatchObject({ result: { verdict: 'ok', forSomeoneElse: true } });
    expect(t.loans[0]).toMatchObject({ tg_id: '100', returned_by: '200' });
  });

  it('a repeated request id answers the same and writes nothing new', () => {
    const { t, db } = setup();
    const first = ret(db, '100', 'CDN-B', 470);
    expect(ret(db, '100', 'CDN-B', 470)).toEqual(first);
    expect(t.attempts).toHaveLength(1);
  });

  it('refuses a copy that is not out, unknown stickers, bad numbers and bad photos', () => {
    const { t, db } = setup({ loans: [loan('L-1', 'CDN-B', '100', { returned_at: 'x' })] });
    expect(ret(db, '100', 'CDN-B', 500)).toEqual({ ok: false, code: 'conflict', message: RMSG.notOut });
    expect(ret(db, '100', 'ZZZ-9', 500)).toMatchObject({ code: 'not_found' });
    const fresh = setup();
    for (const g of [0, -5, 1.5, 20_001]) expect(ret(fresh.db, '100', 'CDN-B', g)).toMatchObject({ code: 'invalid', message: RMSG.badWeight });
    expect(returnCopy(fresh.db, user('100'), RID, { code: 'CDN-B', typedG: 500, photo: 'nope' }, NOW)).toMatchObject({
      code: 'invalid',
      message: RMSG.badPhoto,
    });
    expect(t.attempts).toHaveLength(0);
    expect(fresh.t.attempts).toHaveLength(0);
  });

  it('never tells the member the expected weight, difference or tolerance', () => {
    const { db } = setup();
    for (const g of [500, 470, 471]) {
      const text = JSON.stringify(ret(db, '100', 'CDN-B', g, `r-${String(g).padEnd(20, 'x')}`));
      expect(text).not.toMatch(/weight|tolerance|expected|diff/i);
      expect(text).not.toContain('500');
    }
  });

  it('dispatch: validates the payload and runs in the lock', () => {
    const { db } = setup();
    let locks = 0;
    const counted = { ...db, withLock: <T>(fn: () => T) => (locks++, fn()) };
    const deps = { db: counted, now: () => NOW, authenticate: () => user('100') };
    for (const payload of [{}, { code: 'CDN-B', typedG: '500', photo: PHOTO }, { code: 'CDN-B', typedG: 500 }]) {
      expect(dispatch({ action: 'loan.return', initData: 'x', requestId: RID, payload }, deps)).toMatchObject({ code: 'invalid' });
    }
    expect(dispatch({ action: 'loan.return', initData: 'x', requestId: RID, payload: { code: 'CDN-B', typedG: 500, photo: PHOTO } }, deps)).toMatchObject({
      ok: true,
      data: { verdict: 'ok' },
    });
    expect(locks).toBe(1);
  });
});
