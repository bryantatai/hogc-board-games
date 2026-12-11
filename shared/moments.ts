// Moments: a photo + a short caption from people playing ("Having fun with Codenames!"). Posted by members who have
// that game out (or had it in the last 2 days), shown on the game's page only after crew approve it (PO, 1 Dec:
// photos may show youths). Members see the poster's initials only. Photos are served through the API, never shared.
import type { TelegramUser } from './initdata.ts';
import { isJpegBase64 } from './returns.ts';
import { sgtIso } from './time.ts';
import { initials, isOpenLoan, roleOf, type ReadDb, type WriteDb } from './views.ts';

export interface MomentRow {
  moment_id: string;
  game_id: string;
  code: string;
  tg_id: string;
  caption: string;
  photo_file_id: string;
  /** pending · approved · hidden */
  status: string;
  at: string;
  reviewed_by: string;
  reviewed_at: string;
  request_id: string;
}

export interface MomentView {
  id: string;
  caption: string;
  by: string;
  at: string;
}

export interface PendingMoment extends MomentView {
  title: string;
  code: string;
  name: string;
}

export const CAPTION_MAX = 80;
export const RECENT_DAYS = 2;
export const PER_DAY = 5;

export const MOMSG = {
  notMember: 'Borrow a game first, then share a moment.',
  notYours: 'Share a moment for a game you have out (or just returned).',
  badCaption: 'Write a short caption (up to 80 characters).',
  badPhoto: 'Please take the photo again.',
  consent: 'Tick that everyone in the photo is OK with sharing it.',
  tooMany: 'That is a lot of moments today. Try again tomorrow!',
  crewOnly: 'Crew only.',
  unknown: 'Moment not found.',
  badRequest: 'Bad request.',
} as const;

type Out<T> = { ok: true; data: T } | { ok: false; code: 'forbidden' | 'invalid' | 'not_found' | 'conflict'; message: string };

const isCrew = (db: ReadDb, tgId: string) => roleOf(db.crew(), tgId) !== 'member';

export function cleanCaption(raw: string): string | null {
  const s = raw.replace(/\s+/g, ' ').trim();
  return s.length > 0 && s.length <= CAPTION_MAX ? s : null;
}

export function postMoment(
  db: WriteDb,
  user: TelegramUser,
  requestId: string,
  payload: { code: string; caption: string; photo: string; consent: boolean },
  now: Date,
): Out<{ id: string; status: string }> {
  const repeat = db.moments().find((m) => m.request_id === requestId && m.tg_id === user.id);
  if (repeat) return { ok: true, data: { id: repeat.moment_id, status: repeat.status } };
  // The moment id comes from the request id, and moment ids are shown to everyone: never reuse someone else's.
  if (db.moments().some((m) => m.request_id === requestId)) return { ok: false, code: 'invalid', message: MOMSG.badRequest };
  if (!db.members().some((m) => m.tg_id === user.id)) return { ok: false, code: 'forbidden', message: MOMSG.notMember };
  const code = payload.code.trim().toUpperCase();
  const copy = db.copies().find((c) => c.code === code);
  const since = sgtIso(new Date(now.getTime() - RECENT_DAYS * 86_400_000));
  const mine = db
    .loans()
    .some((l) => l.code === code && l.tg_id === user.id && (isOpenLoan(l) || (l.returned_at !== '' && l.returned_at >= since)));
  if (!copy || !mine) return { ok: false, code: 'forbidden', message: MOMSG.notYours };
  const caption = cleanCaption(payload.caption);
  if (!caption) return { ok: false, code: 'invalid', message: MOMSG.badCaption };
  if (payload.consent !== true) return { ok: false, code: 'invalid', message: MOMSG.consent };
  if (!isJpegBase64(payload.photo)) return { ok: false, code: 'invalid', message: MOMSG.badPhoto };
  const today = sgtIso(now).slice(0, 10);
  if (db.moments().filter((m) => m.tg_id === user.id && m.at.startsWith(today)).length >= PER_DAY) {
    return { ok: false, code: 'conflict', message: MOMSG.tooMany };
  }
  const id = `M-${requestId.replace(/^r-/, '')}`;
  const photoId = db.savePhoto(payload.photo, `${id}.jpg`);
  db.addMoment({
    moment_id: id, game_id: copy.game_id, code, tg_id: user.id, caption, photo_file_id: photoId, status: 'pending',
    at: sgtIso(now), reviewed_by: '', reviewed_at: '', request_id: requestId,
  });
  return { ok: true, data: { id, status: 'pending' } };
}

const view = (db: ReadDb, m: MomentRow): MomentView => ({
  id: m.moment_id,
  caption: m.caption,
  by: initials(db.members().find((x) => x.tg_id === m.tg_id)?.first_name ?? ''),
  at: m.at,
});

/** Approved moments for a game, newest first. */
export function momentsFor(db: ReadDb, gameId: string): MomentView[] {
  return db
    .moments()
    .filter((m) => m.game_id === gameId && m.status === 'approved')
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 30)
    .map((m) => view(db, m));
}

/** Waiting for crew, oldest first (crew see the poster's first name). */
export function pendingMoments(db: ReadDb): PendingMoment[] {
  const titles = new Map(db.games().map((g) => [g.game_id, g.title]));
  return db
    .moments()
    .filter((m) => m.status === 'pending')
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((m) => ({ ...view(db, m), title: titles.get(m.game_id) ?? m.game_id, code: m.code, name: db.members().find((x) => x.tg_id === m.tg_id)?.first_name ?? '' }));
}

/** A moment's photo: anyone signed in for approved ones; crew for any (to review). */
export function momentPhoto(db: WriteDb, user: TelegramUser, id: string): Out<{ base64: string }> {
  const m = db.moments().find((x) => x.moment_id === id);
  if (!m || m.status === 'hidden' || !m.photo_file_id) return { ok: false, code: 'not_found', message: MOMSG.unknown };
  if (m.status !== 'approved' && !isCrew(db, user.id) && m.tg_id !== user.id) return { ok: false, code: 'not_found', message: MOMSG.unknown };
  return { ok: true, data: { base64: db.readPhoto(m.photo_file_id) } };
}

export function reviewMoment(db: WriteDb, user: TelegramUser, id: string, decision: 'approve' | 'hide', now: Date): Out<{ id: string; status: string }> {
  if (!isCrew(db, user.id)) return { ok: false, code: 'forbidden', message: MOMSG.crewOnly };
  const m = db.moments().find((x) => x.moment_id === id);
  if (!m) return { ok: false, code: 'not_found', message: MOMSG.unknown };
  const status = decision === 'approve' ? 'approved' : 'hidden';
  if (m.status !== status) db.updateMoment(id, { status, reviewed_by: user.id, reviewed_at: sgtIso(now) });
  return { ok: true, data: { id, status } };
}
