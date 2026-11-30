import { describe, expect, it } from 'vitest';
import { borrow } from './borrow.ts';
import { CMSG, approveVideo, crewPhoto, resolveCheck, restoreCopy } from './crew.ts';
import type { TelegramUser } from './initdata.ts';
import type { CopyRow, GameRow, LoanRow, StatusEventRow } from './rows.ts';
import { copyView, isVideoUrl, memoryDb, videosOf, type Tables } from './views.ts';

const NOW = new Date('2026-11-30T13:05:00Z');
const user = (id: string): TelegramUser => ({ id, firstName: 'X', lastName: '', username: '', languageCode: '', allowsWriteToPm: false });
const game: GameRow = {
  game_id: 'SPL', title: 'Splendor', players: '', minutes: '', mood: '', pitch: '', loans_rank: 1, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true,
};
const copy: CopyRow = {
  code: 'SPL-A', game_id: 'SPL', set_letter: 'A', shelf: 'B3', weight_g: 500, tolerance_g: null, status: 'Active', status_reason: '', updated_at: '',
};
const flagged: LoanRow = {
  loan_id: 'L-9', code: 'SPL-A', tg_id: '1', borrowed_at: '', due_on: '2026-11-30', returned_at: '2026-11-30T20:00:00+08:00',
  returned_by: '1', check_result: 'crew', flagged_at: '2026-11-30T20:00:00+08:00', resolved_by: '', resolved_at: '', by_crew: false, request_id: '',
};

function setup() {
  const t: Tables = {
    games: [game],
    copies: [{ ...copy }],
    loans: [{ ...flagged }],
    members: [{ tg_id: '1', first_name: 'A', username: '', cg: 'BE5', consent_version: '1', consent_at: '', write_access: '', created_at: '' }],
    crew: [{ tg_id: '9', name: 'Crew', role: 'crew', active: true }],
    settings: [],
    attempts: [{ attempt_id: 'A1', loan_id: 'L-9', attempt: 1, typed_g: 450, photo_file_id: 'drive-1', verdict: 'retry', at: '', request_id: '' }],
    statusEvents: [] as StatusEventRow[],
  };
  return { t, db: memoryDb(t) };
}

describe('resolveCheck', () => {
  it('members cannot resolve', () => {
    const { t, db } = setup();
    expect(resolveCheck(db, user('1'), 'L-9', 'ok', NOW)).toEqual({ ok: false, code: 'forbidden', message: CMSG.crewOnly });
    expect(t.loans[0]!.resolved_at).toBe('');
  });

  it('All good: the copy is free and borrowable again', () => {
    const { t, db } = setup();
    expect(copyView(db, '1', 'SPL-A')?.status).toBe('checking');
    expect(resolveCheck(db, user('9'), 'L-9', 'ok', NOW)).toEqual({ ok: true, data: { loanId: 'L-9', outcome: 'ok' } });
    expect(t.loans[0]).toMatchObject({ check_result: 'ok', resolved_by: '9', resolved_at: '2026-11-30T21:05:00+08:00' });
    expect(copyView(db, '1', 'SPL-A')?.status).toBe('free');
    expect(borrow(db, user('1'), 'r-aaaaaaaaaaaaaaaaaaaa', { code: 'SPL-A' }, NOW).ok).toBe(true);
  });

  it('Pieces missing: the copy becomes Missing, with a StatusEvents row', () => {
    const { t, db } = setup();
    expect(resolveCheck(db, user('9'), 'L-9', 'missing', NOW).ok).toBe(true);
    expect(t.copies[0]).toMatchObject({ status: 'Missing', status_reason: 'Pieces missing (return check)' });
    expect(t.statusEvents).toEqual([
      { at: '2026-11-30T21:05:00+08:00', code: 'SPL-A', from: 'Active', to: 'Missing', reason: 'Pieces missing (return check)', by: '9' },
    ]);
    expect(copyView(db, '1', 'SPL-A')?.status).toBe('missing');
  });

  it('a repeated tap answers the same; a different answer afterwards is refused', () => {
    const { t, db } = setup();
    resolveCheck(db, user('9'), 'L-9', 'ok', NOW);
    expect(resolveCheck(db, user('9'), 'L-9', 'ok', NOW).ok).toBe(true);
    expect(resolveCheck(db, user('9'), 'L-9', 'missing', NOW)).toMatchObject({ ok: false, code: 'conflict' });
    expect(t.copies[0]!.status).toBe('Active');
  });

  it('unknown loan: not found', () => {
    const { db } = setup();
    expect(resolveCheck(db, user('9'), 'L-nope', 'ok', NOW)).toMatchObject({ ok: false, code: 'not_found' });
  });
});

describe('crewPhoto', () => {
  it('crew only, and only photos that belong to a return attempt', () => {
    const { db } = setup();
    expect(crewPhoto(db, user('1'), 'drive-1')).toMatchObject({ ok: false, code: 'forbidden' });
    expect(crewPhoto(db, user('9'), 'some-other-drive-file')).toMatchObject({ ok: false, code: 'not_found' });
    expect(crewPhoto(db, user('9'), '')).toMatchObject({ ok: false, code: 'not_found' });
    expect(crewPhoto(db, user('9'), 'drive-1')).toMatchObject({ ok: true, data: { base64: expect.stringMatching(/^\/9j\//) } });
  });
});

describe('restoreCopy (Found it)', () => {
  it('Missing → Active with a StatusEvents row; crew only', () => {
    const { t, db } = setup();
    resolveCheck(db, user('9'), 'L-9', 'missing', NOW);
    expect(restoreCopy(db, user('1'), 'SPL-A', NOW)).toMatchObject({ ok: false, code: 'forbidden' });
    expect(restoreCopy(db, user('9'), 'spl-a', NOW)).toEqual({ ok: true, data: { code: 'SPL-A' } });
    expect(t.copies[0]).toMatchObject({ status: 'Active', status_reason: 'Found (crew)' });
    expect(t.statusEvents!.at(-1)).toMatchObject({ from: 'Missing', to: 'Active', by: '9' });
    expect(copyView(db, '1', 'SPL-A')?.status).toBe('free');
    expect(restoreCopy(db, user('9'), 'SPL-A', NOW).ok).toBe(true);
    expect(restoreCopy(db, user('9'), 'ZZZ-9', NOW)).toMatchObject({ code: 'not_found' });
  });
});

describe('videos', () => {
  it('only real YouTube links count', () => {
    expect(isVideoUrl('https://www.youtube.com/watch?v=zQVHkl8oQEU')).toBe(true);
    expect(isVideoUrl('https://youtu.be/zQVHkl8oQEU')).toBe(true);
    expect(isVideoUrl('https://evil.example/watch?v=zQVHkl8oQEU')).toBe(false);
    expect(isVideoUrl('javascript:alert(1)')).toBe(false);
    expect(isVideoUrl('http://www.youtube.com/watch?v=zQVHkl8oQEU')).toBe(false);
  });

  it('crew tick Watched and OK; members see only ticked videos', () => {
    const { t, db } = setup();
    t.games[0] = { ...t.games[0]!, hook_url: 'https://www.youtube.com/watch?v=_YFeGfFF-sY', hook_title: 'Trailer', howto_url: 'https://evil.example/x' };
    expect(videosOf(t.games[0]!)).toEqual({});
    expect(approveVideo(db, user('1'), 'SPL', 'hook', true)).toMatchObject({ code: 'forbidden' });
    expect(approveVideo(db, user('9'), 'SPL', 'hook', true)).toEqual({ ok: true, data: { gameId: 'SPL', which: 'hook', ok: true } });
    expect(approveVideo(db, user('9'), 'SPL', 'howto', true)).toMatchObject({ ok: false, code: 'conflict' });
    expect(copyView(db, '1', 'SPL-A')?.hook).toEqual({ url: 'https://www.youtube.com/watch?v=_YFeGfFF-sY', title: 'Trailer' });
    expect(copyView(db, '1', 'SPL-A')?.howto).toBeUndefined();
    expect(approveVideo(db, user('9'), 'SPL', 'hook', false).ok).toBe(true);
    expect(copyView(db, '1', 'SPL-A')?.hook).toBeUndefined();
  });
});
