// Weighing at borrowing (PO, 25 Dec 2026): the member weighs each box before taking it, and the return is compared
// with that "before" weight, so a complete game is not flagged because the crew weight in the Sheet is out of date.
// The crew weight (Copies.weight_g) is never changed by a member's weighing. Members never see a weight, and never
// hear more than "weigh it again" once per game: a second try is always accepted, so tries can't be used to guess
// the crew weight. Crew see a before weight that was off.
import type { BeforePayload, BeforeResult, BeforeWeight } from './api.ts';
import { normaliseCode } from './codes.ts';
import type { TelegramUser } from './initdata.ts';
import type { CopyRow, LoanRow } from './rows.ts';
import { MAX_SCALE_G, WEIGH_WAIT_MS, modeIsOnFor, plateNow, type ScaleStore } from './scale.ts';
import { isOpenLoan, setting, type ReadDb } from './views.ts';

/** How far a weight may be from the crew weight before crew are told, when the before and after weights agree. */
export const DEFAULT_SHEET_TOLERANCE_G = 20;
/** A weighing before borrowing counts this long (three games, a queue at the scale, the welcome screen). */
export const BEFORE_MS = 55 * 60_000;

export const BMSG = {
  unknown: "We don't know this sticker.",
  taken: 'Just taken. Try another copy.',
  badWeight: 'Type the number on the scale, in grams.',
  emptyScale: 'Put the game on the scale, then tap Weigh now.',
  swapBox: 'Take the other game off, then put this one on.',
} as const;

/** Who weighs before borrowing (Settings borrow_weigh): "on" everyone, "crew" crew only (to try it out), else nobody. */
export function weighBorrowFor(db: ReadDb, role: 'member' | 'crew' | 'ic'): boolean {
  return modeIsOnFor(setting(db, 'borrow_weigh'), role);
}

/** Settings tolerance_sheet_g, else 20 g; never tighter than the copy's own tolerance. */
export function sheetToleranceFor(db: ReadDb, copy: Pick<CopyRow, 'tolerance_g'>): number {
  const raw = setting(db, 'tolerance_sheet_g');
  const n = Number(raw);
  return Math.max(raw !== '' && Number.isFinite(n) && n >= 0 ? n : DEFAULT_SHEET_TOLERANCE_G, copy.tolerance_g ?? 0);
}

/** Too far from the crew weight. A box crew never weighed can't be far off. */
export function farFromSheet(db: ReadDb, copy: CopyRow, grams: number): boolean {
  return copy.weight_g !== null && Math.abs(grams - copy.weight_g) > sheetToleranceFor(db, copy);
}

export type BeforeOutcome = { ok: true; data: BeforeResult } | { ok: false; code: 'not_found' | 'conflict' | 'invalid'; message: string };

/**
 * One weighing before borrowing: a typed weight, or the steady weight on the connected scale (kept under a new id).
 * `others`: the weighings of the games already in the bag. The scale must have been emptied since, so the same box
 * can't stand in for the next one.
 */
export function weighBefore(db: ReadDb, scale: ScaleStore | null, user: TelegramUser, payload: BeforePayload, weighId: string): BeforeOutcome {
  const code = normaliseCode(payload.code);
  const copy = code ? db.copies().find((c) => c.code === code) : undefined;
  if (!copy) return { ok: false, code: 'not_found', message: BMSG.unknown };
  if (db.liveLoans().some((l) => l.code === copy.code && isOpenLoan(l))) return { ok: false, code: 'conflict', message: BMSG.taken };

  let grams: number;
  let result: BeforeResult = { weighId: '', scale: 'ok', check: 'ok' };
  if (payload.typedG !== undefined) {
    if (!Number.isInteger(payload.typedG) || payload.typedG <= 0 || payload.typedG > MAX_SCALE_G) return { ok: false, code: 'invalid', message: BMSG.badWeight };
    grams = payload.typedG;
  } else {
    if (!scale) return { ok: true, data: { weighId: '', scale: 'offline', check: 'ok' } };
    const used = new Set((payload.others ?? []).map((id) => scale.capture(id)?.placement).filter(Boolean));
    const start = scale.now();
    let plate = plateNow(scale.state(), start);
    const waiting = () => plate.kind === 'empty' || (plate.kind === 'placed' && used.has(plate.placement));
    while (waiting() && scale.now() - start < WEIGH_WAIT_MS) {
      scale.pause(1000);
      plate = plateNow(scale.state(), scale.now());
    }
    if (plate.kind === 'offline') return { ok: true, data: { weighId: '', scale: 'offline', check: 'ok' } };
    if (plate.kind === 'empty') return { ok: false, code: 'invalid', message: BMSG.emptyScale };
    if (waiting()) return { ok: false, code: 'invalid', message: BMSG.swapBox };
    grams = plate.grams;
    scale.putCapture({ weighId, code: copy.code, loanId: '', tgId: user.id, grams, placement: plate.placement, at: scale.now() });
    result = { weighId, scale: 'ok', check: 'ok' };
  }
  // Counted on the server, right or wrong: only the first answer for this game says whether it looked off.
  const firstTry = scale ? scale.countTry(`${user.id}:${copy.code}`) === 1 : false;
  if (firstTry && farFromSheet(db, copy, grams)) return { ok: true, data: { weighId: '', scale: 'ok', check: 'retry' } };
  return { ok: true, data: result };
}

/** The before weight a borrow brings along, as the Loans tab keeps it. No usable weight never stops a borrow. */
export function beforeFields(
  scale: ScaleStore | null,
  user: TelegramUser,
  code: string,
  w: BeforeWeight | undefined,
  who: 'member' | 'crew',
): Pick<LoanRow, 'member_before_g' | 'before_by'> {
  if (!w) return { member_before_g: null, before_by: '' };
  if (w.typedG !== undefined) return { member_before_g: w.typedG, before_by: `${who}: typed` };
  const cap = w.weighId ? (scale?.capture(w.weighId) ?? null) : null;
  if (cap && cap.grams !== null && cap.code === code && cap.tgId === user.id && scale!.now() - cap.at <= BEFORE_MS) {
    return { member_before_g: cap.grams, before_by: `${who}: scale` };
  }
  return { member_before_g: null, before_by: w.skipped ? `${who}: not weighed` : '' };
}

export const parseBeforeWeight = (v: unknown): BeforeWeight | null => {
  if (typeof v !== 'object' || v === null) return null;
  const w = v as Record<string, unknown>;
  if (typeof w.code !== 'string' || w.code.length > 40) return null;
  if (w.typedG !== undefined) return typeof w.typedG === 'number' && Number.isInteger(w.typedG) && w.typedG > 0 && w.typedG <= MAX_SCALE_G ? { code: w.code, typedG: w.typedG } : null;
  if (w.weighId !== undefined) return typeof w.weighId === 'string' && w.weighId.length <= 40 ? { code: w.code, weighId: w.weighId } : null;
  return w.skipped === true ? { code: w.code, skipped: true } : null;
};
