import { describe, expect, it } from 'vitest';
import { dispatch } from './actions.ts';
import { MSG, borrow, borrowMany, cleanCg, dueDay, itemRequestId, loanIdFor, recordWriteAccess } from './borrow.ts';
import { compose, dayLabel, queued } from './messages.ts';
import type { TelegramUser } from './initdata.ts';
import type { CopyRow, GameRow, LoanRow, MemberRow } from './rows.ts';
import { memoryDb, type Tables } from './views.ts';

const NOW = new Date('2026-11-30T13:05:00Z'); // 21:05 in Singapore
const RID = 'r-abcdefghijklmnopqrst';
const RID2 = 'r-bbbbbbbbbbbbbbbbbbbb';

const game = (id: string, title: string, over: Partial<GameRow> = {}): GameRow => ({
  game_id: id, title, players: '2-8', minutes: '15', mood: 'party', pitch: '', loans_rank: 1, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true, ...over,
});
const copy = (code: string, over: Partial<CopyRow> = {}): CopyRow => ({
  code, game_id: code.split('-')[0]!, set_letter: code.split('-')[1]!, shelf: 'A2', weight_g: 512, tolerance_g: 10,
  status: 'Active', status_reason: '', updated_at: '', location: '', ...over,
});
const member = (tgId: string, over: Partial<MemberRow> = {}): MemberRow => ({
  tg_id: tgId, first_name: 'Me', username: '', cg: 'BE5', consent_version: '1', consent_at: '', write_access: 'unknown',
  created_at: '', ...over,
});
const openLoan = (code: string, tgId: string, over: Partial<LoanRow> = {}): LoanRow => ({
  loan_id: 'L-old', code, tg_id: tgId, borrowed_at: '', due_on: '2026-11-30', returned_at: '', returned_by: '',
  check_result: '', flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: 'r-old', ...over,
});
const user = (id: string, over: Partial<TelegramUser> = {}): TelegramUser => ({
  id, firstName: 'Jia Hui', lastName: 'Tan', username: 'jiahui', languageCode: 'en', allowsWriteToPm: false, ...over,
});

function setup(over: Partial<Tables> = {}) {
  const t: Tables = {
    games: [game('CDN', 'Codenames'), game('JNS', 'Jungle Speed'), game('OLD', 'Old', { active: false })],
    copies: [copy('CDN-B'), copy('JNS-A'), copy('JNS-B', { status: 'Missing' }), copy('JNS-C', { status: 'Inactive' }), copy('OLD-A')],
    loans: [],
    members: [member('100'), member('200', { first_name: 'Jun Hao' })],
    crew: [{ tg_id: '900', name: 'Crew', role: 'crew', active: true }],
    settings: [{ key: 'consent_version', value: '2' }],
    attempts: [],
    ...over,
  };
  return { t, db: memoryDb(t) };
}

describe('cleanCg', () => {
  it('tidies and upper-cases a CG', () => {
    expect(cleanCg(' be5 ')).toBe('BE5');
    expect(cleanCg('yA  12')).toBe('YA 12');
    expect(cleanCg('Tampines-3')).toBe('TAMPINES-3');
  });
  it('refuses blanks, formulas, symbols and long text', () => {
    for (const bad of ['', '   ', '=HYPERLINK("x")', '+65', '@me', 'BE5;drop', 'X'.repeat(21), 5, null]) expect(cleanCg(bad)).toBeNull();
  });
});

describe('borrow', () => {
  it('borrows a free copy: one Loans row, due today in Singapore, no weights in the answer', () => {
    const { t, db } = setup();
    const out = borrow(db, user('100'), RID, { code: 'cdn-b' }, NOW);
    expect(out).toEqual({
      ok: true,
      result: { loanId: loanIdFor(RID), code: 'CDN-B', title: 'Codenames', gameId: 'CDN', dueOn: '2026-11-30', writeAccess: 'unknown' },
    });
    expect(t.loans).toHaveLength(1);
    expect(t.loans[0]).toMatchObject({
      loan_id: 'L-abcdefghijklmnopqrst', code: 'CDN-B', tg_id: '100', borrowed_at: '2026-11-30T21:05:00+08:00',
      due_on: '2026-11-30', returned_at: '', by_crew: false, request_id: RID,
    });
    expect(JSON.stringify(out)).not.toMatch(/weight|tolerance|512/);
  });

  it('uses the Singapore date after 4 pm UTC', () => {
    const { db } = setup();
    const out = borrow(db, user('100'), RID, { code: 'CDN-B' }, new Date('2026-11-30T16:30:00Z'));
    expect(out.ok && out.result.dueOn).toBe('2026-12-01');
  });

  it('a repeated request id returns the first loan and writes nothing new', () => {
    const { t, db } = setup();
    const first = borrow(db, user('100'), RID, { code: 'CDN-B' }, NOW);
    const again = borrow(db, user('100'), RID, { code: 'CDN-B' }, NOW);
    expect(again).toEqual(first);
    expect(t.loans).toHaveLength(1);
  });

  it('exactly one of two people gets the same copy', () => {
    const { t, db } = setup();
    const a = borrow(db, user('100'), RID, { code: 'CDN-B' }, NOW);
    const b = borrow(db, user('200'), RID2, { code: 'CDN-B' }, NOW);
    expect(a.ok).toBe(true);
    expect(b).toEqual({ ok: false, code: 'conflict', message: MSG.taken });
    expect(t.loans).toHaveLength(1);
  });

  it('a copy already out with me comes back as mine, without a second loan', () => {
    const { t, db } = setup({ loans: [openLoan('CDN-B', '100')] });
    const out = borrow(db, user('100'), RID, { code: 'CDN-B' }, NOW);
    expect(out.ok && out.result.loanId).toBe('L-old');
    expect(t.loans).toHaveLength(1);
  });

  it('a returned loan does not block the copy', () => {
    const { db } = setup({ loans: [openLoan('CDN-B', '200', { returned_at: '2026-11-29T18:00:00+08:00' })] });
    expect(borrow(db, user('100'), RID, { code: 'CDN-B' }, NOW).ok).toBe(true);
  });

  it('refuses Missing, Inactive, unknown and switched-off games', () => {
    const { t, db } = setup();
    expect(borrow(db, user('100'), RID, { code: 'JNS-B' }, NOW)).toEqual({ ok: false, code: 'conflict', message: MSG.missing });
    expect(borrow(db, user('100'), RID, { code: 'JNS-C' }, NOW)).toMatchObject({ ok: false, code: 'not_found' });
    expect(borrow(db, user('100'), RID, { code: 'ZZZ-9' }, NOW)).toMatchObject({ ok: false, code: 'not_found' });
    expect(borrow(db, user('100'), RID, { code: 'OLD-A' }, NOW)).toMatchObject({ ok: false, code: 'not_found' });
    expect(t.loans).toHaveLength(0);
  });

  describe('first time', () => {
    it('without the welcome: forbidden, nothing written', () => {
      const { t, db } = setup();
      expect(borrow(db, user('300'), RID, { code: 'CDN-B' }, NOW)).toEqual({ ok: false, code: 'forbidden', message: MSG.joinFirst });
      expect(t.members).toHaveLength(2);
      expect(t.loans).toHaveLength(0);
    });

    it('a bad CG: invalid, nothing written', () => {
      const { t, db } = setup();
      expect(borrow(db, user('300'), RID, { code: 'CDN-B', join: { cg: '=1+1' } }, NOW)).toEqual({ ok: false, code: 'invalid', message: MSG.badCg });
      expect(t.members).toHaveLength(2);
      expect(t.loans).toHaveLength(0);
    });

    it('stores only id, first name, CG and consent (no username), then borrows', () => {
      const { t, db } = setup();
      const out = borrow(db, user('300'), RID, { code: 'CDN-B', join: { cg: 'be 5' } }, NOW);
      expect(out.ok).toBe(true);
      expect(t.members[2]).toEqual({
        tg_id: '300', first_name: 'Jia Hui', username: '', cg: 'BE 5', consent_version: '2',
        consent_at: '2026-11-30T21:05:00+08:00', write_access: 'unknown', created_at: '2026-11-30T21:05:00+08:00',
      });
      expect(t.loans).toHaveLength(1);
    });

    it('a taken copy writes no Members row either', () => {
      const { t, db } = setup({ loans: [openLoan('CDN-B', '200')] });
      expect(borrow(db, user('300'), RID, { code: 'CDN-B', join: { cg: 'BE5' } }, NOW)).toMatchObject({ code: 'conflict' });
      expect(t.members).toHaveLength(2);
    });

    it('records "allowed" when Telegram says the bot can already message them', () => {
      const { t, db } = setup();
      const out = borrow(db, user('300', { allowsWriteToPm: true }), RID, { code: 'CDN-B', join: { cg: 'BE5' } }, NOW);
      expect(out.ok && out.result.writeAccess).toBe('allowed');
      expect(t.members[2]!.write_access).toBe('allowed');
    });
  });

  it('a returning member who has since allowed messages is updated', () => {
    const { t, db } = setup();
    borrow(db, user('100', { allowsWriteToPm: true }), RID, { code: 'CDN-B' }, NOW);
    expect(t.members[0]!.write_access).toBe('allowed');
  });
});

describe('recordWriteAccess', () => {
  it('stores the answer for members only', () => {
    const { t, db } = setup();
    expect(recordWriteAccess(db, user('100'), false)).toBe('denied');
    expect(t.members[0]!.write_access).toBe('denied');
    expect(recordWriteAccess(db, user('100'), true)).toBe('allowed');
    expect(t.members[0]!.write_access).toBe('allowed');
    expect(recordWriteAccess(db, user('999'), true)).toBe('unknown');
    expect(t.members).toHaveLength(2);
  });
});

describe('dispatch: writes', () => {
  const deps = (db: ReturnType<typeof memoryDb>) => ({
    db,
    now: () => NOW,
    authenticate: (raw: unknown) => (raw === 'good' ? user('100') : null),
  });

  it('needs a well-formed request id', () => {
    const { t, db } = setup();
    for (const requestId of [undefined, '', 'r-short', 'abc']) {
      expect(dispatch({ action: 'loan.borrow', initData: 'good', requestId, payload: { code: 'CDN-B' } }, deps(db))).toMatchObject({
        ok: false,
        code: 'invalid',
      });
    }
    expect(t.loans).toHaveLength(0);
  });

  it('validates the payload', () => {
    const { db } = setup();
    for (const payload of [{}, { code: 5 }, { code: 'CDN-B', join: 'BE5' }, { code: 'CDN-B', join: { cg: 5 } }]) {
      expect(dispatch({ action: 'loan.borrow', initData: 'good', requestId: RID, payload }, deps(db))).toMatchObject({ code: 'invalid' });
    }
    expect(dispatch({ action: 'member.writeAccess', initData: 'good', requestId: RID, payload: { allowed: 'yes' } }, deps(db))).toMatchObject({
      code: 'invalid',
    });
  });

  it('runs the write inside the lock and maps refusals to error codes', () => {
    const { db } = setup({ loans: [openLoan('CDN-B', '200')] });
    let locks = 0;
    const counted = { ...db, withLock: <T>(fn: () => T) => (locks++, fn()) };
    expect(dispatch({ action: 'loan.borrow', initData: 'good', requestId: RID, payload: { code: 'CDN-B' } }, deps(counted))).toEqual({
      ok: false,
      code: 'conflict',
      message: MSG.taken,
    });
    expect(locks).toBe(1);
    dispatch({ action: 'copy.get', initData: 'good', payload: { code: 'CDN-B' } }, deps(counted));
    expect(locks).toBe(1);
  });
});

describe('return day and borrowing several', () => {
  it('dueDay: blank = today, up to 7 days ahead, nothing in the past or junk', () => {
    expect(dueDay(undefined, '2026-11-30', 7)).toBe('2026-11-30');
    expect(dueDay('2026-12-07', '2026-11-30', 7)).toBe('2026-12-07');
    expect(dueDay('2026-12-08', '2026-11-30', 7)).toBeNull();
    expect(dueDay('2026-11-29', '2026-11-30', 7)).toBeNull();
    expect(dueDay('2026-02-31', '2026-11-30', 400)).toBeNull();
    expect(dueDay('tomorrow', '2026-11-30', 7)).toBeNull();
    expect(dayLabel('2026-12-06')).toBe('Sun 6 Dec');
  });

  it('a chosen day is stored, said in the bot message, and checked against max_loan_days', () => {
    const { t, db } = setup({ settings: [{ key: 'max_loan_days', value: '3' }] });
    t.members[0]!.write_access = 'allowed';
    expect(borrow(db, user('100'), RID, { code: 'CDN-B', dueOn: '2026-12-05' }, NOW)).toMatchObject({ ok: false, code: 'invalid', message: MSG.badDue });
    const out = borrow(db, user('100'), RID, { code: 'CDN-B', dueOn: '2026-12-02' }, NOW);
    expect(out).toMatchObject({ ok: true, result: { dueOn: '2026-12-02' } });
    const m = compose(db, queued(t.loans[0]!.loan_id, 'borrowed', NOW));
    expect('text' in m && m.text).toContain('back by Wed 2 Dec');
  });

  it('borrows several in one go; a taken one is reported, the rest go through', () => {
    const { t, db } = setup({ loans: [{ loan_id: 'L-x', code: 'JNS-A', tg_id: '200', borrowed_at: '', due_on: '2026-11-30', returned_at: '', returned_by: '', check_result: '', flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '' }] });
    const out = borrowMany(db, user('100'), RID, { codes: ['cdn-b', 'JNS-A', 'CDN-B'] }, NOW);
    expect(out).toMatchObject({ ok: true, many: { borrowed: [{ code: 'CDN-B' }], failed: [{ code: 'JNS-A', message: MSG.taken }] } });
    expect(t.loans.filter((l) => l.tg_id === '100')).toHaveLength(1);
    // the same request again: same answer, no new rows
    expect(borrowMany(db, user('100'), RID, { codes: ['cdn-b', 'JNS-A'] }, NOW)).toEqual(out);
    expect(t.loans.filter((l) => l.tg_id === '100')).toHaveLength(1);
    expect(itemRequestId(RID, 1)).toMatch(/^r-[a-z2-7]{20}$/);
  });

  it('a first-timer joins once with the first game; limits and the welcome still apply', () => {
    const { t, db } = setup({ copies: [copy('CDN-B'), copy('JNS-A'), copy('JNS-B'), copy('JNS-C'), copy('JNS-D')] });
    expect(borrowMany(db, user('300'), RID, { codes: ['CDN-B', 'JNS-A'] }, NOW)).toMatchObject({ ok: false, code: 'forbidden' });
    t.settings.push({ key: 'max_games_per_borrow', value: '3' });
    expect(borrowMany(db, user('300'), RID, { codes: ['CDN-B', 'JNS-A', 'JNS-B', 'JNS-C'], join: { cg: 'BE5' } }, NOW)).toMatchObject({ ok: false, code: 'invalid' });
    const out = borrowMany(db, user('300'), RID, { codes: ['CDN-B', 'JNS-A'], join: { cg: 'BE5' } }, NOW);
    expect(out).toMatchObject({ ok: true, many: { borrowed: [{ code: 'CDN-B' }, { code: 'JNS-A' }], failed: [] } });
    expect(t.members.filter((m) => m.tg_id === '300')).toHaveLength(1);
  });
});

describe('abuse limits', () => {
  const rid = (i: number) => 'r-' + 'abcdefghijklmnopqrstuvwxyz234567'[i]!.repeat(20);
  const many = (n: number) => Array.from({ length: n }, (_, i) => copy(`MNY-${String.fromCharCode(65 + i)}`));

  it('no limit by default: 26 boxes in one Borrow, each its own loan, and then more', () => {
    const { t, db } = setup({ games: [game('MNY', 'Many'), game('CDN', 'Codenames')], copies: [...many(26), copy('CDN-B')] });
    const codes = many(26).map((c) => c.code);
    const out = borrowMany(db, user('100'), RID, { codes }, NOW);
    expect(out).toMatchObject({ ok: true, many: { failed: [] } });
    expect(new Set(t.loans.map((l) => l.loan_id)).size).toBe(26);
    expect(borrowMany(db, user('100'), RID, { codes }, NOW)).toEqual(out); // sent again: no new loans
    expect(t.loans).toHaveLength(26);
    expect(borrow(db, user('100'), rid(7), { code: 'CDN-B' }, NOW).ok).toBe(true);
  });

  it.each(['', 'none', 'None', '0', '-2', 'lots'])('Settings "%s" means no limit', (value) => {
    const { db } = setup({ games: [game('MNY', 'Many')], copies: many(9), settings: [{ key: 'max_open_loans', value }, { key: 'max_games_per_borrow', value }] });
    expect(borrowMany(db, user('100'), RID, { codes: many(9).map((c) => c.code) }, NOW)).toMatchObject({ ok: true, many: { failed: [] } });
  });

  it('Settings max_open_loans: a member can have at most that many out; crew are not limited', () => {
    const { t, db } = setup({ games: [game('MNY', 'Many')], copies: many(8) });
    t.settings.push({ key: 'max_open_loans', value: '5' });
    for (let i = 0; i < 5; i++) expect(borrow(db, user('100'), rid(i), { code: `MNY-${String.fromCharCode(65 + i)}` }, NOW).ok).toBe(true);
    expect(borrow(db, user('100'), rid(6), { code: 'MNY-G' }, NOW)).toEqual({ ok: false, code: 'conflict', message: MSG.tooManyOut(5) });
    expect(t.loans).toHaveLength(5);
    // Still out with me: asking again for one I already have is fine.
    expect(borrow(db, user('100'), rid(7), { code: 'MNY-A' }, NOW).ok).toBe(true);
    expect(borrow(db, user('900'), rid(8), { code: 'MNY-G', join: { cg: 'BE5' } }, NOW).ok).toBe(true);
  });

  it('the limit comes from Settings max_open_loans', () => {
    const { db } = setup({ games: [game('MNY', 'Many')], copies: many(3), settings: [{ key: 'max_open_loans', value: '1' }] });
    expect(borrow(db, user('100'), rid(0), { code: 'MNY-A' }, NOW).ok).toBe(true);
    expect(borrow(db, user('100'), rid(1), { code: 'MNY-B' }, NOW)).toMatchObject({ ok: false, code: 'conflict' });
  });

  it("several at once stop at the limit; the rest are reported, not borrowed", () => {
    const { db } = setup({ games: [game('MNY', 'Many')], copies: many(4), settings: [{ key: 'max_open_loans', value: '2' }] });
    const out = borrowMany(db, user('100'), RID, { codes: ['MNY-A', 'MNY-B', 'MNY-C'] }, NOW);
    expect(out).toMatchObject({ ok: true, many: { borrowed: [{ code: 'MNY-A' }, { code: 'MNY-B' }], failed: [{ code: 'MNY-C', message: MSG.tooManyOut(2) }] } });
  });

  it("someone else's request id is refused, so two loans never share an id", () => {
    const { t, db } = setup();
    expect(borrow(db, user('100'), RID, { code: 'CDN-B' }, NOW).ok).toBe(true);
    expect(borrow(db, user('200'), RID, { code: 'JNS-A' }, NOW)).toEqual({ ok: false, code: 'invalid', message: MSG.badRequest });
    expect(t.loans.map((l) => l.loan_id)).toEqual([loanIdFor(RID)]);
  });
});
