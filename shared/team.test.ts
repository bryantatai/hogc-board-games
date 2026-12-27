import { describe, expect, it } from 'vitest';
import type { TelegramUser } from './initdata.ts';
import type { CrewRow, MemberRow } from './rows.ts';
import { addCrewMember, inviteCrew, inviteFromStartParam, joinCrew, removeCrew, teamView, TEAM_MSG } from './team.ts';
import { memoryDb, roleOf } from './views.ts';

const NOW = new Date('2026-12-27T04:00:00Z');
const LATER = new Date('2027-01-03T04:00:01Z');
const RID = `r-${'a2'.repeat(10)}`;
const user = (id: string, firstName = ''): TelegramUser => ({ id, firstName, lastName: '', username: '', languageCode: '', allowsWriteToPm: false });
const member = (tg_id: string, first_name: string): MemberRow => ({ tg_id, first_name, username: '', cg: 'BE5', consent_version: '1', consent_at: '', write_access: '', created_at: '' });
const IC = user('8');
const setup = () => {
  const crew: CrewRow[] = [
    { tg_id: '8', name: 'Boss', role: 'ic', active: true },
    { tg_id: '9', name: 'Grace', role: 'crew', active: true },
    { tg_id: '5', name: 'Old', role: 'crew', active: false },
  ];
  const db = memoryDb({ games: [], copies: [], members: [member('1', 'Jia Hui'), member('5', 'Old'), member('9', 'Grace'), member('x-abc', 'Guest')], loans: [], attempts: [], crew, settings: [] });
  return { db, crew };
};
const invite = (db: ReturnType<typeof setup>['db'], name = 'Sarah', rid = RID) => {
  const r = inviteCrew(db, IC, rid, name, NOW);
  if (!r.ok) throw new Error(r.message);
  return r.data;
};
const team = (db: ReturnType<typeof setup>['db'], now = NOW) => {
  const r = teamView(db, IC, now);
  if (!r.ok) throw new Error(r.message);
  return r.data;
};

describe('crew settings', () => {
  it('is for ICs only, whatever is asked', () => {
    const { db, crew } = setup();
    const before = JSON.stringify(crew);
    for (const u of [user('9'), user('5'), user('1'), user('77')]) {
      expect(teamView(db, u, NOW)).toMatchObject({ ok: false, code: 'forbidden' });
      expect(inviteCrew(db, u, RID, 'Me', NOW)).toMatchObject({ ok: false, code: 'forbidden' });
      expect(addCrewMember(db, u, '1')).toMatchObject({ ok: false, code: 'forbidden' });
      expect(removeCrew(db, u, '9')).toMatchObject({ ok: false, code: 'forbidden' });
    }
    expect(JSON.stringify(crew)).toBe(before);
  });

  it('lists crew, and people with a Telegram account who are not crew', () => {
    const t = team(setup().db);
    expect(t.crew.map((c) => [c.name, c.role, c.me])).toEqual([['Boss', 'ic', true], ['Grace', 'crew', false]]);
    expect(t.others.map((o) => o.name)).toEqual(['Jia Hui', 'Old']);
    expect(t.invites).toEqual([]);
  });

  it('adds someone who uses the app; someone removed before gets their old row back', () => {
    const { db, crew } = setup();
    expect(addCrewMember(db, IC, '1')).toEqual({ ok: true, data: { id: '1', name: 'Jia Hui' } });
    expect(addCrewMember(db, IC, '1').ok).toBe(true);
    expect(addCrewMember(db, IC, '5').ok).toBe(true);
    expect(crew).toHaveLength(4);
    expect(roleOf(crew, '1')).toBe('crew');
    expect(roleOf(crew, '5')).toBe('crew');
    for (const id of ['77', 'x-abc', '']) expect(addCrewMember(db, IC, id)).toMatchObject({ ok: false, code: 'not_found' });
  });

  it('adding an IC again never makes them ordinary crew', () => {
    const { db, crew } = setup();
    (db.members() as MemberRow[]).push(member('8', 'Boss'));
    addCrewMember(db, IC, '8');
    expect(roleOf(crew, '8')).toBe('ic');
  });

  it('removes crew, never an IC', () => {
    const { db, crew } = setup();
    expect(removeCrew(db, IC, '9').ok).toBe(true);
    expect(roleOf(crew, '9')).toBe('member');
    expect(removeCrew(db, IC, '8')).toMatchObject({ ok: false, code: 'conflict' });
    expect(removeCrew(db, IC, 'nobody')).toMatchObject({ ok: false, code: 'not_found' });
  });
});

describe('invite link', () => {
  it('opens the app, and the same tap repeated gives the same link', () => {
    const { db, crew } = setup();
    const i = invite(db, '  Sarah   Tan ');
    expect(i).toMatchObject({ name: 'Sarah Tan', until: '2027-01-03' });
    const start = new URL(i.url).searchParams.get('startapp')!;
    // Telegram allows only these characters, up to 64 (512 for startapp).
    expect(start).toMatch(/^[\w-]{1,64}$/);
    expect(inviteFromStartParam(start)).toBe(i.id);
    expect(invite(db)).toEqual(i);
    expect(crew).toHaveLength(4);
    expect(team(db).invites).toEqual([i]);
    expect(team(db).crew).toHaveLength(2);
    expect(inviteCrew(db, IC, RID, '   ', NOW)).toMatchObject({ ok: false, code: 'invalid' });
  });

  it('works once, for whoever opens it first, with their own Telegram id', () => {
    const { db, crew } = setup();
    const i = invite(db);
    expect(joinCrew(db, user('42', 'sarah'), i.id, NOW)).toEqual({ ok: true, data: { already: false } });
    expect(crew).toHaveLength(4);
    expect(crew[3]).toEqual({ tg_id: '42', name: 'Sarah', role: 'crew', active: true });
    expect(joinCrew(db, user('42'), i.id, NOW)).toEqual({ ok: true, data: { already: true } });
    expect(joinCrew(db, user('43'), i.id, NOW)).toEqual({ ok: false, code: 'conflict', message: TEAM_MSG.badInvite });
    expect(team(db).invites).toEqual([]);
  });

  it("shows the IC who joined when it isn't the name they typed", () => {
    const { db } = setup();
    joinCrew(db, user('42', 'Mallory'), invite(db).id, NOW);
    expect(team(db).crew.map((c) => c.name)).toContain('Sarah (Mallory)');
  });

  it('former crew come back on their old row, and the link is used up', () => {
    const { db, crew } = setup();
    const i = invite(db, 'Old');
    expect(joinCrew(db, user('5', 'Old'), i.id, NOW).ok).toBe(true);
    expect(crew.filter((c) => c.tg_id === '5')).toHaveLength(1);
    expect(roleOf(crew, '5')).toBe('crew');
    expect(joinCrew(db, user('43'), i.id, NOW).ok).toBe(false);
  });

  it('crew who open one keep their role and leave it unused', () => {
    const { db, crew } = setup();
    const i = invite(db);
    expect(joinCrew(db, IC, i.id, NOW)).toEqual({ ok: true, data: { already: true } });
    expect(roleOf(crew, '8')).toBe('ic');
    expect(team(db).invites).toHaveLength(1);
  });

  it('refuses one that expired, was taken back, or is made up; and nobody gets in with a person’s id', () => {
    const { db, crew } = setup();
    const i = invite(db);
    expect(joinCrew(db, user('42'), i.id, LATER).ok).toBe(false);
    expect(team(db, LATER).invites).toEqual([]);
    expect(removeCrew(db, IC, i.id).ok).toBe(true);
    expect(joinCrew(db, user('42'), i.id, NOW).ok).toBe(false);
    for (const id of ['9', '8', '', 'invite-zik0zj-' + 'b'.repeat(20)]) expect(joinCrew(db, user('42'), id, NOW).ok).toBe(false);
    expect(roleOf(crew, '42')).toBe('member');
    // The invite's own id never counts as a person signing in through Telegram.
    for (const p of ['', 'j_', 'j_x', 'c_CDN-B', 'j_zik0zj-SHORT']) expect(inviteFromStartParam(p)).toBeNull();
  });
});
