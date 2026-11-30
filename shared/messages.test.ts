import { describe, expect, it } from 'vitest';
import { compose, dueTonight, overdue, queued, sendMessageBody } from './messages.ts';
import type { CopyRow, GameRow, LoanRow, MemberRow } from './rows.ts';
import { memoryDb } from './views.ts';

const NOW = new Date('2026-11-30T14:00:00Z'); // 22:00 SGT
const game: GameRow = {
  game_id: 'SPL', title: 'Splendor', players: '', minutes: '', mood: '', pitch: '', loans_rank: 1, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true,
};
const copy: CopyRow = { code: 'SPL-A', game_id: 'SPL', set_letter: 'A', shelf: 'B3', weight_g: 1, tolerance_g: null, status: 'Active', status_reason: '', updated_at: '' };
const member = (id: string, name: string, wa: string): MemberRow => ({
  tg_id: id, first_name: name, username: '', cg: '', consent_version: '1', consent_at: '', write_access: wa, created_at: '',
});
const loan = (id: string, due: string, over: Partial<LoanRow> = {}): LoanRow => ({
  loan_id: id, code: 'SPL-A', tg_id: '1', borrowed_at: '', due_on: due, returned_at: '', returned_by: '', check_result: '',
  flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '', ...over,
});
const db = (loans: LoanRow[], wa = 'allowed') =>
  memoryDb({ games: [game], copies: [copy], loans, members: [member('1', 'Jia Hui', wa), member('2', 'Jun Hao', 'allowed')] });

describe('compose', () => {
  it('borrowed / returned / returned for you / crew outcomes go to the borrower', () => {
    const d = db([loan('L1', '2026-11-30', { returned_at: 'x', returned_by: '2' })]);
    const text = (kind: Parameters<typeof queued>[1]) => {
      const m = compose(d, queued('L1', kind, NOW));
      return 'skip' in m ? m.skip : `${m.chatId}: ${m.text}`;
    };
    expect(text('borrowed')).toBe('1: 🎲 You borrowed Splendor (SPL-A) · back by end of day. Have fun!');
    expect(text('returned')).toBe('1: ✅ Splendor is returned (shelf B3). Thank you!');
    expect(text('returned_for_you')).toBe('1: ✅ Jun Hao returned Splendor for you. Thank you both!');
    expect(text('crew_ok')).toContain('all good');
    expect(text('crew_missing')).toContain('some pieces are missing');
    expect(text('due_tonight')).toBe('already returned');
  });

  it('due tonight / overdue carry a Return now button that opens this copy', () => {
    const m = compose(db([loan('L1', '2026-11-30')]), queued('L1', 'due_tonight', NOW));
    expect(m).toMatchObject({ button: { text: '↩️ Return now', url: 'https://t.me/hogc_boardgames_bot?startapp=c_SPL-A' } });
    expect(sendMessageBody(m as never)).toEqual({
      chat_id: '1',
      text: expect.stringContaining('due back tonight'),
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: '↩️ Return now', url: 'https://t.me/hogc_boardgames_bot?startapp=c_SPL-A' }]] },
    });
  });

  it('skips members who did not allow messages, and unknown loans', () => {
    expect(compose(db([loan('L1', '2026-11-30')], 'denied'), queued('L1', 'borrowed', NOW))).toEqual({ skip: 'no write access' });
    expect(compose(db([loan('L1', '2026-11-30')], 'unknown'), queued('L1', 'borrowed', NOW))).toEqual({ skip: 'no write access' });
    expect(compose(db([]), queued('L9', 'borrowed', NOW))).toEqual({ skip: 'no loan' });
  });
});

describe('who gets a reminder', () => {
  const loans = [loan('L1', '2026-11-30'), loan('L2', '2026-11-28'), loan('L3', '2026-11-30', { returned_at: 'x' }), loan('L4', '2026-12-01')];
  it('22:00: open loans due today, once', () => {
    expect(dueTonight(db(loans), [], NOW).map((l) => l.loan_id)).toEqual(['L1']);
    expect(dueTonight(db(loans), [queued('L1', 'due_tonight', NOW)], NOW)).toEqual([]);
  });
  it('09:00: open loans past their day, once', () => {
    expect(overdue(db(loans), [], NOW).map((l) => l.loan_id)).toEqual(['L2']);
    expect(overdue(db(loans), [queued('L2', 'overdue', NOW)], NOW)).toEqual([]);
  });
});
