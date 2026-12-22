import { describe, expect, it } from 'vitest';
import { dispatch } from './actions.ts';
import type { TelegramUser } from './initdata.ts';
import { RMSG, returnCopy, weighNow } from './returns.ts';
import type { CopyRow, GameRow, LoanRow, MemberRow } from './rows.ts';
import {
  ONLINE_MS, WEIGH_WAIT_MS, applyReport, keyMatches, logAfterReport, logIfOffline, memoryScaleStore, parseScaleDiag, parseScaleReport, plateNow,
  scaleReturnsFor, scaleToleranceFor, type ScaleDiag, type ScaleState,
} from './scale.ts';
import { memoryDb, sessionView, type Tables } from './views.ts';

const T0 = 1_765_000_000_000;
const NOW = new Date(T0);
const PHOTO = '/9j/' + 'A'.repeat(400);
const KEY = 'k'.repeat(32);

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
const loan = (id: string, code: string, tgId: string): LoanRow => ({
  loan_id: id, code, tg_id: tgId, borrowed_at: '', due_on: '2026-12-11', returned_at: '', returned_by: '', check_result: '',
  flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '',
});
const user = (id: string): TelegramUser => ({ id, firstName: 'X', lastName: '', username: '', languageCode: '', allowsWriteToPm: false });

function setup(over: Partial<Tables> = {}) {
  const t: Tables = {
    games: [game('CDN', 'Codenames'), game('JNS', 'Jungle Speed')],
    copies: [copy('CDN-B', 100), copy('JNS-A', 50)],
    loans: [loan('L-1', 'CDN-B', '100'), loan('L-2', 'JNS-A', '100')],
    members: [member('100'), member('200')],
    crew: [{ tg_id: '9', name: 'Crew', role: 'crew', active: true }],
    settings: [{ key: 'tolerance_default_g', value: '10' }],
    attempts: [],
    ...over,
  };
  return { t, db: memoryDb(t) };
}

const placed = (grams: number, placement = 'p-1', seenAt = T0): ScaleState => ({
  scaleId: 'hogc-scale', state: 'placed', grams, placement, seenAt, placedAt: seenAt,
});
const empty = (seenAt = T0): ScaleState => ({ scaleId: 'hogc-scale', state: 'empty', grams: 0, placement: '', seenAt, placedAt: 0 });

describe('scale reports', () => {
  it('accepts only well-formed reports, rounded to 0.1 g', () => {
    expect(parseScaleReport({ scaleId: 'hogc-scale', state: 'placed', grams: 100.04, placement: 'ab12-1' })).toEqual({
      scaleId: 'hogc-scale', state: 'placed', grams: 100, placement: 'ab12-1',
    });
    expect(parseScaleReport({ scaleId: 'hogc-scale', state: 'empty', grams: 0.3, placement: 'x' })).toMatchObject({ state: 'empty', placement: '' });
    expect(parseScaleReport({ scaleId: 'hogc-scale', state: 'placed', grams: 100, placement: '' })).toBeNull();
    expect(parseScaleReport({ scaleId: 'hogc scale!', state: 'placed', grams: 1, placement: 'a' })).toBeNull();
    expect(parseScaleReport({ scaleId: 'hogc-scale', state: 'on', grams: 1, placement: 'a' })).toBeNull();
    expect(parseScaleReport({ scaleId: 'hogc-scale', state: 'placed', grams: 99_999, placement: 'a' })).toBeNull();
    expect(parseScaleReport({ scaleId: 'hogc-scale', state: 'placed', grams: '100', placement: 'a' })).toBeNull();
  });

  it('checks the key; a short or missing key never matches', () => {
    expect(keyMatches(KEY, KEY)).toBe(true);
    expect(keyMatches(KEY + 'x', KEY)).toBe(false);
    expect(keyMatches('k'.repeat(31) + 'j', KEY)).toBe(false);
    expect(keyMatches(undefined, KEY)).toBe(false);
    expect(keyMatches('', '')).toBe(false);
    expect(keyMatches('short', 'short')).toBe(false);
  });

  it('a new placement id starts a new putting-on; a heartbeat keeps the time it went on', () => {
    const a = applyReport(null, { scaleId: 's', state: 'placed', grams: 100, placement: 'p-1' }, T0);
    const b = applyReport(a, { scaleId: 's', state: 'placed', grams: 100, placement: 'p-1' }, T0 + 60_000);
    const c = applyReport(b, { scaleId: 's', state: 'placed', grams: 50, placement: 'p-2' }, T0 + 70_000);
    expect([a.placedAt, b.placedAt, b.seenAt, c.placedAt]).toEqual([T0, T0, T0 + 60_000, T0 + 70_000]);
    expect(applyReport(c, { scaleId: 's', state: 'empty', grams: 0, placement: '' }, T0 + 80_000).placedAt).toBe(0);
  });

  it('the plate: placed, empty, or off when the scale has been quiet too long', () => {
    expect(plateNow(placed(100), T0 + 1000)).toEqual({ kind: 'placed', grams: 100, placement: 'p-1' });
    expect(plateNow(empty(), T0)).toEqual({ kind: 'empty' });
    expect(plateNow(placed(100), T0 + ONLINE_MS + 1)).toEqual({ kind: 'offline' });
    expect(plateNow(null, T0)).toEqual({ kind: 'offline' });
  });

  it('a scale that needs zeroing counts as off, so a low reading never decides a return', () => {
    expect(parseScaleReport({ scaleId: 'hogc-scale', state: 'empty', grams: -51.4, placement: '', needsTare: true })).toEqual({
      scaleId: 'hogc-scale', state: 'empty', grams: -51.4, placement: '', needsTare: true,
    });
    expect(parseScaleReport({ scaleId: 'hogc-scale', state: 'empty', grams: 0, placement: '', needsTare: 'yes' })).not.toHaveProperty('needsTare');
    expect(plateNow({ ...placed(60), needsTare: true }, T0)).toEqual({ kind: 'offline' });
    // Once zeroed, the next report has no flag and the plate counts again.
    const zeroed = applyReport({ ...placed(60), needsTare: true }, { scaleId: 'hogc-scale', state: 'placed', grams: 100, placement: 'p-2' }, T0);
    expect(plateNow(zeroed, T0)).toMatchObject({ kind: 'placed', grams: 100 });
  });
});

describe('settings', () => {
  it('scale_returns: on for everyone, crew for crew only, anything else off', () => {
    const db = (v: string) => memoryDb({ settings: [{ key: 'scale_returns', value: v }] });
    expect(scaleReturnsFor(db('on'), 'member')).toBe(true);
    expect(scaleReturnsFor(db('crew'), 'member')).toBe(false);
    expect(scaleReturnsFor(db('crew'), 'crew')).toBe(true);
    expect(scaleReturnsFor(db('Crew '), 'ic')).toBe(true);
    expect(scaleReturnsFor(db('off'), 'crew')).toBe(false);
    expect(scaleReturnsFor(memoryDb({}), 'crew')).toBe(false);
  });

  it('the session says whether to weigh with the scale', () => {
    const { db } = setup({ settings: [{ key: 'scale_returns', value: 'crew' }] });
    expect(sessionView(db, '100').scaleReturns).toBe(false);
    expect(sessionView(db, '9').scaleReturns).toBe(true);
  });

  it('scale tolerance: the copy, then Settings tolerance_scale_g, then 3 g', () => {
    expect(scaleToleranceFor(memoryDb({}), null)).toBe(3);
    expect(scaleToleranceFor(memoryDb({ settings: [{ key: 'tolerance_scale_g', value: '5' }] }), null)).toBe(5);
    expect(scaleToleranceFor(memoryDb({ settings: [{ key: 'tolerance_scale_g', value: '5' }] }), 8)).toBe(8);
  });
});

describe('Weigh now', () => {
  it('takes the weight on the plate for this copy and gives back only an id', () => {
    const { db } = setup();
    const scale = memoryScaleStore(placed(100.2), () => T0);
    const out = weighNow(db, scale, 'cdn-b', 'W-1');
    expect(out).toEqual({ ok: true, data: { weighId: 'W-1', scale: 'ok' } });
    expect(JSON.stringify(out)).not.toContain('100');
    expect(scale.captures.get('W-1')).toMatchObject({ code: 'CDN-B', loanId: 'L-1', grams: 100.2, placement: 'p-1' });
  });

  it('waits for the box to settle when the plate is still empty', () => {
    const { db } = setup();
    const scale = memoryScaleStore(empty(), () => T0);
    const realPause = scale.pause;
    let waited = 0;
    scale.pause = (ms) => {
      realPause(ms);
      waited += ms;
      if (waited === 3000) scale.putState(placed(50, 'p-9', scale.now()));
    };
    expect(weighNow(db, scale, 'JNS-A', 'W-2')).toEqual({ ok: true, data: { weighId: 'W-2', scale: 'ok' } });
    expect(waited).toBe(3000);
  });

  it('an empty plate after the wait asks to put the box on', () => {
    const { db } = setup();
    const scale = memoryScaleStore(empty(), () => T0);
    let waited = 0;
    const realPause = scale.pause;
    scale.pause = (ms) => {
      waited += ms;
      realPause(ms);
      // the scale keeps reporting "empty"
      scale.putState(empty(scale.now()));
    };
    expect(weighNow(db, scale, 'CDN-B', 'W-3')).toEqual({ ok: false, code: 'invalid', message: RMSG.emptyScale });
    expect(waited).toBe(WEIGH_WAIT_MS);
  });

  it('the scale being off is not an error: the return will go to a crew check', () => {
    const { db } = setup();
    const scale = memoryScaleStore(null, () => T0);
    expect(weighNow(db, scale, 'CDN-B', 'W-4')).toEqual({ ok: true, data: { weighId: 'W-4', scale: 'offline' } });
    expect(scale.captures.get('W-4')?.grams).toBeNull();
  });

  it('only for a copy that is out', () => {
    const { db } = setup();
    const scale = memoryScaleStore(placed(100), () => T0);
    expect(weighNow(db, scale, 'ZZZ-9', 'W-5')).toMatchObject({ ok: false, code: 'not_found' });
    expect(weighNow(setup({ loans: [] }).db, scale, 'CDN-B', 'W-5')).toMatchObject({ ok: false, code: 'conflict' });
  });
});

describe('returning with the scale', () => {
  const weighThenReturn = (grams: number | null, code = 'CDN-B', rid = 'r-aaaaaaaaaaaaaaaaaaaa', weighId = 'W-a') => {
    const ctx = setup();
    const scale = memoryScaleStore(grams === null ? null : placed(grams), () => T0);
    weighNow(ctx.db, scale, code, weighId);
    return { ...ctx, scale, out: returnCopy(ctx.db, user('100'), rid, { code, weighId, photo: PHOTO }, NOW, scale) };
  };

  it('within 3 g is ok, and the attempt records the scale weight and its source', () => {
    const { out, t } = weighThenReturn(102.9);
    expect(out).toMatchObject({ ok: true, result: { verdict: 'ok' } });
    expect(t.attempts[0]).toMatchObject({ typed_g: 102.9, weighed_by: 'scale:W-a', verdict: 'ok' });
  });

  it('more than 3 g off is a retry, even though a typed return would pass at 10 g', () => {
    expect(weighThenReturn(104).out).toMatchObject({ ok: true, result: { verdict: 'retry', triesLeft: 1 } });
  });

  it('scale off: straight to a crew check, with the photo', () => {
    const { out, t } = weighThenReturn(null);
    expect(out).toMatchObject({ ok: true, result: { verdict: 'crew' } });
    expect(t.attempts[0]).toMatchObject({ typed_g: null, weighed_by: 'scale-off:W-a' });
    expect(t.loans[0]).toMatchObject({ check_result: 'crew' });
  });

  it('a Weigh now works once, only for its own copy, and not after 15 minutes', () => {
    const ctx = setup();
    const scale = memoryScaleStore(placed(100), () => T0);
    weighNow(ctx.db, scale, 'CDN-B', 'W-x');
    const send = (code: string, rid: string, s = scale) => returnCopy(ctx.db, user('100'), rid, { code, weighId: 'W-x', photo: PHOTO }, NOW, s);
    expect(send('JNS-A', 'r-cccccccccccccccccccc')).toEqual({ ok: false, code: 'invalid', message: RMSG.weighAgain });
    expect(returnCopy(ctx.db, user('100'), 'r-dddddddddddddddddddd', { code: 'CDN-B', weighId: 'W-nope', photo: PHOTO }, NOW, scale)).toMatchObject({
      ok: false, message: RMSG.weighAgain,
    });
    const late = memoryScaleStore(placed(100), () => T0 + 16 * 60_000);
    late.putCapture(scale.captures.get('W-x')!);
    expect(send('CDN-B', 'r-eeeeeeeeeeeeeeeeeeee', late)).toMatchObject({ ok: false, message: RMSG.weighAgain });
    // The right copy, in time: accepted.
    expect(send('CDN-B', 'r-ffffffffffffffffffff')).toMatchObject({ ok: true, result: { verdict: 'ok' } });
  });

  it('the second try needs a new Weigh now', () => {
    const ctx = setup();
    const scale = memoryScaleStore(placed(110), () => T0);
    weighNow(ctx.db, scale, 'CDN-B', 'W-1');
    expect(returnCopy(ctx.db, user('100'), 'r-aaaaaaaaaaaaaaaaaaaa', { code: 'CDN-B', weighId: 'W-1', photo: PHOTO }, NOW, scale)).toMatchObject({
      result: { verdict: 'retry' },
    });
    expect(returnCopy(ctx.db, user('100'), 'r-bbbbbbbbbbbbbbbbbbbb', { code: 'CDN-B', weighId: 'W-1', photo: PHOTO }, NOW, scale)).toMatchObject({
      ok: false, message: RMSG.weighAgain,
    });
    scale.putState(placed(100.5, 'p-2'));
    weighNow(ctx.db, scale, 'CDN-B', 'W-2');
    expect(returnCopy(ctx.db, user('100'), 'r-cccccccccccccccccccc', { code: 'CDN-B', weighId: 'W-2', photo: PHOTO }, NOW, scale)).toMatchObject({
      result: { verdict: 'ok' },
    });
  });

  it('typed returns still work alongside (the stable app)', () => {
    const { db, t } = setup();
    const out = returnCopy(db, user('100'), 'r-aaaaaaaaaaaaaaaaaaaa', { code: 'CDN-B', typedG: 108, photo: PHOTO }, NOW, memoryScaleStore(placed(1)));
    expect(out).toMatchObject({ ok: true, result: { verdict: 'ok' } });
    expect(t.attempts[0]).toMatchObject({ typed_g: 108, weighed_by: 'typed' });
  });
});

describe('through the dispatcher', () => {
  const auth = (id: string) => ({ authenticate: () => user(id) });

  it('loan.weigh answers with an id and never a weight', () => {
    const { db } = setup();
    const res = dispatch(
      { action: 'loan.weigh', initData: 'x', requestId: 'r-aaaaaaaaaaaaaaaaaaaa', payload: { code: 'CDN-B' } },
      { db, scale: memoryScaleStore(placed(100.4), () => T0), ...auth('100') },
    );
    expect(res).toEqual({ ok: true, data: { weighId: 'W-aaaaaaaaaaaaaaaaaaaa', scale: 'ok' } });
  });

  it('crew.scale shows crew the weight on the plate; members are refused', () => {
    const { db } = setup();
    const scale = memoryScaleStore(placed(100.4, 'p-1', T0 - 5000), () => T0);
    expect(dispatch({ action: 'crew.scale', initData: 'x', payload: {} }, { db, scale, ...auth('9') })).toEqual({
      ok: true, data: { online: true, state: 'placed', grams: 100.4, seenSecondsAgo: 5, inUse: false, weakSignal: false },
    });
    expect(dispatch({ action: 'crew.scale', initData: 'x', payload: {} }, { db, scale, ...auth('100') })).toMatchObject({ ok: false, code: 'forbidden' });
    expect(dispatch({ action: 'crew.scale', initData: 'x', payload: {} }, { db, scale: null, ...auth('9') })).toEqual({
      ok: true, data: { online: false, state: 'off', grams: null, seenSecondsAgo: null, inUse: false, weakSignal: false },
    });
  });

  it('crew.scale says when the scale needs zeroing, without a weight', () => {
    const { db } = setup({ settings: [{ key: 'scale_returns', value: 'on' }] });
    const scale = memoryScaleStore({ ...placed(60, 'p-1', T0 - 2000), needsTare: true, rssi: -82 }, () => T0);
    expect(dispatch({ action: 'crew.scale', initData: 'x', payload: {} }, { db, scale, ...auth('9') })).toEqual({
      ok: true, data: { online: true, state: 'tare', grams: null, seenSecondsAgo: 2, inUse: true, weakSignal: true },
    });
  });
});

describe('scale log', () => {
  const state = (over: Partial<ScaleState> = {}): ScaleState => ({
    scaleId: 'hogc-scale', state: 'empty', grams: 0, placement: '', seenAt: T0, placedAt: 0, ...over,
  });
  const diag = (over: Partial<ScaleDiag> = {}): ScaleDiag => ({ rssi: -60, upS: 100, drops: 0, why: '', boot: 'power', ...over });

  it('reads the health facts the scale sends, and ignores anything odd', () => {
    expect(parseScaleDiag({ rssi: -67.4, up: 3600, drops: 2, why: 'signal lost', boot: 'brownout' })).toEqual({
      rssi: -67, upS: 3600, drops: 2, why: 'signal lost', boot: 'brownout',
    });
    expect(parseScaleDiag({ rssi: 5, up: -1, drops: 'x', why: '=HYPERLINK("x")', boot: 'a'.repeat(30) })).toEqual({
      rssi: null, upS: null, drops: null, why: '', boot: '',
    });
    expect(parseScaleDiag({})).toEqual({ rssi: null, upS: null, drops: null, why: '', boot: '' });
  });

  it('logs "online" the first time and after being offline, then nothing while it stays on', () => {
    const first = logAfterReport(null, state(), diag(), T0);
    expect(first.entries).toEqual([{ event: 'online', lastSeenAt: T0, details: 'started by: power, up 1 min, signal -60 dBm' }]);
    const again = logAfterReport(first.memo, state(), diag({ upS: 110 }), T0 + 10_000);
    expect(again.entries).toEqual([]);
    const back = logAfterReport({ ...again.memo, status: 'offline' }, state(), diag({ upS: 900, drops: 3, why: 'signal lost', rssi: -80 }), T0 + 900_000);
    expect(back.entries.map((e) => e.event)).toEqual(['online']);
    expect(back.entries[0]!.details).toContain('signal -80 dBm (weak), Wi-Fi dropped 3x (last: signal lost)');
  });

  it('logs a restart that was too quick to look offline', () => {
    const on = logAfterReport(null, state(), diag({ upS: 5000 }), T0).memo;
    const out = logAfterReport(on, state(), diag({ upS: 25, boot: 'no wifi' }), T0 + 40_000);
    expect(out.entries).toEqual([{ event: 'restarted', lastSeenAt: T0 + 40_000, details: 'started by: no wifi, up 25s, signal -60 dBm' }]);
  });

  it('logs needs zeroing and zeroed once each', () => {
    const on = logAfterReport(null, state(), diag(), T0).memo;
    const tare = logAfterReport(on, state({ needsTare: true, grams: -9.1 }), diag(), T0 + 10_000);
    expect(tare.entries).toEqual([{ event: 'needs zeroing', lastSeenAt: T0 + 10_000, details: 'reads -9.1 g' }]);
    expect(logAfterReport(tare.memo, state({ needsTare: true, grams: -9.1 }), diag(), T0 + 20_000).entries).toEqual([]);
    expect(logAfterReport(tare.memo, state(), diag(), T0 + 30_000).entries.map((e) => e.event)).toEqual(['zeroed']);
  });

  it('logs "offline" once, from the every-minute job, when the scale goes quiet', () => {
    const on = logAfterReport(null, state(), diag(), T0).memo;
    expect(logIfOffline(on, state(), T0 + 60_000)).toBeNull();
    const off = logIfOffline(on, state(), T0 + ONLINE_MS + 30_000);
    expect(off?.entry).toEqual({ event: 'offline', lastSeenAt: T0, details: 'nothing heard for 3 min, last signal -60 dBm' });
    expect(logIfOffline(off!.memo, state(), T0 + 3_600_000)).toBeNull();
    expect(logIfOffline(null, null, T0)).toBeNull();
  });
});
