// src/domain/bag.ts · BR-03 (the bag: no limit, each copy once, reserves nothing, clears after 60 min idle), BR-05
// (a new request_id whenever the bag changes), US-BOR-05, US-BOR-06, US-BOR-07 AC4, US-BOR-02 AC7, US-BOR-15 AC3/6/7.
// Pure. `newRid` is injected so tests are deterministic and the server uses crypto random.
import type { QrId, RequestId } from '@/lib/sheets/adapter';
import { fromShortCode, shortCode } from './codes';
import { bagExpired } from './time-rules';

export interface Bag { rid: RequestId; items: QrId[]; changedAtMs: number }

export interface BagCookieShape { v: 1; rid: RequestId; q: string; ch: number }

/** The cookie's view of the bag. Expired (over 60 min since the last change) → empty, with `cleared` (BOR-05 AC8). */
export function readBag(c: BagCookieShape | null, nowMs: number, newRid: () => RequestId): { bag: Bag; cleared: boolean } {
  if (!c) return { bag: { rid: newRid(), items: [], changedAtMs: nowMs }, cleared: false };
  const items = c.q === '' ? [] : c.q.split(',').map(fromShortCode).filter((x): x is QrId => x !== null);
  const changedAtMs = c.ch * 1000;
  if (items.length > 0 && bagExpired(changedAtMs, nowMs)) {
    return { bag: { rid: newRid(), items: [], changedAtMs: nowMs }, cleared: true };
  }
  return { bag: { rid: c.rid, items: [...new Set(items)], changedAtMs }, cleared: false };
}

export function bagCookie(b: Bag): BagCookieShape {
  return { v: 1, rid: b.rid, q: b.items.map(shortCode).join(','), ch: Math.floor(b.changedAtMs / 1000) };
}

/** What adding this copy means (BOR-02 AC7, BOR-06, BOR-15 AC6–AC7). */
export type AddVerdict =
  | { kind: 'add'; needsCheck: boolean }
  | { kind: 'duplicate' }
  | { kind: 'mine' }
  | { kind: 'out' }
  | { kind: 'unavailable'; reason: 'retired' | 'not_live' | 'blocked' }
  | { kind: 'unknown' };

export interface CopyFactsForBag {
  /** null = not in Games (or malformed). */
  game: null | { status: 'in' | 'out' | 'needs_check' | 'retired' | null; pilot: boolean };
  blocking: boolean;
  /** The top-most open loan, and whether it is this phone's. */
  openLoan: null | { mine: boolean };
  inBag: boolean;
}

export function classifyForBag(f: CopyFactsForBag): AddVerdict {
  if (!f.game) return { kind: 'unknown' };
  if (f.inBag) return { kind: 'duplicate' };
  if (f.openLoan) return f.openLoan.mine ? { kind: 'mine' } : { kind: 'out' };
  if (f.blocking || f.game.status === null) return { kind: 'unavailable', reason: 'blocked' };
  if (f.game.status === 'retired') return { kind: 'unavailable', reason: 'retired' };
  if (!f.game.pilot) return { kind: 'unavailable', reason: 'not_live' };
  return { kind: 'add', needsCheck: f.game.status === 'needs_check' };
}

/** Adding changes the bag, so it gets a new request_id (BR-05). Anything else leaves it as it was. */
export function addToBag(b: Bag, qr: QrId, v: AddVerdict, nowMs: number, newRid: () => RequestId): { bag: Bag; added: boolean } {
  if (v.kind !== 'add' || b.items.includes(qr)) return { bag: b, added: false };
  return { bag: { rid: newRid(), items: [...b.items, qr], changedAtMs: nowMs }, added: true };
}

export function removeFromBag(b: Bag, qrs: readonly QrId[], nowMs: number, newRid: () => RequestId): { bag: Bag; removed: { qr: QrId; index: number }[] } {
  const removed = qrs.map((qr) => ({ qr, index: b.items.indexOf(qr) })).filter((r) => r.index >= 0);
  if (removed.length === 0) return { bag: b, removed };
  return { bag: { rid: newRid(), items: b.items.filter((q) => !qrs.includes(q)), changedAtMs: nowMs }, removed };
}

/** Undo puts the copy back where it was (US-BOR-05 AC6 toast). The bag changed again, so a new request_id. */
export function undoRemove(b: Bag, qr: QrId, index: number, nowMs: number, newRid: () => RequestId): Bag {
  if (b.items.includes(qr)) return b;
  const items = [...b.items];
  items.splice(Math.max(0, Math.min(index, items.length)), 0, qr);
  return { rid: newRid(), items, changedAtMs: nowMs };
}

export function emptyBag(nowMs: number, newRid: () => RequestId): Bag {
  return { rid: newRid(), items: [], changedAtMs: nowMs };
}
