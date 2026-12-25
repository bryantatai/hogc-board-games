// Crew actions on flagged returns (SPEC US-CRW-02): look at the scale photos, then All good (the copy is
// borrowable again) or Pieces missing (the copy becomes Missing, with a StatusEvents row). Crew and IC only.
import type { BeforeWeight } from './api.ts';
import { beforeFields } from './before.ts';
import type { TelegramUser } from './initdata.ts';
import { cleanCg, loanIdFor } from './borrow.ts';
import { normaliseCode, uniquePrefix } from './codes.ts';
import { isJpegBase64 } from './returns.ts';
import type { CopyRow, CopyStatusCell, GameRow, LoanRow, MemberRow } from './rows.ts';
import { queued } from './messages.ts';
import { cleanLocation } from './places.ts';
import type { ScaleStore } from './scale.ts';
import { sgtDate, sgtIso } from './time.ts';
import { isAwaitingCrew, isOpenLoan, isVideoUrl, roleOf, type ReadDb, type WriteDb } from './views.ts';

export type ResolveOutcome = 'ok' | 'missing';

export const CMSG = {
  crewOnly: 'Crew only.',
  notWaiting: 'This return is no longer waiting for a check.',
  noPhoto: 'Photo not found.',
  notMissing: 'This copy is not Missing.',
  unknownCopy: "We don't know this sticker.",
  unknownGame: 'Unknown game.',
  noVideo: 'This game has no such video link.',
  needReason: 'Give a short reason.',
  badShelf: 'Shelf codes are 1–6 letters or numbers, e.g. B3.',
  isOut: 'This copy is out. Return it first.',
  notFree: 'This copy is not on the shelf.',
  badName: 'Type their name.',
  badCg: 'Type their CG, e.g. BE5.',
  badTitle: 'Type the game title.',
  duplicate: 'A game with this title already exists.',
  badCopies: 'Add 1 to 10 copies, each with a weight in grams.',
  badPhoto: 'Please take the photo again.',
} as const;

export type CrewOutcome<T> = { ok: true; data: T } | { ok: false; code: 'forbidden' | 'conflict' | 'not_found'; message: string };

export const isCrew = (db: ReadDb, user: TelegramUser) => roleOf(db.crew(), user.id) !== 'member';

const copyWeightText = (g: number | null) => (g === null ? 'blank' : `${g} g`);

/** The weight crew may keep after counting every piece: the last try's, when it isn't the crew weight already. */
export function newCrewWeight(db: ReadDb, copy: CopyRow, loanId: string): number | null {
  const last = db.attempts().filter((a) => a.loan_id === loanId).sort((a, b) => b.attempt - a.attempt)[0];
  if (!last || last.typed_g === null) return null;
  const g = Math.round(last.typed_g);
  return g > 0 && g !== copy.weight_g ? g : null;
}

export function resolveCheck(
  db: WriteDb,
  user: TelegramUser,
  loanId: string,
  outcome: ResolveOutcome,
  now: Date,
  /** With "ok": the crew counted every piece, so the weight just taken becomes the crew weight. */
  newWeight = false,
): CrewOutcome<{ loanId: string; outcome: ResolveOutcome }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const loan = db.loans().find((l) => l.loan_id === loanId);
  if (!loan) return { ok: false, code: 'not_found', message: CMSG.notWaiting };
  // Already resolved the same way (a repeated tap): answer the same.
  if (!isAwaitingCrew(loan)) {
    if (loan.resolved_at && loan.check_result === outcome) return { ok: true, data: { loanId, outcome } };
    return { ok: false, code: 'conflict', message: CMSG.notWaiting };
  }
  const at = sgtIso(now);
  const copy = db.copies().find((c) => c.code === loan.code);
  const before = copy?.status ?? 'Active';
  db.updateLoan(loanId, { check_result: outcome, resolved_by: user.id, resolved_at: at });
  db.queueMessage(queued(loanId, outcome === 'ok' ? 'crew_ok' : 'crew_missing', now));
  if (outcome === 'missing') {
    const reason = 'Pieces missing (return check)';
    // The box is here but incomplete: "not in use" (Inactive). "Missing" is only for a game that can't be found.
    db.updateCopy(loan.code, { status: 'Inactive', status_reason: reason, updated_at: at });
    db.addStatusEvent({ at, code: loan.code, from: before, to: 'Inactive', reason, by: user.id });
  }
  const grams = newWeight && outcome === 'ok' && copy ? newCrewWeight(db, copy, loanId) : null;
  if (copy && grams !== null) {
    const reason = `Crew weight ${copyWeightText(copy.weight_g)} → ${grams} g (return check)`;
    db.updateCopy(copy.code, { weight_g: grams, updated_at: at });
    db.addStatusEvent({ at, code: copy.code, from: before, to: before, reason, by: user.id });
  }
  return { ok: true, data: { loanId, outcome } };
}

/** A return photo, only when it belongs to a return attempt (never an arbitrary Drive file). */
export function crewPhoto(db: WriteDb, user: TelegramUser, fileId: string): CrewOutcome<{ base64: string }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  if (!fileId || !db.attempts().some((a) => a.photo_file_id === fileId)) return { ok: false, code: 'not_found', message: CMSG.noPhoto };
  return { ok: true, data: { base64: db.readPhoto(fileId) } };
}

/** Found it: a Missing copy goes back to Active (logged in StatusEvents). */
export function restoreCopy(db: WriteDb, user: TelegramUser, code: string, now: Date): CrewOutcome<{ code: string }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const copy = db.copies().find((c) => c.code === code.trim().toUpperCase());
  if (!copy) return { ok: false, code: 'not_found', message: CMSG.unknownCopy };
  if (copy.status === 'Active') return { ok: true, data: { code: copy.code } };
  if (copy.status !== 'Missing') return { ok: false, code: 'conflict', message: CMSG.notMissing };
  const at = sgtIso(now);
  const reason = 'Found (crew)';
  db.updateCopy(copy.code, { status: 'Active', status_reason: reason, updated_at: at });
  db.addStatusEvent({ at, code: copy.code, from: 'Missing', to: 'Active', reason, by: user.id });
  return { ok: true, data: { code: copy.code } };
}

/** Watched and OK: crew tick (or untick) a game's hook or how-to video. */
export function approveVideo(
  db: WriteDb,
  user: TelegramUser,
  gameId: string,
  which: 'hook' | 'howto',
  ok: boolean,
): CrewOutcome<{ gameId: string; which: 'hook' | 'howto'; ok: boolean }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const game = db.games().find((g) => g.game_id === gameId);
  if (!game) return { ok: false, code: 'not_found', message: CMSG.unknownGame };
  const url = which === 'hook' ? game.hook_url : game.howto_url;
  if (ok && !isVideoUrl(url)) return { ok: false, code: 'conflict', message: CMSG.noVideo };
  db.updateGame(gameId, which === 'hook' ? { hook_ok: ok } : { howto_ok: ok });
  return { ok: true, data: { gameId, which, ok } };
}

export const COPY_STATUSES: readonly CopyStatusCell[] = ['Active', 'Inactive', 'Missing'];

/** Set a copy Active / Inactive / Missing (reason needed unless Active), logged in StatusEvents. */
export function setCopyStatus(
  db: WriteDb,
  user: TelegramUser,
  rawCode: string,
  status: CopyStatusCell,
  rawReason: string,
  now: Date,
): CrewOutcome<{ code: string; status: CopyStatusCell }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const code = normaliseCode(rawCode);
  const copy = code ? db.copies().find((c) => c.code === code) : undefined;
  if (!copy) return { ok: false, code: 'not_found', message: CMSG.unknownCopy };
  const reason = rawReason.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (status !== 'Active' && !reason) return { ok: false, code: 'conflict', message: CMSG.needReason };
  if (copy.status === status) return { ok: true, data: { code: copy.code, status } };
  if (status !== 'Active' && db.loans().some((l) => isOpenLoan(l) && l.code === copy.code)) {
    return { ok: false, code: 'conflict', message: CMSG.isOut };
  }
  const at = sgtIso(now);
  const why = reason || 'Set Active (crew)';
  const before = copy.status;
  db.updateCopy(copy.code, { status, status_reason: why, updated_at: at });
  db.addStatusEvent({ at, code: copy.code, from: before, to: status, reason: why, by: user.id });
  return { ok: true, data: { code: copy.code, status } };
}

/** "b 3" → "B3". Letters, digits and - only, 1–6 characters. */
export function cleanShelf(raw: string): string | null {
  const s = raw.replace(/\s+/g, '').toUpperCase();
  return /^[A-Z0-9-]{1,6}$/.test(s) ? s : null;
}

export function setShelf(db: WriteDb, user: TelegramUser, rawCode: string, rawShelf: string, now: Date): CrewOutcome<{ code: string; shelf: string }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const code = normaliseCode(rawCode);
  const copy = code ? db.copies().find((c) => c.code === code) : undefined;
  if (!copy) return { ok: false, code: 'not_found', message: CMSG.unknownCopy };
  const shelf = cleanShelf(rawShelf);
  if (!shelf) return { ok: false, code: 'conflict', message: CMSG.badShelf };
  if (copy.shelf !== shelf) db.updateCopy(copy.code, { shelf, updated_at: sgtIso(now) });
  return { ok: true, data: { code: copy.code, shelf } };
}

export { cleanLocation, LOCATION_MAX } from './places.ts';

/** Where a box is kept ("Games Cart"): one line, at most 40 characters. "" clears it. */
export function setLocation(db: WriteDb, user: TelegramUser, rawCode: string, rawLocation: string, now: Date): CrewOutcome<{ code: string; location: string }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const code = normaliseCode(rawCode);
  const copy = code ? db.copies().find((c) => c.code === code) : undefined;
  if (!copy) return { ok: false, code: 'not_found', message: CMSG.unknownCopy };
  const location = cleanLocation(rawLocation);
  if (copy.location !== location) db.updateCopy(copy.code, { location, updated_at: sgtIso(now) });
  return { ok: true, data: { code: copy.code, location } };
}

/**
 * Crew lend a free copy to someone without Telegram (US-CRW-06): a Members row with a made-up id ("x-…", so no
 * message is ever sent) and a loan marked by_crew. Returning works like any other loan (scan → Return it for them).
 */
export function borrowFor(
  db: WriteDb,
  user: TelegramUser,
  requestId: string,
  payload: { code: string; name: string; cg: string; weight?: BeforeWeight },
  now: Date,
  scale: ScaleStore | null = null,
): CrewOutcome<{ loanId: string; code: string; name: string }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const repeat = db.loans().find((l) => l.request_id === requestId && l.by_crew);
  if (repeat) return { ok: true, data: { loanId: repeat.loan_id, code: repeat.code, name: db.members().find((m) => m.tg_id === repeat.tg_id)?.first_name ?? '' } };
  const code = normaliseCode(payload.code);
  const copy = code ? db.copies().find((c) => c.code === code) : undefined;
  if (!copy || copy.status === 'Inactive') return { ok: false, code: 'not_found', message: CMSG.unknownCopy };
  const name = payload.name.replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!name) return { ok: false, code: 'conflict', message: CMSG.badName };
  const cg = cleanCg(payload.cg);
  if (!cg) return { ok: false, code: 'conflict', message: CMSG.badCg };
  const busy = copy.status === 'Missing' || db.loans().some((l) => l.code === copy.code && (isOpenLoan(l) || isAwaitingCrew(l)));
  if (busy) return { ok: false, code: 'conflict', message: CMSG.notFree };
  const at = sgtIso(now);
  const tgId = `x-${requestId.replace(/^r-/, '').slice(0, 12)}`;
  const member: MemberRow = {
    tg_id: tgId, first_name: name, username: '', cg, consent_version: '', consent_at: '', write_access: 'none', created_at: at,
  };
  db.addMember(member);
  const weighed = beforeFields(scale, user, copy.code, payload.weight, 'crew');
  const loan: LoanRow = {
    ...weighed, member_after_g: null,
    loan_id: loanIdFor(requestId), code: copy.code, tg_id: tgId, borrowed_at: at, due_on: sgtDate(now), returned_at: '',
    returned_by: '', check_result: '', flagged_at: '', resolved_by: '', resolved_at: '', by_crew: true, request_id: requestId,
  };
  db.addLoan(loan);
  if (weighed.member_before_g) db.noteMemberWeight(copy.code, weighed.member_before_g);
  return { ok: true, data: { loanId: loan.loan_id, code: copy.code, name } };
}

export const MOODS = ['fast', 'party', 'brainy', 'liars', 'talk', 'mystery'] as const;

export interface NewGame {
  title: string;
  players: string;
  minutes: string;
  mood: string;
  pitch: string;
  copies: { shelf: string; weightG: number; location?: string }[];
}

const short = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);

/** Add a game and its copies (codes made here: game id from the title, then -A, -B, …). */
export function addGame(db: WriteDb, user: TelegramUser, g: NewGame, now: Date): CrewOutcome<{ gameId: string; codes: string[] }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const title = short(g.title, 60);
  if (!title) return { ok: false, code: 'conflict', message: CMSG.badTitle };
  const existing = db.games().find((x) => x.title.toLowerCase() === title.toLowerCase());
  if (existing) {
    // A repeated tap after a lost reply: answer with what is already there.
    const codes = db.copies().filter((c) => c.game_id === existing.game_id).map((c) => c.code);
    if (codes.length === g.copies.length) return { ok: true, data: { gameId: existing.game_id, codes } };
    return { ok: false, code: 'conflict', message: CMSG.duplicate };
  }
  const okCopies = g.copies.length >= 1 && g.copies.length <= 10 && g.copies.every((c) => Number.isFinite(c.weightG) && c.weightG > 0 && c.weightG <= 20_000);
  if (!okCopies) return { ok: false, code: 'conflict', message: CMSG.badCopies };
  const gameId = uniquePrefix(title, new Set(db.games().map((x) => x.game_id)));
  const at = sgtIso(now);
  const game: GameRow = {
    game_id: gameId, title, players: short(g.players, 12), minutes: short(g.minutes, 12),
    mood: (MOODS as readonly string[]).includes(g.mood) ? g.mood : '', pitch: short(g.pitch, 200), loans_rank: null,
    hook_url: '', hook_title: '', hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true,
  };
  const copies: CopyRow[] = g.copies.map((c, i) => ({
    code: `${gameId}-${String.fromCharCode(65 + i)}`, game_id: gameId, set_letter: String.fromCharCode(65 + i),
    shelf: cleanShelf(c.shelf) ?? '?', weight_g: Math.round(c.weightG), tolerance_g: null, status: 'Active', status_reason: 'Added (crew)', updated_at: at,
    location: cleanLocation(c.location ?? ''),
  }));
  db.addGame(game);
  db.addCopies(copies);
  return { ok: true, data: { gameId, codes: copies.map((c) => c.code) } };
}

/** Crew photo of a game's box: saved privately, then shown instead of the publisher cover. */
export function setBoxPhoto(db: WriteDb, user: TelegramUser, gameId: string, photo: string): CrewOutcome<{ gameId: string }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const game = db.games().find((x) => x.game_id === gameId.toUpperCase());
  if (!game) return { ok: false, code: 'not_found', message: CMSG.unknownGame };
  if (!isJpegBase64(photo)) return { ok: false, code: 'conflict', message: CMSG.badPhoto };
  const fileId = db.savePhoto(photo, `box-${game.game_id}.jpg`);
  db.updateGame(game.game_id, { box_photo_file_id: fileId });
  return { ok: true, data: { gameId: game.game_id } };
}

/** Crew record a copy's weight after weighing the full box (grams). */
export function setWeight(db: WriteDb, user: TelegramUser, rawCode: string, weightG: number, now: Date): CrewOutcome<{ code: string; weightG: number }> {
  if (!isCrew(db, user)) return { ok: false, code: 'forbidden', message: CMSG.crewOnly };
  const code = normaliseCode(rawCode);
  const copy = code ? db.copies().find((c) => c.code === code) : undefined;
  if (!copy) return { ok: false, code: 'not_found', message: CMSG.unknownCopy };
  if (!Number.isFinite(weightG) || weightG <= 0 || weightG > 20_000) return { ok: false, code: 'conflict', message: CMSG.badCopies };
  const g = Math.round(weightG);
  if (copy.weight_g !== g) db.updateCopy(copy.code, { weight_g: g, updated_at: sgtIso(now) });
  return { ok: true, data: { code: copy.code, weightG: g } };
}
