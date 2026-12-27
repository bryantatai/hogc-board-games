// Who has crew access (Dashboard → Settings; ICs only). PO, 27 Dec 2026: an IC adds someone who already uses the app,
// or sends an invite link to someone who doesn't. An open invite is a Crew row whose tg_id is "invite-<expiry>-<secret>",
// which never matches a person. When the link is opened in Telegram, that row gets the person's own Telegram id (from
// their signed launch data), so a link works once. Taking an invite back or removing someone unticks `active`.
import { telegramStartLink } from './constants.ts';
import type { TelegramUser } from './initdata.ts';
import type { CrewRow } from './rows.ts';
import { sgtIso } from './time.ts';
import { roleOf, type ReadDb, type WriteDb } from './views.ts';

/** start_param prefix of a crew invite. */
export const JOIN_START_PREFIX = 'j_';
export const INVITE_DAYS = 7;
const INVITE_ID = /^invite-([0-9a-z]{6,9})-([a-z2-7]{20})$/;

export const TEAM_MSG = {
  icOnly: 'Only a Helpdesk IC can do this.',
  badName: 'Type their name.',
  notMember: 'They are not in the Members tab. Send them an invite link.',
  already: 'They are already crew.',
  gone: 'Not on the crew list any more.',
  notIc: 'ICs are changed in the Google Sheet (Crew tab).',
  badInvite: 'This link was already used, taken back or has expired. Ask the Helpdesk IC for a new one.',
} as const;

export interface TeamPerson {
  id: string;
  name: string;
  role: 'ic' | 'crew';
  me: boolean;
}
export interface TeamInvite {
  id: string;
  name: string;
  url: string;
  /** Last day it works, "YYYY-MM-DD". */
  until: string;
}
export interface Team {
  crew: TeamPerson[];
  invites: TeamInvite[];
  /** People who use the app and are not crew yet. */
  others: { id: string; name: string; cg: string }[];
}

type Outcome<T> = { ok: true; data: T } | { ok: false; code: 'forbidden' | 'conflict' | 'not_found' | 'invalid'; message: string };
const no = (code: 'forbidden' | 'conflict' | 'not_found' | 'invalid', message: string) => ({ ok: false, code, message }) as const;

/** The end of an invite in epoch ms, or null when `id` is not an invite. */
export function inviteEnds(id: string): number | null {
  const m = INVITE_ID.exec(id);
  return m ? parseInt(m[1]!, 36) * 1000 : null;
}

/** "j_mabc12-…" → the invite's id, or null. */
export function inviteFromStartParam(startParam: string): string | null {
  if (!startParam.startsWith(JOIN_START_PREFIX)) return null;
  const id = `invite-${startParam.slice(JOIN_START_PREFIX.length)}`;
  return inviteEnds(id) === null ? null : id;
}

const cleanName = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 40);
const isIc = (db: ReadDb, user: TelegramUser) => roleOf(db.crew(), user.id) === 'ic';

function inviteView(c: CrewRow): TeamInvite {
  const ends = inviteEnds(c.tg_id)!;
  return { id: c.tg_id, name: c.name, url: telegramStartLink(JOIN_START_PREFIX + c.tg_id.slice('invite-'.length)), until: sgtIso(new Date(ends)).slice(0, 10) };
}

export function teamView(db: ReadDb, user: TelegramUser, now: Date): Outcome<Team> {
  if (!isIc(db, user)) return no('forbidden', TEAM_MSG.icOnly);
  const rows = db.crew();
  const crew: TeamPerson[] = [];
  for (const id of new Set(rows.map((r) => r.tg_id))) {
    const role = roleOf(rows, id);
    if (!id || role === 'member' || inviteEnds(id) !== null) continue;
    const name = rows.find((r) => r.tg_id === id && r.active)!.name || db.members().find((m) => m.tg_id === id)?.first_name || '—';
    crew.push({ id, name, role, me: id === user.id });
  }
  crew.sort((a, b) => Number(b.role === 'ic') - Number(a.role === 'ic') || a.name.localeCompare(b.name));
  const invites = rows.filter((r) => r.active && (inviteEnds(r.tg_id) ?? 0) > now.getTime()).map(inviteView);
  const others = db
    .members()
    .filter((m) => /^\d+$/.test(m.tg_id) && roleOf(rows, m.tg_id) === 'member')
    .map((m) => ({ id: m.tg_id, name: m.first_name || '—', cg: m.cg }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, data: { crew, invites, others } };
}

/** The secret in the link is the request's own 100 random bits, so a repeated tap gives the same link. */
export function inviteCrew(db: WriteDb, user: TelegramUser, requestId: string, rawName: string, now: Date): Outcome<TeamInvite> {
  if (!isIc(db, user)) return no('forbidden', TEAM_MSG.icOnly);
  const name = cleanName(rawName);
  if (!name) return no('invalid', TEAM_MSG.badName);
  const secret = requestId.replace(/^r-/, '');
  const repeat = db.crew().find((c) => c.tg_id.startsWith('invite-') && c.tg_id.endsWith(`-${secret}`));
  if (repeat) return { ok: true, data: inviteView(repeat) };
  const ends = Math.floor(now.getTime() / 1000) + INVITE_DAYS * 86_400;
  const row: CrewRow = { tg_id: `invite-${ends.toString(36)}-${secret}`, name, role: 'crew', active: true };
  db.addCrew(row);
  return { ok: true, data: inviteView(row) };
}

/** Gives crew access to `id`: their old row again if they were crew before, else `row` (or a new one). */
function grant(db: WriteDb, id: string, name: string, inviteId?: string): void {
  const before = db.crew().some((c) => c.tg_id === id);
  if (before) {
    db.updateCrew(id, { name, role: 'crew', active: true });
    if (inviteId) db.updateCrew(inviteId, { active: false });
  } else if (inviteId) db.updateCrew(inviteId, { tg_id: id, name });
  else db.addCrew({ tg_id: id, name, role: 'crew', active: true });
}

export function addCrewMember(db: WriteDb, user: TelegramUser, id: string): Outcome<{ id: string; name: string }> {
  if (!isIc(db, user)) return no('forbidden', TEAM_MSG.icOnly);
  const m = db.members().find((x) => x.tg_id === id && /^\d+$/.test(id));
  if (!m) return no('not_found', TEAM_MSG.notMember);
  const name = cleanName(m.first_name) || '—';
  if (roleOf(db.crew(), id) === 'member') grant(db, id, name);
  return { ok: true, data: { id, name } };
}

/** Removes a crew member, or takes an invite back. ICs are only changed in the Sheet, so nobody can lock everyone out. */
export function removeCrew(db: WriteDb, user: TelegramUser, id: string): Outcome<{ id: string }> {
  if (!isIc(db, user)) return no('forbidden', TEAM_MSG.icOnly);
  const rows = db.crew().filter((c) => c.tg_id === id);
  if (rows.length === 0) return no('not_found', TEAM_MSG.gone);
  if (rows.some((c) => c.active && c.role === 'ic')) return no('conflict', TEAM_MSG.notIc);
  if (rows.some((c) => c.active)) db.updateCrew(id, { active: false });
  return { ok: true, data: { id } };
}

/** The person who opened an invite link taps Join. Their id comes from Telegram's signature, never from the link. */
export function joinCrew(db: WriteDb, user: TelegramUser, inviteId: string, now: Date): Outcome<{ already: boolean }> {
  if (roleOf(db.crew(), user.id) !== 'member') return { ok: true, data: { already: true } };
  const ends = inviteEnds(inviteId);
  const row = db.crew().find((c) => c.tg_id === inviteId && c.active);
  if (ends === null || !row || ends <= now.getTime()) return no('conflict', TEAM_MSG.badInvite);
  // The IC sees who really joined when it isn't the name they typed.
  const own = cleanName(user.firstName);
  const same = !own || own.toLowerCase() === row.name.toLowerCase();
  grant(db, user.id, same ? row.name : `${row.name} (${own})`, inviteId);
  return { ok: true, data: { already: false } };
}
