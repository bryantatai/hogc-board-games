import { describe, expect, it } from 'vitest';
import { dispatch } from './actions.ts';
import { HISTORY_PAGE, historyView, parseHistoryQuery, type HistoryQuery } from './history.ts';
import type { CopyRow, GameRow, LoanRow, MemberRow } from './rows.ts';
import { memoryDb } from './views.ts';

const NOW = new Date('2026-11-30T13:05:00Z'); // 30 Nov, 21:05 SGT

const game = (id: string, title: string, active = true): GameRow => ({
  game_id: id, title, players: '', minutes: '', mood: '', pitch: '', loans_rank: 1, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active,
});
const copy = (code: string): CopyRow => ({
  code, game_id: code.split('-')[0]!, set_letter: '', shelf: '', weight_g: 543, tolerance_g: null, status: 'Active', status_reason: '', updated_at: '', location: '',
});
const member = (tgId: string, name: string, cg: string): MemberRow => ({
  tg_id: tgId, first_name: name, username: '', cg, consent_version: '1', consent_at: '', write_access: '', created_at: '',
});
const loan = (id: string, code: string, tgId: string, day: string, over: Partial<LoanRow> = {}): LoanRow => ({
  loan_id: id, code, tg_id: tgId, borrowed_at: `${day}T19:00:00+08:00`, due_on: day, returned_at: `${day}T22:00:00+08:00`, returned_by: tgId,
  check_result: 'ok', flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '', ...over,
});
const open = { returned_at: '', returned_by: '', check_result: '' };
const at = '2026-11-28T22:00:00+08:00';

const db = memoryDb({
  games: [game('CDN', 'Codenames'), game('SPL', 'Splendor'), game('OLD', 'Old Game', false), game('NEW', 'Never Borrowed')],
  copies: ['CDN-A', 'CDN-B', 'SPL-A', 'OLD-A', 'NEW-A'].map(copy),
  members: [member('1', 'Jia Hui', 'BE5'), member('2', 'Jun Hao', 'YA 12')],
  loans: [
    loan('L-1', 'OLD-A', '1', '2026-10-01'),
    loan('L-2', 'CDN-A', '2', '2026-11-27', open),
    loan('L-3', 'SPL-A', '1', '2026-11-28', { check_result: 'crew', flagged_at: at, returned_by: '2' }),
    loan('L-4', 'CDN-B', '1', '2026-11-29', { check_result: 'missing', flagged_at: at, resolved_at: at }),
    loan('L-5', 'CDN-B', '1', '2026-11-30', open),
  ],
  attempts: [],
  crew: [{ tg_id: '9', name: 'Crew', role: 'crew', active: true }],
  settings: [],
});
const ids = (q: Partial<HistoryQuery>) => historyView(db, { page: 1, ...q }, NOW).rows.map((r) => r.loanId);

describe('historyView', () => {
  it('lists every loan, newest first, with how it ended', () => {
    const h = historyView(db, { page: 1 }, NOW);
    expect(h.rows.map((r) => [r.loanId, r.state])).toEqual([['L-5', 'out'], ['L-4', 'missing'], ['L-3', 'checking'], ['L-2', 'overdue'], ['L-1', 'returned']]);
    expect(h).toMatchObject({ total: 5, page: 1, pages: 1, today: '2026-11-30' });
    expect(h.rows[2]).toMatchObject({ title: 'Splendor', name: 'Jia Hui', cg: 'BE5', returnedBy: 'Jun Hao' });
    expect(h.rows[4]!.returnedBy).toBe('');
  });

  it('filters by day borrowed (both ends included), person or CG, and game; filters combine', () => {
    expect(ids({ from: '2026-11-28', to: '2026-11-29' })).toEqual(['L-4', 'L-3']);
    expect(ids({ who: ' jun ' })).toEqual(['L-2']);
    expect(ids({ who: 'be5' })).toEqual(['L-5', 'L-4', 'L-3', 'L-1']);
    expect(ids({ gameId: 'CDN' })).toEqual(['L-5', 'L-4', 'L-2']);
    expect(ids({ gameId: 'CDN', who: 'jia', to: '2026-11-29' })).toEqual(['L-4']);
    expect(historyView(db, { page: 1, who: 'nobody' }, NOW)).toMatchObject({ rows: [], total: 0, page: 1, pages: 1 });
  });

  it('offers every game that was borrowed, hidden ones too, whatever the filter', () => {
    expect(historyView(db, { page: 1, who: 'nobody' }, NOW).games.map((g) => g.gameId)).toEqual(['CDN', 'OLD', 'SPL']);
  });

  it('pages: no loan is repeated or skipped, even when many were borrowed at the same moment', () => {
    const n = HISTORY_PAGE * 2 + 3;
    const many = memoryDb({
      games: [game('CDN', 'Codenames')], copies: [copy('CDN-A')], members: [], attempts: [], crew: [], settings: [],
      loans: Array.from({ length: n }, (_, i) => loan(`L-${String(i).padStart(3, '0')}`, 'CDN-A', '1', '2026-11-01')),
    });
    const all = [1, 2, 3].flatMap((page) => historyView(many, { page }, NOW).rows.map((r) => r.loanId));
    expect(new Set(all).size).toBe(n);
    expect(historyView(many, { page: 3 }, NOW)).toMatchObject({ pages: 3, total: n, rows: { length: 3 } });
    expect(historyView(many, { page: 99 }, NOW).page).toBe(3);
  });
});

describe('parseHistoryQuery', () => {
  it('leaves blank filters out and refuses nonsense', () => {
    expect(parseHistoryQuery({})).toEqual({ page: 1 });
    expect(parseHistoryQuery({ page: 2, from: '', who: 'Jun', gameId: 'CDN' })).toEqual({ page: 2, who: 'Jun', gameId: 'CDN' });
    for (const bad of [{ page: 0 }, { page: 1.5 }, { page: '1' }, { from: '1 Nov' }, { who: 5 }, { who: 'x'.repeat(61) }]) expect(parseHistoryQuery(bad)).toBeNull();
  });
});

describe('crew.history action', () => {
  const ask = (id: string, payload: unknown) =>
    dispatch({ action: 'crew.history', initData: 'x', payload }, { db, now: () => NOW, authenticate: () => ({ id, firstName: '', lastName: '', username: '', languageCode: '', allowsWriteToPm: false }) });
  it('is refused to members', () => expect(ask('1', {})).toEqual({ ok: false, code: 'forbidden', message: 'Crew only.' }));
  it('answers crew, without any weight', () => {
    const r = ask('9', { gameId: 'SPL' });
    expect(r).toMatchObject({ ok: true, data: { total: 1 } });
    expect(JSON.stringify(r)).not.toMatch(/weight|543/i);
  });
  it('refuses a bad payload', () => expect(ask('9', { page: -1 })).toMatchObject({ ok: false, code: 'invalid' }));
});
