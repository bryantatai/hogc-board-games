// One dispatcher for every API action. The Apps Script backend and the Mini App's mock API both call it,
// so the mock behaves like the real thing. Authentication is passed in: the backend checks the initData hash;
// the mock reads the user without checking.
import type { BeforeWeight, ActionMap, ActionName, ApiErr, ApiResponse, ErrorCode, ScaleView } from './api.ts';
import { MOST_AT_ONCE, borrow, borrowMany, recordWriteAccess } from './borrow.ts';
import { parseBeforeWeight, weighBefore } from './before.ts';
import { browseView } from './browse.ts';
import { setWeight, addGame, approveVideo, borrowFor, crewPhoto, resolveCheck, restoreCopy, setBoxPhoto, setCopyStatus, setLocation, setShelf } from './crew.ts';
import { contactBorrower, type UsernameLookup } from './contact.ts';
import { dashboardView } from './dashboard.ts';
import { historyView, parseHistoryQuery } from './history.ts';
import { momentPhoto, momentsFor, postMoment, reviewMoment } from './moments.ts';
import { returnCopy, returnUnweighed, weighNow } from './returns.ts';
import { WEAK_SIGNAL_DBM, isOnline, scaleReturnsFor, zeroView, type ScaleStore } from './scale.ts';
import { addCrewMember, inviteCrew, joinCrew, removeCrew, teamView } from './team.ts';
import type { TelegramUser } from './initdata.ts';
import { MAX_AGE_READ_S, MAX_AGE_WRITE_S } from './initdata.ts';
import { isRequestId } from './request-id.ts';
import { copyView, roleOf, sessionView, type ReadDb, type WriteDb } from './views.ts';

/** Throw this from an action to answer {ok:false, code, message}. */
export class ActionError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface ActionContext {
  db: WriteDb;
  user: TelegramUser;
  requestId: string;
  now: Date;
  /** The connected scale's readings (null: no scale set up). */
  scale: ScaleStore | null;
  changes: ChangeLog | null;
  /** Asks Telegram for a member's username (crew "Message"). */
  usernameOf: UsernameLookup;
}

/** A stamp that moves on after every successful write, so an open crew dashboard knows to reload. */
export interface ChangeLog {
  stamp(): string;
  bump(): void;
}

interface ActionDef<P, D> {
  /** read: initData may be up to 24 h old · write: up to 1 h, and the handler takes the script lock. */
  access: 'read' | 'write';
  parse(payload: unknown): P | null;
  run(ctx: ActionContext, payload: P): D;
}

type ActionTable = { [K in ActionName]: ActionDef<ActionMap[K]['payload'], ActionMap[K]['data']> };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const ACTIONS: ActionTable = {
  session: {
    access: 'read',
    parse: () => ({}),
    run: ({ db, user }) => sessionView(db, user.id),
  },
  'loan.weigh': {
    // A read: it waits a few seconds for the plate to settle and must not hold the script lock meanwhile.
    access: 'read',
    parse: (p) => (isObject(p) && typeof p.code === 'string' && p.code.length <= 40 ? { code: p.code } : null),
    run: ({ db, scale, requestId }, { code }) => {
      const weighId = `W-${(isRequestId(requestId) ? requestId.replace(/^r-/, '') : '') || Math.random().toString(36).slice(2, 14)}`;
      return unwrap(weighNow(db, scale, code, weighId));
    },
  },
  'loan.weighBefore': {
    // A read, like loan.weigh: nothing is written to the Sheet until the game is borrowed.
    access: 'read',
    parse: (p) => {
      if (!isObject(p) || typeof p.code !== 'string' || p.code.length > 40) return null;
      if (p.typedG !== undefined) return typeof p.typedG === 'number' ? { code: p.code, typedG: p.typedG } : null;
      const others = p.others ?? [];
      if (!Array.isArray(others) || others.length > MOST_AT_ONCE || !others.every((o) => typeof o === 'string' && o.length <= 40)) return null;
      return { code: p.code, others: others as string[] };
    },
    run: ({ db, scale, user, requestId }, payload) => {
      const weighId = `B-${(isRequestId(requestId) ? requestId.replace(/^r-/, '') : '') || Math.random().toString(36).slice(2, 14)}`;
      return unwrap(weighBefore(db, scale, user, payload, weighId));
    },
  },
  'crew.scale': {
    access: 'read',
    parse: () => ({}),
    run: ({ db, user, scale }) => {
      crewOnly(db, user.id);
      return scaleView(scale, db);
    },
  },
  'crew.live': {
    access: 'read',
    parse: () => ({}),
    run: ({ db, user, scale, changes }) => {
      crewOnly(db, user.id);
      return { scale: scaleView(scale, db), changed: changes?.stamp() ?? '', zero: scale ? zeroView(scale.command(), scale.now()) : null };
    },
  },
  'crew.scaleZero': {
    // Not a Sheet write: it leaves a note for the scale in the script cache (no lock needed).
    access: 'read',
    parse: () => ({}),
    run: ({ db, user, scale }) => {
      crewOnly(db, user.id);
      if (!scale || !isOnline(scale.state(), scale.now())) throw new ActionError('conflict', 'The scale is off.');
      const id = `Z-${Math.random().toString(36).slice(2, 12)}`;
      scale.putCommand({ id, at: scale.now(), doneAt: null });
      return { id };
    },
  },
  'copy.get': {
    access: 'read',
    parse: (p) => (isObject(p) && typeof p.code === 'string' && p.code.length <= 40 ? { code: p.code } : null),
    run: ({ db, user }, { code }) => {
      const view = copyView(db, user.id, code);
      if (!view) throw new ActionError('not_found', "We don't know this sticker.");
      return view;
    },
  },
  'loan.borrow': {
    access: 'write',
    parse: (p) => {
      if (!isObject(p) || typeof p.code !== 'string' || p.code.length > 40) return null;
      if (p.dueOn !== undefined && (typeof p.dueOn !== 'string' || p.dueOn.length > 10)) return null;
      const due = typeof p.dueOn === 'string' && p.dueOn ? { dueOn: p.dueOn } : {};
      if (p.join === undefined) return { code: p.code, ...due };
      if (!isObject(p.join) || typeof p.join.cg !== 'string' || p.join.cg.length > 60) return null;
      return { code: p.code, join: { cg: p.join.cg }, ...due };
    },
    run: ({ db, user, requestId, now }, payload) => {
      const out = borrow(db, user, requestId, payload, now);
      if (!out.ok) throw new ActionError(out.code, out.message);
      return out.result;
    },
  },
  'loan.borrowMany': {
    access: 'write',
    parse: (p) => {
      if (!isObject(p) || !Array.isArray(p.codes) || p.codes.length > MOST_AT_ONCE || !p.codes.every((c) => typeof c === 'string' && c.length <= 40)) return null;
      if (p.dueOn !== undefined && (typeof p.dueOn !== 'string' || p.dueOn.length > 10)) return null;
      if (p.join !== undefined && (!isObject(p.join) || typeof p.join.cg !== 'string' || p.join.cg.length > 60)) return null;
      const weights = parseWeights(p.weights);
      if (weights === null) return null;
      return {
        codes: p.codes as string[],
        ...(weights.length > 0 ? { weights } : {}),
        ...(typeof p.dueOn === 'string' && p.dueOn ? { dueOn: p.dueOn } : {}),
        ...(isObject(p.join) ? { join: { cg: String(p.join.cg) } } : {}),
      };
    },
    run: ({ db, user, requestId, now, scale }, payload) => {
      const out = borrowMany(db, user, requestId, payload, now, scale);
      if (!out.ok) throw new ActionError(out.code, out.message);
      return 'many' in out ? out.many : { borrowed: [out.result], failed: [] };
    },
  },
  'loan.return': {
    access: 'write',
    parse: (p) => {
      if (!isObject(p) || typeof p.code !== 'string' || p.code.length > 40 || typeof p.photo !== 'string') return null;
      if (typeof p.weighId === 'string' && p.weighId.length <= 40) return { code: p.code, weighId: p.weighId, photo: p.photo };
      if (typeof p.typedG !== 'number') return null;
      return { code: p.code, typedG: p.typedG, photo: p.photo };
    },
    run: ({ db, user, requestId, now, scale }, payload) => {
      const out = returnCopy(db, user, requestId, payload, now, scale);
      if (!out.ok) throw new ActionError(out.code, out.message);
      return out.result;
    },
  },
  boot: {
    access: 'read',
    parse: (p) => {
      if (!isObject(p) || p.code === undefined) return {};
      return typeof p.code === 'string' && p.code.length <= 40 ? { code: p.code } : null;
    },
    run: ({ db, user, now }, { code }) => ({
      session: sessionView(db, user.id),
      browse: browseView(db, user.id, now),
      ...(code !== undefined ? { copy: copyView(db, user.id, code) } : {}),
    }),
  },
  browse: {
    access: 'read',
    parse: () => ({}),
    run: ({ db, user, now }) => browseView(db, user.id, now),
  },
  'game.photo': {
    access: 'read',
    parse: (p) => (isObject(p) && typeof p.gameId === 'string' && p.gameId.length <= 20 ? { gameId: p.gameId.toUpperCase() } : null),
    run: ({ db }, { gameId }) => {
      const g = db.games().find((x) => x.game_id === gameId && x.active);
      if (!g || !g.box_photo_file_id) throw new ActionError('not_found', 'No box photo.');
      return { base64: db.readPhoto(g.box_photo_file_id) };
    },
  },
  'moment.post': {
    access: 'write',
    parse: (p) =>
      isObject(p) && typeof p.code === 'string' && p.code.length <= 40 && typeof p.caption === 'string' && p.caption.length <= 200 &&
      typeof p.photo === 'string' && typeof p.consent === 'boolean'
        ? { code: p.code, caption: p.caption, photo: p.photo, consent: p.consent }
        : null,
    run: ({ db, user, requestId, now }, payload) => unwrap(postMoment(db, user, requestId, payload, now)),
  },
  'moment.list': {
    access: 'read',
    parse: (p) => (isObject(p) && typeof p.gameId === 'string' && p.gameId.length <= 20 ? { gameId: p.gameId.toUpperCase() } : null),
    run: ({ db }, { gameId }) => ({ moments: momentsFor(db, gameId) }),
  },
  'moment.photo': {
    access: 'read',
    parse: (p) => (isObject(p) && typeof p.id === 'string' && p.id.length <= 40 ? { id: p.id } : null),
    run: ({ db, user }, { id }) => unwrap(momentPhoto(db, user, id)),
  },
  'crew.moment': {
    access: 'write',
    parse: (p) => (isObject(p) && typeof p.id === 'string' && (p.decision === 'approve' || p.decision === 'hide') ? { id: p.id, decision: p.decision } : null),
    run: ({ db, user, now }, { id, decision }) => unwrap(reviewMoment(db, user, id, decision, now)),
  },
  'crew.dashboard': {
    access: 'read',
    parse: () => ({}),
    run: ({ db, user, now }) => {
      if (roleOf(db.crew(), user.id) === 'member') throw new ActionError('forbidden', 'Crew only.');
      return dashboardView(db, now);
    },
  },
  'crew.history': {
    access: 'read',
    parse: (p) => (isObject(p) ? parseHistoryQuery(p) : null),
    run: ({ db, user, now }, q) => {
      crewOnly(db, user.id);
      return historyView(db, q, now);
    },
  },
  'crew.contact': {
    // A read: nothing is written, and it must not hold the script lock while Telegram answers.
    access: 'read',
    parse: (p) => (isObject(p) && typeof p.loanId === 'string' && p.loanId.length <= 40 ? { loanId: p.loanId } : null),
    run: ({ db, user, now, usernameOf }, { loanId }) => unwrap(contactBorrower(db, user, loanId, usernameOf, now)),
  },
  'crew.return': {
    access: 'write',
    parse: (p) => (isObject(p) && typeof p.code === 'string' && p.code.length <= 40 ? { code: p.code } : null),
    run: ({ db, user, requestId, now }, { code }) => {
      const out = returnUnweighed(db, user, requestId, code, now);
      if (!out.ok) throw new ActionError(out.code, out.message);
      return out.result;
    },
  },
  'crew.resolve': {
    access: 'write',
    parse: (p) =>
      isObject(p) && typeof p.loanId === 'string' && p.loanId.length <= 40 && (p.outcome === 'ok' || p.outcome === 'missing')
        ? { loanId: p.loanId, outcome: p.outcome, ...(p.newWeight === true ? { newWeight: true } : {}) }
        : null,
    run: ({ db, user, now }, { loanId, outcome, newWeight }) => {
      const out = resolveCheck(db, user, loanId, outcome, now, newWeight === true);
      if (!out.ok) throw new ActionError(out.code, out.message);
      return out.data;
    },
  },
  'crew.status': {
    access: 'write',
    parse: (p) =>
      isObject(p) && typeof p.code === 'string' && p.code.length <= 40 && (p.status === 'Active' || p.status === 'Inactive' || p.status === 'Missing') &&
      typeof p.reason === 'string' && p.reason.length <= 200
        ? { code: p.code, status: p.status, reason: p.reason }
        : null,
    run: ({ db, user, now }, { code, status, reason }) => unwrap(setCopyStatus(db, user, code, status, reason, now)),
  },
  'crew.weight': {
    access: 'write',
    parse: (p) => (isObject(p) && typeof p.code === 'string' && p.code.length <= 40 && typeof p.weightG === 'number' ? { code: p.code, weightG: p.weightG } : null),
    run: ({ db, user, now }, { code, weightG }) => unwrap(setWeight(db, user, code, weightG, now)),
  },
  'crew.shelf': {
    access: 'write',
    parse: (p) => (isObject(p) && typeof p.code === 'string' && p.code.length <= 40 && typeof p.shelf === 'string' && p.shelf.length <= 20 ? { code: p.code, shelf: p.shelf } : null),
    run: ({ db, user, now }, { code, shelf }) => unwrap(setShelf(db, user, code, shelf, now)),
  },
  'crew.location': {
    access: 'write',
    parse: (p) =>
      isObject(p) && typeof p.code === 'string' && p.code.length <= 40 && typeof p.location === 'string' && p.location.length <= 120 ? { code: p.code, location: p.location } : null,
    run: ({ db, user, now }, { code, location }) => unwrap(setLocation(db, user, code, location, now)),
  },
  'crew.borrowFor': {
    access: 'write',
    parse: (p) => {
      if (!isObject(p) || typeof p.code !== 'string' || p.code.length > 40 || typeof p.name !== 'string' || p.name.length > 80 || typeof p.cg !== 'string' || p.cg.length > 60) return null;
      const weight = p.weight === undefined ? undefined : parseBeforeWeight(p.weight);
      if (weight === null) return null;
      return { code: p.code, name: p.name, cg: p.cg, ...(weight ? { weight } : {}) };
    },
    run: ({ db, user, requestId, now, scale }, payload) => unwrap(borrowFor(db, user, requestId, payload, now, scale)),
  },
  'crew.addGame': {
    access: 'write',
    parse: (p) => {
      if (!isObject(p) || !Array.isArray(p.copies) || p.copies.length > 10) return null;
      const str = (v: unknown, n: number) => (typeof v === 'string' && v.length <= n ? v : null);
      const title = str(p.title, 80), players = str(p.players, 20), minutes = str(p.minutes, 20), mood = str(p.mood, 20), pitch = str(p.pitch, 300);
      if (title === null || players === null || minutes === null || mood === null || pitch === null) return null;
      const copies = p.copies.map((c: unknown) =>
        isObject(c) && typeof c.shelf === 'string' && c.shelf.length <= 20 && typeof c.weightG === 'number' && (c.location === undefined || (typeof c.location === 'string' && c.location.length <= 120))
          ? { shelf: c.shelf, weightG: c.weightG, location: typeof c.location === 'string' ? c.location : '' }
          : null,
      );
      if (copies.some((c) => c === null)) return null;
      return { title, players, minutes, mood, pitch, copies: copies as { shelf: string; weightG: number; location: string }[] };
    },
    run: ({ db, user, now }, g) => unwrap(addGame(db, user, g, now)),
  },
  'crew.boxPhoto': {
    access: 'write',
    parse: (p) => (isObject(p) && typeof p.gameId === 'string' && p.gameId.length <= 20 && typeof p.photo === 'string' ? { gameId: p.gameId, photo: p.photo } : null),
    run: ({ db, user }, { gameId, photo }) => unwrap(setBoxPhoto(db, user, gameId, photo)),
  },
  'crew.team': {
    access: 'read',
    parse: () => ({}),
    run: ({ db, user, now }) => unwrap(teamView(db, user, now)),
  },
  'crew.invite': {
    access: 'write',
    parse: (p) => (isObject(p) && typeof p.name === 'string' && p.name.length <= 80 ? { name: p.name } : null),
    run: ({ db, user, requestId, now }, { name }) => unwrap(inviteCrew(db, user, requestId, name, now)),
  },
  'crew.add': {
    access: 'write',
    parse: (p) => (isObject(p) && typeof p.id === 'string' && p.id.length <= 40 ? { id: p.id } : null),
    run: ({ db, user }, { id }) => unwrap(addCrewMember(db, user, id)),
  },
  'crew.remove': {
    access: 'write',
    parse: (p) => (isObject(p) && typeof p.id === 'string' && p.id.length <= 40 ? { id: p.id } : null),
    run: ({ db, user }, { id }) => unwrap(removeCrew(db, user, id)),
  },
  'crew.join': {
    access: 'write',
    parse: (p) => (isObject(p) && typeof p.invite === 'string' && p.invite.length <= 40 ? { invite: p.invite } : null),
    run: ({ db, user, now }, { invite }) => unwrap(joinCrew(db, user, invite, now)),
  },
  'crew.restore': {
    access: 'write',
    parse: (p) => (isObject(p) && typeof p.code === 'string' && p.code.length <= 40 ? { code: p.code } : null),
    run: ({ db, user, now }, { code }) => {
      const out = restoreCopy(db, user, code, now);
      if (!out.ok) throw new ActionError(out.code, out.message);
      return out.data;
    },
  },
  'crew.video': {
    access: 'write',
    parse: (p) =>
      isObject(p) && typeof p.gameId === 'string' && p.gameId.length <= 20 && (p.which === 'hook' || p.which === 'howto') && typeof p.ok === 'boolean'
        ? { gameId: p.gameId, which: p.which, ok: p.ok }
        : null,
    run: ({ db, user }, { gameId, which, ok }) => {
      const out = approveVideo(db, user, gameId, which, ok);
      if (!out.ok) throw new ActionError(out.code, out.message);
      return out.data;
    },
  },
  'crew.photo': {
    access: 'read',
    parse: (p) => (isObject(p) && typeof p.fileId === 'string' && p.fileId.length <= 100 ? { fileId: p.fileId } : null),
    run: ({ db, user }, { fileId }) => {
      const out = crewPhoto(db, user, fileId);
      if (!out.ok) throw new ActionError(out.code, out.message);
      return out.data;
    },
  },
  'member.writeAccess': {
    access: 'write',
    parse: (p) => (isObject(p) && typeof p.allowed === 'boolean' ? { allowed: p.allowed } : null),
    run: ({ db, user }, { allowed }) => ({ writeAccess: recordWriteAccess(db, user, allowed) }),
  },
};

/** The before weights sent with a borrow: [] when there are none, null when one is malformed. */
function parseWeights(v: unknown): BeforeWeight[] | null {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > MOST_AT_ONCE) return null;
  const out = v.map(parseBeforeWeight);
  return out.some((w) => w === null) ? null : (out as BeforeWeight[]);
}

/** A crew outcome → its data, or the matching API error. */
function unwrap<T>(out: { ok: true; data: T } | { ok: false; code: ErrorCode; message: string }): T {
  if (!out.ok) throw new ActionError(out.code, out.message);
  return out.data;
}

function crewOnly(db: WriteDb, userId: string): void {
  if (roleOf(db.crew(), userId) === 'member') throw new ActionError('forbidden', 'Crew only.');
}

/** What crew see of the scale: the weight only when it's on, zeroed right, and something is on the plate. */
function scaleView(scale: ScaleStore | null, db: ReadDb): ScaleView {
  const s = scale?.state() ?? null;
  const now = scale?.now() ?? Date.now();
  const online = isOnline(s, now);
  return {
    online,
    state: !online ? 'off' : s.needsTare ? 'tare' : s.state,
    grams: online && !s.needsTare && s.state === 'placed' ? s.grams : null,
    seenSecondsAgo: s ? Math.max(0, Math.round((now - s.seenAt) / 1000)) : null,
    inUse: scaleReturnsFor(db, 'crew'),
    weakSignal: online && s.rssi !== undefined && s.rssi < WEAK_SIGNAL_DBM,
  };
}

export function isActionName(s: unknown): s is ActionName {
  return typeof s === 'string' && Object.prototype.hasOwnProperty.call(ACTIONS, s);
}

export function maxAgeFor(action: unknown): number {
  return isActionName(action) && ACTIONS[action].access === 'write' ? MAX_AGE_WRITE_S : MAX_AGE_READ_S;
}

export function fail(code: ErrorCode, message: string): ApiErr {
  return { ok: false, code, message };
}

export interface DispatchDeps {
  db: WriteDb;
  /** The connected scale's readings, if one is set up. */
  scale?: ScaleStore | null;
  changes?: ChangeLog | null;
  usernameOf?: UsernameLookup;
  now?: () => Date;
  /** The signed-in user, or null when initData is missing, forged or too old. */
  authenticate(initData: unknown, maxAgeSec: number): TelegramUser | null;
}

/**
 * body (already JSON-parsed) → response. Order: envelope → sign-in → action → payload → run.
 * Unexpected errors are thrown to the caller, which logs them and answers code "error".
 */
export function dispatch(body: unknown, deps: DispatchDeps): ApiResponse<unknown> {
  if (!isObject(body) || typeof body.action !== 'string') return fail('invalid', 'Bad request.');
  const user = deps.authenticate(body.initData, maxAgeFor(body.action));
  if (!user) return fail('unauthorized', 'Please open the app again from Telegram.');
  if (!isActionName(body.action)) return fail('invalid', 'Unknown action.');
  const requestId = typeof body.requestId === 'string' ? body.requestId : '';
  if (ACTIONS[body.action].access === 'write' && !isRequestId(requestId)) return fail('invalid', 'Bad request.');
  const now = deps.now?.() ?? new Date();
  const res = runAction(body.action, body.payload ?? {}, { db: deps.db, user, requestId, now, scale: deps.scale ?? null, changes: deps.changes ?? null, usernameOf: deps.usernameOf ?? (() => null) });
  if (res.ok && ACTIONS[body.action].access === 'write') deps.changes?.bump();
  return res;
}

function runAction<K extends ActionName>(name: K, rawPayload: unknown, ctx: ActionContext): ApiResponse<unknown> {
  const def = ACTIONS[name] as ActionDef<ActionMap[K]['payload'], ActionMap[K]['data']>;
  const payload = def.parse(rawPayload);
  if (payload === null) return fail('invalid', 'Bad request.');
  try {
    const data = def.access === 'write' ? ctx.db.withLock(() => def.run(ctx, payload)) : def.run(ctx, payload);
    return { ok: true, data };
  } catch (e) {
    if (e instanceof ActionError) return fail(e.code, e.message);
    throw e;
  }
}
