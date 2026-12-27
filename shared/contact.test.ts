import { describe, expect, it } from 'vitest';
import { contactBorrower, isTelegramId } from './contact.ts';
import type { TelegramUser } from './initdata.ts';
import type { CopyRow, GameRow, LoanRow, MemberRow } from './rows.ts';
import { memoryDb } from './views.ts';

const NOW = new Date('2026-12-27T04:00:00Z');
const user = (id: string): TelegramUser => ({ id, firstName: '', lastName: '', username: '', languageCode: '', allowsWriteToPm: false });
const member = (tg_id: string, first_name: string): MemberRow => ({ tg_id, first_name, username: '', cg: 'BE5', consent_version: '1', consent_at: '', write_access: '', created_at: '' });
const loan = (loan_id: string, tg_id: string, over: Partial<LoanRow> = {}): LoanRow => ({
  loan_id, code: 'JNG-A', tg_id, borrowed_at: '2026-12-26T19:00:00+08:00', due_on: '2026-12-27', returned_at: '', returned_by: '',
  check_result: '', flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '', ...over,
});
const db = memoryDb({
  games: [{ game_id: 'JNG', title: 'Jenga & Co', active: true } as GameRow],
  copies: [{ code: 'JNG-A', game_id: 'JNG', status: 'Active' } as CopyRow],
  members: [member('1', 'Jia Hui'), member('x-abc', 'Guest')],
  loans: [loan('L-1', '1'), loan('L-LATE', '1', { due_on: '2026-12-25' }), loan('L-BACK', '1', { returned_at: '2026-12-26T20:00:00+08:00', check_result: 'ok' }), loan('L-GUEST', 'x-abc')],
  attempts: [],
  crew: [{ tg_id: '9', name: 'Crew', role: 'crew', active: true }, { tg_id: '8', name: 'Old', role: 'crew', active: false }],
  settings: [],
});
const ask = (as: string, loanId: string, found: string | null = 'jiahui') => contactBorrower(db, user(as), loanId, () => found, NOW);
const draft = (r: ReturnType<typeof ask>) => (r.ok ? new URL(r.data.url).searchParams.get('text') : null);

describe('contactBorrower', () => {
  it('opens the chat with a draft asking if the game is back', () => {
    const r = ask('9', 'L-1');
    expect(r.ok && new URL(r.data.url).pathname).toBe('/jiahui');
    expect(draft(r)).toBe('Hi Jia Hui, this is the HOGC Helpdesk 👋 Have you returned Jenga & Co (JNG-A)? If you still have it, please bring it back to the Helpdesk. Thank you!');
  });
  it('says when it was due only once it is late', () => {
    expect(draft(ask('9', 'L-LATE'))).toContain('It was due back on Fri 25 Dec.');
  });
  it('refuses members, former crew and the borrower, without asking Telegram', () => {
    for (const id of ['1', '8', '77']) {
      expect(contactBorrower(db, user(id), 'L-1', () => { throw new Error('asked'); }, NOW)).toMatchObject({ ok: false, code: 'forbidden' });
    }
  });
  it('only for a game still out', () => {
    expect(ask('9', 'L-BACK')).toMatchObject({ ok: false, code: 'conflict' });
    expect(ask('9', 'L-NOPE')).toMatchObject({ ok: false, code: 'conflict' });
  });
  it('no username, a guest, an odd username, or no answer from Telegram: says so', () => {
    expect(ask('9', 'L-1', '')).toMatchObject({ code: 'not_found', message: "Can't open a chat: Jia Hui has no Telegram username." });
    expect(ask('9', 'L-GUEST')).toMatchObject({ code: 'not_found' });
    expect(ask('9', 'L-1', 'a/b?c')).toMatchObject({ code: 'not_found' });
    expect(ask('9', 'L-1', null)).toMatchObject({ code: 'busy' });
    expect(isTelegramId('x-abc')).toBe(false);
  });
});
