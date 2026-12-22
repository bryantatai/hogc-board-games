import { describe, expect, it } from 'vitest';
import { dispatch } from './actions.ts';
import { dashboardView, daysBetween } from './dashboard.ts';
import type { TelegramUser } from './initdata.ts';
import type { CopyRow, GameRow, LoanRow, MemberRow } from './rows.ts';
import { memoryDb } from './views.ts';

const NOW = new Date('2026-11-30T13:05:00Z'); // 30 Nov, 21:05 SGT

const game = (id: string, title: string): GameRow => ({
  game_id: id, title, players: '', minutes: '', mood: '', pitch: '', loans_rank: 1, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true,
});
const copy = (code: string, over: Partial<CopyRow> = {}): CopyRow => ({
  code, game_id: code.split('-')[0]!, set_letter: '', shelf: 'A2', weight_g: 500, tolerance_g: null, status: 'Active',
  status_reason: '', updated_at: '', location: '', ...over,
});
const member = (tgId: string, name: string, cg: string): MemberRow => ({
  tg_id: tgId, first_name: name, username: '', cg, consent_version: '1', consent_at: '', write_access: '', created_at: '2026-11-29T10:00:00+08:00',
});
const loan = (id: string, code: string, tgId: string, over: Partial<LoanRow> = {}): LoanRow => ({
  loan_id: id, code, tg_id: tgId, borrowed_at: '2026-11-30T19:00:00+08:00', due_on: '2026-11-30', returned_at: '', returned_by: '',
  check_result: '', flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '', ...over,
});
const user = (id: string): TelegramUser => ({ id, firstName: '', lastName: '', username: '', languageCode: '', allowsWriteToPm: false });

const db = memoryDb({
  games: [game('CDN', 'Codenames'), game('JNS', 'Jungle Speed'), game('SPL', 'Splendor')],
  copies: [copy('CDN-B'), copy('JNS-A'), copy('JNS-B', { status: 'Missing' }), copy('SPL-A'), copy('SPL-B', { status: 'Inactive' })],
  members: [member('1', 'Jia Hui', 'BE5'), member('2', 'Jun Hao', 'YA 12')],
  loans: [
    loan('L-1', 'CDN-B', '1'),
    loan('L-2', 'JNS-A', '2', { borrowed_at: '2026-11-27T18:00:00+08:00', due_on: '2026-11-27' }),
    loan('L-3', 'SPL-A', '1', { borrowed_at: '2026-11-29T15:00:00+08:00', returned_at: '2026-11-30T20:00:00+08:00', returned_by: '2', check_result: 'crew', flagged_at: '2026-11-30T20:00:00+08:00' }),
  ],
  attempts: [
    { attempt_id: 'A1', loan_id: 'L-3', attempt: 2, typed_g: 451, photo_file_id: 'f', verdict: 'crew', at: '', request_id: '', weighed_by: '' },
    { attempt_id: 'A0', loan_id: 'L-3', attempt: 1, typed_g: 450, photo_file_id: 'f', verdict: 'retry', at: '', request_id: '', weighed_by: '' },
  ],
  crew: [{ tg_id: '9', name: 'Crew', role: 'crew', active: true }],
  settings: [{ key: 'tolerance_default_g', value: '10' }],
});

describe('dashboardView', () => {
  const d = dashboardView(db, NOW);

  it('counts today in Singapore', () => {
    expect(d.today).toBe('2026-11-30');
    expect(d.counts).toEqual({
      out: 2, dueToday: 1, overdue: 1, checks: 1, borrowedToday: 1, returnedToday: 1, members: 2, copies: 3, free: 0, missing: 1,
    });
  });

  it('lists what is out, most overdue first, with first name and CG', () => {
    expect(d.out.map((l) => [l.code, l.name, l.cg, l.overdueDays])).toEqual([
      ['JNS-A', 'Jun Hao', 'YA 12', 3],
      ['CDN-B', 'Jia Hui', 'BE5', 0],
    ]);
  });

  it('crew checks carry the expected weight, tolerance and every try in order', () => {
    expect(d.checks).toEqual([
      expect.objectContaining({
        code: 'SPL-A', name: 'Jia Hui', returnedBy: 'Jun Hao', expectedG: 500, toleranceG: 10,
        tries: [expect.objectContaining({ attempt: 1, typedG: 450 }), expect.objectContaining({ attempt: 2, typedG: 451 })],
      }),
    ]);
  });

  it('games: free / out / checking / missing per game, Inactive copies left out', () => {
    expect(d.games.map((g) => [g.title, g.total, g.free, g.out, g.checking, g.missing])).toEqual([
      ['Codenames', 1, 0, 1, 0, 0],
      ['Jungle Speed', 2, 0, 1, 0, 1],
      ['Splendor', 1, 0, 0, 1, 0],
    ]);
  });

  it('recent activity is newest first', () => {
    expect(d.recent.map((e) => `${e.kind} ${e.code}`).slice(0, 3)).toEqual(['flagged SPL-A', 'borrowed CDN-B', 'borrowed SPL-A']);
  });

  it('daysBetween', () => {
    expect(daysBetween('2026-11-27', '2026-11-30')).toBe(3);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
  });
});

describe('crew.dashboard action', () => {
  const deps = (id: string) => ({ db, now: () => NOW, authenticate: () => user(id) });
  it('is refused to members', () => {
    expect(dispatch({ action: 'crew.dashboard', initData: 'x', payload: {} }, deps('1'))).toEqual({ ok: false, code: 'forbidden', message: 'Crew only.' });
  });
  it('answers crew', () => {
    expect(dispatch({ action: 'crew.dashboard', initData: 'x', payload: {} }, deps('9'))).toMatchObject({ ok: true, data: { counts: { out: 2 } } });
  });
});
