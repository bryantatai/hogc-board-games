// bag.test.ts · BR-03, BR-05, US-BOR-05 AC1/AC6/AC8, US-BOR-06 AC1–AC3, US-BOR-02 AC7, US-BOR-15 AC6–AC7;
// personal notes: US-ONB-04 AC1, US-ONB-05 AC2/AC5, US-ONB-06 AC1/AC4, US-BOR-08 AC10, R-08
import { describe, expect, it } from 'vitest';
import type { QrId, RequestId, SgTimestamp } from '@/lib/sheets/adapter';
import { parseSgTimestamp, type SgDate } from '@/lib/clock/sg-time';
import { addToBag, bagCookie, classifyForBag, readBag, removeFromBag, undoRemove, type CopyFactsForBag } from './bag';
import { knownOnNewPhone, stillHave, termsAgainNeeded, whoLine } from './personal';

const T0 = parseSgTimestamp('2026-11-07T19:30:00+08:00')!;
let n = 0;
const rid = () => `r-${(++n).toString(32).replace(/[0-9]/g, (d) => 'klmnopqrst'[Number(d)]!).padStart(20, 'a')}` as RequestId;
const q = (s: string) => s as QrId;
const facts = (over: Partial<CopyFactsForBag> = {}): CopyFactsForBag => ({ game: { status: 'in', pilot: true }, blocking: false, openLoan: null, inBag: false, ...over });

describe('bag cookie (BR-03)', () => {
  it('round-trips and keeps each copy once', () => {
    const b = { rid: rid(), items: [q('BG-007-A'), q('BG-012-B')], changedAtMs: T0 };
    const c = bagCookie(b);
    expect(c.q).toBe('007A,012B');
    expect(readBag(c, T0, rid).bag).toEqual(b);
    expect(readBag({ ...c, q: '007A,007A' }, T0, rid).bag.items).toEqual(['BG-007-A']);
  });
  it('60:00 after the last change is kept; 60:01 clears it with the "cleared" note (BOR-05 AC8)', () => {
    const c = bagCookie({ rid: rid(), items: [q('BG-007-A')], changedAtMs: T0 });
    expect(readBag(c, T0 + 3600_000, rid)).toMatchObject({ cleared: false, bag: { items: ['BG-007-A'] } });
    const later = readBag(c, T0 + 3601_000, rid);
    expect(later.cleared).toBe(true);
    expect(later.bag.items).toEqual([]);
    expect(later.bag.rid).not.toBe(c.rid);
  });
  it('no cookie → an empty bag, not "cleared"', () => {
    expect(readBag(null, T0, rid)).toMatchObject({ cleared: false, bag: { items: [] } });
  });
});

describe('classifyForBag', () => {
  it.each([
    ['not in Games', facts({ game: null }), { kind: 'unknown' }],
    ['already in the bag (BOR-06 AC1)', facts({ inBag: true }), { kind: 'duplicate' }],
    ['out to this phone (BOR-06 AC3)', facts({ openLoan: { mine: true } }), { kind: 'mine' }],
    ['out to someone else (BOR-15 AC7)', facts({ openLoan: { mine: false } }), { kind: 'out' }],
    ['blocking problem', facts({ blocking: true }), { kind: 'unavailable', reason: 'blocked' }],
    ['blank status', facts({ game: { status: null, pilot: true } }), { kind: 'unavailable', reason: 'blocked' }],
    ['retired', facts({ game: { status: 'retired', pilot: true } }), { kind: 'unavailable', reason: 'retired' }],
    ['pilot = no', facts({ game: { status: 'in', pilot: false } }), { kind: 'unavailable', reason: 'not_live' }],
    ['needs a check: added, with its note (BOR-02 AC7)', facts({ game: { status: 'needs_check', pilot: true } }), { kind: 'add', needsCheck: true }],
    ['on the shelf', facts(), { kind: 'add', needsCheck: false }],
    ['stale out mirror (T-04)', facts({ game: { status: 'out', pilot: true } }), { kind: 'add', needsCheck: false }],
  ])('%s', (_l, f, want) => expect(classifyForBag(f)).toEqual(want));
});

describe('add, remove, undo (BR-05: a new request_id whenever the bag changes)', () => {
  it('adding a free copy changes the rid; anything else leaves the bag alone', () => {
    const b = { rid: rid(), items: [q('BG-012-A')], changedAtMs: T0 };
    const r = addToBag(b, q('BG-012-B'), { kind: 'add', needsCheck: false }, T0 + 1000, rid);
    expect(r.added).toBe(true);
    expect(r.bag.items).toEqual(['BG-012-A', 'BG-012-B']); // two copies of one title are fine (BOR-06 AC2)
    expect(r.bag.rid).not.toBe(b.rid);
    expect(addToBag(r.bag, q('BG-012-B'), { kind: 'add', needsCheck: false }, T0, rid)).toEqual({ bag: r.bag, added: false });
    expect(addToBag(b, q('BG-041-A'), { kind: 'unavailable', reason: 'retired' }, T0, rid)).toEqual({ bag: b, added: false });
  });
  it('remove then undo puts the copy back in its place, each with a new rid', () => {
    const b = { rid: rid(), items: [q('BG-007-A'), q('BG-012-B'), q('BG-063-A')], changedAtMs: T0 };
    const r = removeFromBag(b, [q('BG-012-B')], T0 + 1, rid);
    expect(r.removed).toEqual([{ qr: 'BG-012-B', index: 1 }]);
    expect(r.bag.items).toEqual(['BG-007-A', 'BG-063-A']);
    const u = undoRemove(r.bag, q('BG-012-B'), 1, T0 + 2, rid);
    expect(u.items).toEqual(['BG-007-A', 'BG-012-B', 'BG-063-A']);
    expect(new Set([b.rid, r.bag.rid, u.rid]).size).toBe(3);
  });
  it('removing something that isn\'t there changes nothing', () => {
    const b = { rid: rid(), items: [q('BG-007-A')], changedAtMs: T0 };
    expect(removeFromBag(b, [q('BG-012-B')], T0, rid).bag).toBe(b);
  });
});

describe('who is borrowing, and personal notes', () => {
  it('remembered: "Borrowing as Jun Wei Tan (East 3)"; no CG or None → name only (ONB-04 AC1)', () => {
    expect(whoLine({ kind: 'remembered', name: 'Jun Wei Tan', cg: 'East 3', tcAcceptedAt: null })).toEqual({ key: 'bag.as_remembered', params: { name: 'Jun Wei Tan', cg: 'East 3' } });
    expect(whoLine({ kind: 'remembered', name: 'Kai', cg: 'None', tcAcceptedAt: null })).toEqual({ key: 'bag.as_remembered_no_cg', params: { name: 'Kai' } });
  });
  it('known number on a new phone: the first word only, no CG (R-08, ONB-05 AC2)', () => {
    expect(whoLine(knownOnNewPhone('Jun Wei Tan'))).toEqual({ key: 'bag.as_new_phone', params: { first: 'Jun' } });
  });
  it('terms again only when TC_EFFECTIVE_AT is set and the agreement is older (ONB-06 AC1, AC4)', () => {
    const eff = '2026-11-11' as SgDate;
    expect(termsAgainNeeded('2026-10-31T19:05:00+08:00' as SgTimestamp, eff)).toBe(true);
    expect(termsAgainNeeded('2026-11-11T00:00:00+08:00' as SgTimestamp, eff)).toBe(false);
    expect(termsAgainNeeded(null, eff)).toBe(true);
    expect(termsAgainNeeded('2026-10-31T19:05:00+08:00' as SgTimestamp, null)).toBe(false);
  });
  it('still have: only Late games (past due_at) (BOR-08 AC10)', () => {
    const loans = [{ dueAt: '2026-11-06T23:59:59+08:00' as SgTimestamp, t: 'a' }, { dueAt: '2026-11-07T23:59:59+08:00' as SgTimestamp, t: 'b' }];
    expect(stillHave(loans, T0).map((l) => l.t)).toEqual(['a']);
  });
});
