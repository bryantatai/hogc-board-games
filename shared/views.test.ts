import { describe, expect, it } from 'vitest';
import type { CopyRow, GameRow, LoanRow } from './rows.ts';
import { copyView, initials, memoryDb, roleOf, sessionView } from './views.ts';

const game = (id: string, title: string, over: Partial<GameRow> = {}): GameRow => ({
  game_id: id, title, players: '2-8', minutes: '15', mood: 'party', pitch: '', loans_rank: 1, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true, ...over,
});
const copy = (code: string, over: Partial<CopyRow> = {}): CopyRow => ({
  code, game_id: code.split('-')[0]!, set_letter: code.split('-')[1]!, shelf: 'A2', weight_g: 512, tolerance_g: 10,
  status: 'Active', status_reason: '', updated_at: '', location: '', ...over,
});
const loan = (code: string, tgId: string, over: Partial<LoanRow> = {}): LoanRow => ({
  loan_id: 'L1', code, tg_id: tgId, borrowed_at: '', due_on: '', returned_at: '', returned_by: '', check_result: '',
  flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '', ...over,
});

const db = memoryDb({
  games: [game('CDN', 'Codenames'), game('JNS', 'Jungle Speed'), game('OLD', 'Old Game', { active: false })],
  copies: [
    copy('CDN-B'),
    copy('JNS-A'), copy('JNS-B'), copy('JNS-C'),
    copy('JNS-D', { status: 'Missing' }),
    copy('JNS-E', { status: 'Inactive' }),
    copy('OLD-A'),
  ],
  loans: [loan('JNS-A', '200'), loan('JNS-B', '100'), loan('JNS-C', '200', { returned_at: '2026-11-29T10:00:00+08:00' })],
  members: [
    { tg_id: '100', first_name: 'Me', username: '', cg: '', consent_version: '1', consent_at: '', write_access: '', created_at: '' },
    { tg_id: '200', first_name: 'Jun Hao', username: '', cg: '', consent_version: '1', consent_at: '', write_access: '', created_at: '' },
  ],
  crew: [
    { tg_id: '900', name: 'Crew', role: 'crew', active: true },
    { tg_id: '901', name: 'IC', role: 'ic', active: true },
    { tg_id: '902', name: 'Gone', role: 'crew', active: false },
  ],
});

describe('roles and sessions', () => {
  it('reads the role from active Crew rows only', () => {
    expect(roleOf(db.crew(), '900')).toBe('crew');
    expect(roleOf(db.crew(), '901')).toBe('ic');
    expect(roleOf(db.crew(), '902')).toBe('member');
    expect(roleOf(db.crew(), '100')).toBe('member');
  });

  it('says whether a Members row exists', () => {
    expect(sessionView(db, '100')).toEqual({ member: true, role: 'member', writeAccess: 'unknown', scaleReturns: false, weighBorrow: false, maxGames: 30 });
    expect(sessionView(db, '555')).toEqual({ member: false, role: 'member', writeAccess: 'unknown', scaleReturns: false, weighBorrow: false, maxGames: 30 });
    expect(sessionView(db, '901')).toEqual({ member: false, role: 'ic', writeAccess: 'unknown', scaleReturns: false, weighBorrow: false, maxGames: 30 });
  });

  it('shortens names to initials', () => {
    expect(initials('Jun Hao')).toBe('J.H.');
    expect(initials('bryan')).toBe('B.');
    expect(initials('Ah Boy Tan Lim')).toBe('A.B.');
    expect(initials('  ')).toBe('?');
  });
});

describe('copyView', () => {
  it('shows a free copy with counts across Active copies of the game', () => {
    expect(copyView(db, '100', 'cdn-b')).toEqual({
      code: 'CDN-B', title: 'Codenames', gameId: 'CDN', status: 'free', availableCount: 1, totalCount: 1, shelf: 'A2', location: '',
      mine: false, players: '2-8', minutes: '15', mood: 'party',
    });
  });

  it('shows who has it, by initials only', () => {
    const v = copyView(db, '100', 'JNS-A')!;
    expect(v).toMatchObject({ status: 'out', outWithInitials: 'J.H.', mine: false, availableCount: 1, totalCount: 3 });
  });

  it('marks my own loan as mine, without initials', () => {
    const v = copyView(db, '100', 'JNS-B')!;
    expect(v).toMatchObject({ status: 'out', mine: true });
    expect(v.outWithInitials).toBeUndefined();
  });

  it('treats a returned loan as closed', () => {
    expect(copyView(db, '100', 'JNS-C')!.status).toBe('free');
  });

  it('shows Missing copies, hides Inactive copies and inactive games from members but not from crew', () => {
    expect(copyView(db, '100', 'JNS-D')!.status).toBe('missing');
    expect(copyView(db, '100', 'JNS-E')).toBeNull();
    expect(copyView(db, '900', 'JNS-E')!.status).toBe('inactive');
    expect(copyView(db, '100', 'OLD-A')).toBeNull();
  });

  it('answers null for unknown or malformed codes', () => {
    expect(copyView(db, '100', 'ZZZ-Z')).toBeNull();
    expect(copyView(db, '100', '<script>')).toBeNull();
  });

  it('never includes weights or tolerances', () => {
    for (const code of ['CDN-B', 'JNS-A', 'JNS-B', 'JNS-D']) {
      expect(JSON.stringify(copyView(db, '100', code))).not.toMatch(/weight|tolerance/i);
    }
  });
});
