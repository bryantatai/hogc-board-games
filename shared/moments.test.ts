import { describe, expect, it } from 'vitest';
import type { TelegramUser } from './initdata.ts';
import { MOMSG, cleanCaption, momentPhoto, momentsFor, pendingMoments, postMoment, reviewMoment } from './moments.ts';
import type { CopyRow, GameRow, LoanRow, MemberRow } from './rows.ts';
import { memoryDb, type Tables } from './views.ts';

const NOW = new Date('2026-12-01T12:00:00Z');
const PHOTO = '/9j/' + 'A'.repeat(300);
const user = (id: string): TelegramUser => ({ id, firstName: '', lastName: '', username: '', languageCode: '', allowsWriteToPm: false });
const game: GameRow = {
  game_id: 'TTB', title: 'Throw Throw Burrito', players: '', minutes: '', mood: '', pitch: '', loans_rank: 1, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true,
};
const copy: CopyRow = { code: 'TTB-A', game_id: 'TTB', set_letter: 'A', shelf: '', weight_g: 1, tolerance_g: null, status: 'Active', status_reason: '', updated_at: '', location: '' };
const member = (id: string, name: string): MemberRow => ({ tg_id: id, first_name: name, username: '', cg: 'BE5', consent_version: '1', consent_at: '', write_access: '', created_at: '' });
const loan = (tg: string, over: Partial<LoanRow> = {}): LoanRow => ({
  loan_id: 'L-' + tg, code: 'TTB-A', tg_id: tg, borrowed_at: '', due_on: '', returned_at: '', returned_by: '', check_result: '',
  flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '', ...over,
});
function setup(loans: LoanRow[] = [loan('1')]) {
  const t: Tables = {
    games: [game], copies: [copy], loans, members: [member('1', 'Jia Hui'), member('2', 'Jun Hao')],
    crew: [{ tg_id: '9', name: 'Crew', role: 'crew', active: true }], settings: [], attempts: [], moments: [],
  };
  return { t, db: memoryDb(t) };
}
const post = (db: ReturnType<typeof memoryDb>, id: string, over: Partial<{ caption: string; photo: string; consent: boolean }> = {}, rid = 'r-aaaaaaaaaaaaaaaaaaaa') =>
  postMoment(db, user(id), rid, { code: 'ttb-a', caption: 'The chaos of Throw Throw Burrito!', photo: PHOTO, consent: true, ...over }, NOW);

describe('moments', () => {
  it('a borrower posts; it waits for crew; then shows with initials only', () => {
    const { t, db } = setup();
    expect(post(db, '1')).toEqual({ ok: true, data: { id: 'M-aaaaaaaaaaaaaaaaaaaa', status: 'pending' } });
    expect(t.moments![0]).toMatchObject({ game_id: 'TTB', code: 'TTB-A', tg_id: '1', status: 'pending', photo_file_id: 'memory-photo-1' });
    expect(momentsFor(db, 'TTB')).toEqual([]);
    expect(pendingMoments(db)).toEqual([expect.objectContaining({ title: 'Throw Throw Burrito', name: 'Jia Hui', by: 'J.H.' })]);
    expect(reviewMoment(db, user('1'), 'M-aaaaaaaaaaaaaaaaaaaa', 'approve', NOW)).toMatchObject({ code: 'forbidden' });
    expect(reviewMoment(db, user('9'), 'M-aaaaaaaaaaaaaaaaaaaa', 'approve', NOW).ok).toBe(true);
    expect(momentsFor(db, 'TTB')).toEqual([{ id: 'M-aaaaaaaaaaaaaaaaaaaa', caption: 'The chaos of Throw Throw Burrito!', by: 'J.H.', at: expect.any(String) }]);
    expect(JSON.stringify(momentsFor(db, 'TTB'))).not.toContain('Jia Hui');
  });

  it('only for a game you have out or returned in the last 2 days; consent, caption and photo required', () => {
    expect(post(setup([]).db, '1')).toMatchObject({ code: 'forbidden', message: MOMSG.notYours });
    expect(post(setup([loan('1', { returned_at: '2026-11-30T20:00:00+08:00' })]).db, '1').ok).toBe(true);
    expect(post(setup([loan('1', { returned_at: '2026-11-20T20:00:00+08:00' })]).db, '1')).toMatchObject({ code: 'forbidden' });
    expect(post(setup().db, '3')).toMatchObject({ code: 'forbidden', message: MOMSG.notMember });
    expect(post(setup().db, '1', { consent: false })).toMatchObject({ code: 'invalid', message: MOMSG.consent });
    expect(post(setup().db, '1', { caption: ' ' })).toMatchObject({ code: 'invalid', message: MOMSG.badCaption });
    expect(post(setup().db, '1', { photo: 'nope' })).toMatchObject({ code: 'invalid', message: MOMSG.badPhoto });
    expect(cleanCaption('x'.repeat(81))).toBeNull();
  });

  it('photos: pending ones only for crew and the poster; hidden ones for nobody', () => {
    const { db } = setup();
    post(db, '1');
    const id = 'M-aaaaaaaaaaaaaaaaaaaa';
    expect(momentPhoto(db, user('2'), id)).toMatchObject({ ok: false, code: 'not_found' });
    expect(momentPhoto(db, user('1'), id).ok).toBe(true);
    expect(momentPhoto(db, user('9'), id).ok).toBe(true);
    reviewMoment(db, user('9'), id, 'approve', NOW);
    expect(momentPhoto(db, user('2'), id).ok).toBe(true);
    reviewMoment(db, user('9'), id, 'hide', NOW);
    expect(momentPhoto(db, user('9'), id)).toMatchObject({ ok: false });
    expect(momentsFor(db, 'TTB')).toEqual([]);
  });

  it('five a day per person, and a repeated request is not a second moment', () => {
    const { t, db } = setup();
    for (let i = 0; i < 5; i++) expect(post(db, '1', {}, `r-${'abcde'[i]!.repeat(20)}`).ok).toBe(true);
    expect(post(db, '1', {}, 'r-ffffffffffffffffffff')).toMatchObject({ code: 'conflict', message: MOMSG.tooMany });
    expect(post(db, '1', {}, 'r-aaaaaaaaaaaaaaaaaaaa').ok).toBe(true);
    expect(t.moments).toHaveLength(5);
  });
});

describe('moments: request ids', () => {
  it("someone else's request id is refused, so two moments never share an id (moment ids are public)", () => {
    const { t, db } = setup([loan('1'), loan('2', { loan_id: 'L-2b' })]);
    expect(post(db, '1').ok).toBe(true);
    expect(post(db, '2')).toEqual({ ok: false, code: 'invalid', message: MOMSG.badRequest });
    expect(t.moments).toHaveLength(1);
  });
});
