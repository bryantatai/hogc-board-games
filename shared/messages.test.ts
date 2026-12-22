import { describe, expect, it } from 'vitest';
import { compose, dueTonight, overdue, queued, scaleAlerts, sendMessageBody } from './messages.ts';
import type { AttemptRow, CopyRow, GameRow, LoanRow, MemberRow } from './rows.ts';
import type { ScaleState } from './scale.ts';
import { memoryDb } from './views.ts';

const NOW = new Date('2026-11-30T14:00:00Z'); // 22:00 SGT
const game: GameRow = {
  game_id: 'SPL', title: 'Splendor', players: '', minutes: '', mood: '', pitch: '', loans_rank: 1, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true,
};
const copy: CopyRow = { code: 'SPL-A', game_id: 'SPL', set_letter: 'A', shelf: 'B3', weight_g: 1, tolerance_g: null, status: 'Active', status_reason: '', updated_at: '', location: '' };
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

  it('"returned" says where it goes back: the place (no word "shelf") and its code, either alone, or neither', () => {
    const returned = (over: Partial<CopyRow>) => {
      const d = memoryDb({ games: [game], copies: [{ ...copy, ...over }], loans: [loan('L1', '2026-11-30', { returned_at: 'x' })], members: [member('1', 'Jia Hui', 'allowed')] });
      const m = compose(d, queued('L1', 'returned', NOW));
      return 'skip' in m ? m.skip : m.text;
    };
    expect(returned({ location: 'Helpdesk Cupboard' })).toBe('✅ Splendor is returned (Helpdesk Cupboard · B3). Thank you!');
    expect(returned({ location: 'Games Cart', shelf: '?' })).toBe('✅ Splendor is returned (Games Cart). Thank you!');
    expect(returned({ location: '' })).toBe('✅ Splendor is returned (shelf B3). Thank you!');
    expect(returned({ location: '', shelf: '?' })).toBe('✅ Splendor is returned. Thank you!');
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

describe('a return that missed the scale', () => {
  const T = NOW.getTime();
  const tried = (by: string): AttemptRow => ({
    attempt_id: 'A1', loan_id: 'L1', attempt: 1, typed_g: null, photo_file_id: 'f', verdict: 'crew', at: '', request_id: 'r', weighed_by: by,
  });
  const setup = (by: string) =>
    memoryDb({
      games: [game], copies: [copy], loans: [loan('L1', '2026-11-30', { returned_at: 'x', returned_by: '1', check_result: 'crew' })],
      members: [member('1', 'Jia Hui', 'allowed'), member('7', 'Ivy', 'allowed'), member('8', 'Ian', 'unknown'), member('9', 'Cal', 'allowed')],
      crew: [
        { tg_id: '7', name: 'Ivy', role: 'ic', active: true },
        { tg_id: '8', name: 'Ian', role: 'ic', active: true },
        { tg_id: '9', name: 'Cal', role: 'crew', active: true },
      ],
      attempts: [tried(by)],
    });
  const state = (over: Partial<ScaleState> = {}): ScaleState => ({ scaleId: 's', state: 'empty', grams: 0, placement: '', seenAt: T - 600_000, placedAt: 0, ...over });

  it('tells the member the scale was not ready, not that the weight looked off', () => {
    const m = compose(setup('scale-off:W-a'), queued('L1', 'crew_checking', NOW));
    expect('text' in m && m.text).toContain("The scale wasn't ready");
    const typed = compose(setup('typed'), queued('L1', 'crew_checking', NOW));
    expect('text' in typed && typed.text).toContain('looked off');
  });

  it('tells each IC who allows messages what to do when the scale is off', () => {
    const out = scaleAlerts(setup('scale-off:W-a'), queued('L1', 'crew_checking', NOW), state({ rssi: -82 }), T);
    expect(out.map((m) => m.chatId)).toEqual(['7']);
    expect(out[0]!.text).toContain('The scale is offline, so a return of Splendor went to a crew check. Last heard from it 10 min ago.');
    expect(out[0]!.text).toContain('weak');
    expect(out[0]!.text).toContain('Unplug the scale for 5 seconds');
    expect(scaleAlerts(setup('scale-off:W-a'), queued('L1', 'crew_checking', NOW), null, T)[0]!.text).toContain("hasn't checked in today");
  });

  it('says to zero it when it is on but needs zeroing', () => {
    const out = scaleAlerts(setup('scale-off:W-a'), queued('L1', 'crew_checking', NOW), state({ seenAt: T - 5000, needsTare: true }), T);
    expect(out[0]!.text).toContain('needs zeroing');
  });

  it('stays quiet for returns weighed fine or typed, and for other messages', () => {
    expect(scaleAlerts(setup('typed'), queued('L1', 'crew_checking', NOW), null, T)).toEqual([]);
    expect(scaleAlerts(setup('scale:W-a'), queued('L1', 'crew_checking', NOW), null, T)).toEqual([]);
    expect(scaleAlerts(setup('scale-off:W-a'), queued('L1', 'returned', NOW), null, T)).toEqual([]);
  });
});
