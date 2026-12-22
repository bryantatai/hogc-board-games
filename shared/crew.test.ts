import { describe, expect, it } from 'vitest';
import { borrow } from './borrow.ts';
import {
  CMSG, LOCATION_MAX, setWeight, addGame, setBoxPhoto, approveVideo, borrowFor, cleanLocation, cleanShelf, crewPhoto, resolveCheck, restoreCopy, setCopyStatus,
  setLocation, setShelf,
} from './crew.ts';
import { returnCopy } from './returns.ts';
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
  code: 'SPL-A', game_id: 'SPL', set_letter: 'A', shelf: 'B3', weight_g: 500, tolerance_g: null, status: 'Active', status_reason: '', updated_at: '', location: '',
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
    attempts: [{ attempt_id: 'A1', loan_id: 'L-9', attempt: 1, typed_g: 450, photo_file_id: 'drive-1', verdict: 'retry', at: '', request_id: '', weighed_by: '' }],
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

  it('Pieces missing: the copy goes out of use (not Missing), with a StatusEvents row', () => {
    const { t, db } = setup();
    expect(resolveCheck(db, user('9'), 'L-9', 'missing', NOW).ok).toBe(true);
    expect(t.copies[0]).toMatchObject({ status: 'Inactive', status_reason: 'Pieces missing (return check)' });
    expect(t.statusEvents).toEqual([
      { at: '2026-11-30T21:05:00+08:00', code: 'SPL-A', from: 'Active', to: 'Inactive', reason: 'Pieces missing (return check)', by: '9' },
    ]);
    expect(copyView(db, '1', 'SPL-A')?.status).not.toBe('missing');
    expect(copyView(db, '1', 'SPL-A')?.status).not.toBe('free');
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
    resolveCheck(db, user('9'), 'L-9', 'ok', NOW);
    Object.assign(t.copies[0]!, { status: 'Missing', status_reason: "Can't find it" });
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

describe('copy status and shelf (crew)', () => {
  it('Inactive needs a reason, is logged, and hides the copy from members', () => {
    const { t, db } = setup();
    t.loans.length = 0;
    expect(setCopyStatus(db, user('1'), 'SPL-A', 'Inactive', 'x', NOW)).toMatchObject({ code: 'forbidden' });
    expect(setCopyStatus(db, user('9'), 'SPL-A', 'Inactive', '  ', NOW)).toMatchObject({ code: 'conflict', message: CMSG.needReason });
    expect(setCopyStatus(db, user('9'), 'spl-a', 'Inactive', 'Box damaged', NOW)).toEqual({ ok: true, data: { code: 'SPL-A', status: 'Inactive' } });
    expect(t.statusEvents!.at(-1)).toMatchObject({ from: 'Active', to: 'Inactive', reason: 'Box damaged', by: '9' });
    expect(copyView(db, '1', 'SPL-A')).toBeNull();
    expect(setCopyStatus(db, user('9'), 'SPL-A', 'Active', '', NOW).ok).toBe(true);
    expect(copyView(db, '1', 'SPL-A')?.status).toBe('free');
  });

  it('cannot take a copy out of service while it is out', () => {
    const { t, db } = setup();
    Object.assign(t.loans[0]!, { returned_at: '', check_result: '', flagged_at: '' });
    expect(setCopyStatus(db, user('9'), 'SPL-A', 'Missing', 'lost', NOW)).toMatchObject({ code: 'conflict', message: CMSG.isOut });
  });

  it('shelf codes are cleaned and saved', () => {
    const { t, db } = setup();
    expect(cleanShelf(' b 3 ')).toBe('B3');
    expect(cleanShelf('TOO-LONG')).toBeNull();
    expect(cleanShelf('=1')).toBeNull();
    expect(setShelf(db, user('1'), 'SPL-A', 'B3', NOW)).toMatchObject({ code: 'forbidden' });
    expect(setShelf(db, user('9'), 'SPL-A', 'c 1', NOW)).toEqual({ ok: true, data: { code: 'SPL-A', shelf: 'C1' } });
    expect(t.copies[0]!.shelf).toBe('C1');
    expect(setShelf(db, user('9'), 'SPL-A', '', NOW)).toMatchObject({ code: 'conflict' });
  });

  it('location: crew only, one tidy line of at most 40 characters, can be cleared, and members see it', () => {
    const { t, db } = setup();
    expect(cleanLocation('  Helpdesk,\n  Level 2 ')).toBe('Helpdesk, Level 2');
    expect(cleanLocation('x'.repeat(60))).toHaveLength(LOCATION_MAX);
    expect(setLocation(db, user('1'), 'SPL-A', 'Helpdesk', NOW)).toMatchObject({ code: 'forbidden' });
    expect(setLocation(db, user('9'), 'ZZZ-Z', 'Helpdesk', NOW)).toMatchObject({ code: 'not_found' });
    expect(setLocation(db, user('9'), 'spl-a', ' Helpdesk,  Level 2 ', NOW)).toEqual({ ok: true, data: { code: 'SPL-A', location: 'Helpdesk, Level 2' } });
    expect(t.copies[0]).toMatchObject({ location: 'Helpdesk, Level 2', shelf: 'B3', updated_at: '2026-11-30T21:05:00+08:00' });
    expect(copyView(db, '1', 'SPL-A')).toMatchObject({ location: 'Helpdesk, Level 2', shelf: 'B3' });
    expect(setLocation(db, user('9'), 'SPL-A', '   ', NOW)).toEqual({ ok: true, data: { code: 'SPL-A', location: '' } });
    expect(t.copies[0]!.location).toBe('');
  });
});

describe('borrowFor (lend to someone without Telegram)', () => {
  it('crew lend a free copy; the loan is by_crew; anyone can return it; no messages can go out', () => {
    const { t, db } = setup();
    t.loans.length = 0;
    const rid = 'r-lendlendlendlendlend';
    expect(borrowFor(db, user('1'), rid, { code: 'SPL-A', name: 'Ah Ma', cg: 'BE5' }, NOW)).toMatchObject({ code: 'forbidden' });
    const out = borrowFor(db, user('9'), rid, { code: 'SPL-A', name: ' Ah  Ma ', cg: 'be5' }, NOW);
    expect(out).toEqual({ ok: true, data: { loanId: 'L-lendlendlendlendlend', code: 'SPL-A', name: 'Ah Ma' } });
    expect(t.loans[0]).toMatchObject({ by_crew: true, tg_id: 'x-lendlendlend' });
    expect(t.members.at(-1)).toMatchObject({ tg_id: 'x-lendlendlend', first_name: 'Ah Ma', cg: 'BE5', write_access: 'none' });
    expect(borrowFor(db, user('9'), rid, { code: 'SPL-A', name: 'Ah Ma', cg: 'BE5' }, NOW)).toEqual(out);
    expect(copyView(db, '1', 'SPL-A')).toMatchObject({ status: 'out', outWithInitials: 'A.M.' });
    expect(borrowFor(db, user('9'), 'r-otherotherotherother', { code: 'SPL-A', name: 'B', cg: 'BE5' }, NOW)).toMatchObject({ code: 'conflict' });
    expect(returnCopy(db, user('1'), 'r-retretretretretretre', { code: 'SPL-A', typedG: 500, photo: '/9j/' + 'A'.repeat(200) }, NOW)).toMatchObject({
      ok: true,
      result: { verdict: 'ok', forSomeoneElse: true },
    });
  });

  it('needs a name and a CG', () => {
    const { t, db } = setup();
    t.loans.length = 0;
    expect(borrowFor(db, user('9'), 'r-aaaaaaaaaaaaaaaaaaab', { code: 'SPL-A', name: ' ', cg: 'BE5' }, NOW)).toMatchObject({ message: CMSG.badName });
    expect(borrowFor(db, user('9'), 'r-aaaaaaaaaaaaaaaaaaab', { code: 'SPL-A', name: 'X', cg: '=1' }, NOW)).toMatchObject({ message: CMSG.badCg });
  });
});

describe('add a game and box photos (crew)', () => {
  const g = { title: 'Catan', players: '3-4', minutes: '60', mood: 'brainy', pitch: 'Trade and build.', copies: [{ shelf: 'c1', weightG: 1200 }, { shelf: '', weightG: 1190 }] };

  it('makes the game id and copy codes, crew only, and members can find it', () => {
    const { t, db } = setup();
    expect(addGame(db, user('1'), g, NOW)).toMatchObject({ code: 'forbidden' });
    const out = addGame(db, user('9'), g, NOW);
    expect(out).toEqual({ ok: true, data: { gameId: expect.stringMatching(/^[A-Z0-9]{3}$/), codes: [expect.stringMatching(/-A$/), expect.stringMatching(/-B$/)] } });
    const id = out.ok ? out.data.gameId : '';
    expect(t.games.at(-1)).toMatchObject({ game_id: id, title: 'Catan', mood: 'brainy', active: true });
    expect(t.copies.filter((c) => c.game_id === id).map((c) => [c.shelf, c.weight_g, c.location])).toEqual([['C1', 1200, ''], ['?', 1190, '']]);
    const withPlace = addGame(db, user('9'), { ...g, title: 'Carcassonne', copies: [{ shelf: 'c2', weightG: 900, location: ' Helpdesk,  Level 2 ' }] }, NOW);
    const placeId = withPlace.ok ? withPlace.data.gameId : '';
    expect(t.copies.find((c) => c.game_id === placeId)).toMatchObject({ shelf: 'C2', location: 'Helpdesk, Level 2' });
    expect(copyView(db, '1', `${id}-A`)).toMatchObject({ title: 'Catan', status: 'free' });
  });

  it('a repeat after a lost reply returns the same codes; a real duplicate title is refused; bad input too', () => {
    const { db } = setup();
    const first = addGame(db, user('9'), g, NOW);
    expect(addGame(db, user('9'), g, NOW)).toEqual(first);
    expect(addGame(db, user('9'), { ...g, copies: [g.copies[0]!] }, NOW)).toMatchObject({ code: 'conflict', message: CMSG.duplicate });
    expect(addGame(db, user('9'), { ...g, title: ' ' }, NOW)).toMatchObject({ message: CMSG.badTitle });
    expect(addGame(db, user('9'), { ...g, title: 'X2', copies: [] }, NOW)).toMatchObject({ message: CMSG.badCopies });
    expect(addGame(db, user('9'), { ...g, title: 'X3', copies: [{ shelf: '', weightG: -1 }] }, NOW)).toMatchObject({ message: CMSG.badCopies });
  });

  it('box photo: crew only, a JPEG, saved and set on the game', () => {
    const { t, db } = setup();
    expect(setBoxPhoto(db, user('1'), 'SPL', '/9j/' + 'A'.repeat(200))).toMatchObject({ code: 'forbidden' });
    expect(setBoxPhoto(db, user('9'), 'SPL', 'nope')).toMatchObject({ code: 'conflict' });
    expect(setBoxPhoto(db, user('9'), 'spl', '/9j/' + 'A'.repeat(200))).toEqual({ ok: true, data: { gameId: 'SPL' } });
    expect(t.games[0]!.box_photo_file_id).toMatch(/^memory-photo-/);
  });
});

describe('setWeight (crew)', () => {
  it('crew record a box weight; members cannot; nonsense refused', () => {
    const { t, db } = setup();
    expect(setWeight(db, user('1'), 'SPL-A', 400, NOW)).toMatchObject({ code: 'forbidden' });
    expect(setWeight(db, user('9'), 'spl-a', 431.6, NOW)).toEqual({ ok: true, data: { code: 'SPL-A', weightG: 432 } });
    expect(t.copies[0]!.weight_g).toBe(432);
    expect(setWeight(db, user('9'), 'SPL-A', 0, NOW)).toMatchObject({ code: 'conflict' });
  });
});
