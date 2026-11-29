// One dispatcher for every API action. The Apps Script backend and the Mini App's mock API both call it,
// so the mock behaves like the real thing. Authentication is passed in: the backend checks the initData hash;
// the mock reads the user without checking.
import type { ActionMap, ActionName, ApiErr, ApiResponse, ErrorCode } from './api.ts';
import type { TelegramUser } from './initdata.ts';
import { MAX_AGE_READ_S, MAX_AGE_WRITE_S } from './initdata.ts';
import { copyView, sessionView, type ReadDb } from './views.ts';

/** Throw this from an action to answer {ok:false, code, message}. */
export class ActionError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface ActionContext {
  db: ReadDb;
  user: TelegramUser;
  requestId: string;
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
  'copy.get': {
    access: 'read',
    parse: (p) => (isObject(p) && typeof p.code === 'string' && p.code.length <= 40 ? { code: p.code } : null),
    run: ({ db, user }, { code }) => {
      const view = copyView(db, user.id, code);
      if (!view) throw new ActionError('not_found', "We don't know this sticker.");
      return view;
    },
  },
};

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
  db: ReadDb;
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
  return runAction(body.action, body.payload ?? {}, { db: deps.db, user, requestId });
}

function runAction<K extends ActionName>(name: K, rawPayload: unknown, ctx: ActionContext): ApiResponse<unknown> {
  const def = ACTIONS[name] as ActionDef<ActionMap[K]['payload'], ActionMap[K]['data']>;
  const payload = def.parse(rawPayload);
  if (payload === null) return fail('invalid', 'Bad request.');
  try {
    return { ok: true, data: def.run(ctx, payload) };
  } catch (e) {
    if (e instanceof ActionError) return fail(e.code, e.message);
    throw e;
  }
}
