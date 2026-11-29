// src/domain/rate-limit.ts · BR-24, US-NFR-08 AC2, US-NFR-05 AC8, architecture.md §13.4; QA table B-LIMITS
// Pure sliding windows over event times (epoch ms from the injected clock). State lives in the signed bg_rl cookie
// and in instance memory; mergeViews() takes the stricter of the two, so replaying an old cookie can't reset a count.
import { MINUTE, SECOND } from '@/lib/clock/sg-time';

export interface WindowRule { max: number; windowMs: number }

/** BR-24 per browser, and the per-IP ceilings for one church Wi-Fi. */
export const LIMITS = {
  phonesPerBrowser: { max: 10, windowMs: 60 * MINUTE },
  phonesPerIp: { max: 120, windowMs: 60 * MINUTE },
  wrongPinsPerBrowser: { max: 5, windowMs: 15 * MINUTE },
  wrongPinsPerIp: { max: 30, windowMs: 15 * MINUTE },
  savesPerBrowser: { max: 10, windowMs: 1 * MINUTE },
  savesPerIp: { max: 60, windowMs: 1 * MINUTE },
  wrongPinsPerInstance: { max: 100, windowMs: 60 * MINUTE },
} as const satisfies Record<string, WindowRule>;
export const PIN_LOCK_MS = 300 * SECOND;
export const WRONG_PIN_DELAY_MS = 1 * SECOND;
export const WRONG_PIN_DELAY_BUSY_MS = 3 * SECOND;

/** Events still inside the window. An event exactly `windowMs` old still counts (60:00 refused, 60:01 allowed). */
export function live(times: readonly number[], nowMs: number, windowMs: number): number[] {
  return times.filter((t) => nowMs - t <= windowMs && t <= nowMs + 1000).sort((a, b) => a - b);
}

export interface WindowDecision { allowed: boolean; times: number[]; retryAt: number | null }

/** Try one more event: allowed while fewer than `max` are live; the event is recorded only when allowed. */
export function tryEvent(times: readonly number[], nowMs: number, rule: WindowRule): WindowDecision {
  const t = live(times, nowMs, rule.windowMs);
  if (t.length >= rule.max) return { allowed: false, times: t, retryAt: t[0]! + rule.windowMs + 1 };
  return { allowed: true, times: [...t, nowMs], retryAt: null };
}

/** Distinct phone numbers (as keyed hashes, never numbers): the same number again never counts twice. */
export interface PhoneSeen { h: string; t: number }
export function tryPhone(seen: readonly PhoneSeen[], hash: string, nowMs: number, rule: WindowRule):
  { allowed: boolean; seen: PhoneSeen[]; retryAt: number | null } {
  const liveSeen = seen.filter((s) => nowMs - s.t <= rule.windowMs);
  const byHash = new Map<string, number>();
  for (const s of liveSeen) byHash.set(s.h, Math.max(byHash.get(s.h) ?? 0, s.t));
  if (byHash.has(hash)) {
    byHash.set(hash, nowMs);
    return { allowed: true, seen: [...byHash].map(([h, t]) => ({ h, t })), retryAt: null };
  }
  if (byHash.size >= rule.max) {
    const oldest = Math.min(...byHash.values());
    return { allowed: false, seen: [...byHash].map(([h, t]) => ({ h, t })), retryAt: oldest + rule.windowMs + 1 };
  }
  byHash.set(hash, nowMs);
  return { allowed: true, seen: [...byHash].map(([h, t]) => ({ h, t })), retryAt: null };
}

/** PIN tries for one browser: wrong-PIN times plus an optional lock end. */
export interface PinState { wrong: number[]; lockedUntil: number | null }
export const EMPTY_PIN_STATE: PinState = { wrong: [], lockedUntil: null };

export function pinLocked(s: PinState, nowMs: number): { locked: boolean; retryAt: number | null } {
  return s.lockedUntil !== null && nowMs < s.lockedUntil ? { locked: true, retryAt: s.lockedUntil } : { locked: false, retryAt: null };
}

/** A wrong PIN: the 5th in a rolling 15 min locks this browser for 300 s (the lock replaces those 5). */
export function recordWrongPin(s: PinState, nowMs: number): PinState {
  const rule = LIMITS.wrongPinsPerBrowser;
  const wrong = [...live(s.wrong, nowMs, rule.windowMs), nowMs];
  if (wrong.length >= rule.max) return { wrong: [], lockedUntil: nowMs + PIN_LOCK_MS };
  return { wrong, lockedUntil: s.lockedUntil !== null && nowMs < s.lockedUntil ? s.lockedUntil : null };
}

/** A correct PIN before the 5th resets the count (B-LIMITS). */
export function recordRightPin(): PinState {
  return { wrong: [], lockedUntil: null };
}

/** The stricter of two views of one browser (cookie and instance memory). */
export function mergeViews(a: PinState, b: PinState): PinState {
  const wrong = mergeTimes(a.wrong, b.wrong);
  const locks = [a.lockedUntil, b.lockedUntil].filter((x): x is number => x !== null);
  return { wrong, lockedUntil: locks.length ? Math.max(...locks) : null };
}

/** Multiset union: each time appears as often as in the view that has it most (two saves in the same second are two
 *  events; the cookie keeps whole seconds, memory keeps milliseconds, so both may hold the same event). */
export function mergeTimes(a: readonly number[], b: readonly number[]): number[] {
  const count = (xs: readonly number[]) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<number, number>());
  const ca = count(a);
  const cb = count(b);
  const out: number[] = [];
  for (const k of new Set([...ca.keys(), ...cb.keys()])) for (let i = 0; i < Math.max(ca.get(k) ?? 0, cb.get(k) ?? 0); i++) out.push(k);
  return out.sort((x, y) => x - y);
}

/** NFR-08 AC2: every wrong PIN answers after ≥ 1 s; once the instance has seen more than 100 in 60 min, every PIN
 *  check answers after ≥ 3 s (signed-in sessions are unaffected: they never reach a PIN check). */
export function pinDelayMs(instanceWrongTimes: readonly number[], nowMs: number, wrong: boolean): number {
  const busy = live(instanceWrongTimes, nowMs, LIMITS.wrongPinsPerInstance.windowMs).length > LIMITS.wrongPinsPerInstance.max;
  if (busy) return WRONG_PIN_DELAY_BUSY_MS;
  return wrong ? WRONG_PIN_DELAY_MS : 0;
}
