// Talks to the Apps Script web app. One POST per call, body = JSON text, no Content-Type header: the browser then
// sends text/plain, which is a "simple" request with no CORS preflight (Apps Script can't answer preflights).
// Apps Script replies with a redirect to script.googleusercontent.com, so redirects must be followed.
import type { ActionMap, ActionName } from '../../shared/api.ts';
import { newRequestId } from '../../shared/request-id.ts';

/** Sends one request body and resolves with the parsed JSON reply. */
export type Transport = (body: string) => Promise<unknown>;

export type ApiResult<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'conflict'; message: string }
  | { kind: 'unauthorized'; message: string }
  | { kind: 'forbidden'; message: string }
  | { kind: 'not_found'; message: string }
  | { kind: 'error'; code: 'invalid' | 'busy' | 'error' | 'network' | 'bad_response'; message: string };

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

export function fetchTransport(url: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): Transport {
  return async (body) => {
    const res = await fetchImpl(url, { method: 'POST', body, redirect: 'follow' });
    if (!res.ok) throw new HttpError(res.status);
    return res.json();
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** The server's {ok, data} / {ok:false, code, message} → a typed result. */
export function toResult<T>(json: unknown): ApiResult<T> {
  if (!isObject(json) || typeof json.ok !== 'boolean') {
    return { kind: 'error', code: 'bad_response', message: 'Unexpected reply from the library.' };
  }
  if (json.ok) return { kind: 'ok', data: json.data as T };
  const message = typeof json.message === 'string' ? json.message : '';
  switch (json.code) {
    case 'conflict':
    case 'unauthorized':
    case 'forbidden':
    case 'not_found':
      return { kind: json.code, message };
    case 'invalid':
    case 'busy':
      return { kind: 'error', code: json.code, message };
    default:
      return { kind: 'error', code: 'error', message };
  }
}

export interface Api {
  call<K extends ActionName>(action: K, payload: ActionMap[K]['payload'], requestId?: string): Promise<ApiResult<ActionMap[K]['data']>>;
}

export function makeRequestId(): string {
  return newRequestId((n) => crypto.getRandomValues(new Uint8Array(n)));
}

export function createApi(transport: Transport, initData: string, newId: () => string = makeRequestId): Api {
  return {
    async call(action, payload, requestId = newId()) {
      const body = JSON.stringify({ action, initData, requestId, payload });
      let json: unknown;
      try {
        json = await transport(body);
      } catch {
        return { kind: 'error', code: 'network', message: "Couldn't reach the library." };
      }
      return toResult(json);
    },
  };
}

// ---- saving states (SPEC US-NFR-01) ----

/** After this long the screen says "Still saving…" (or "Still loading…"). */
export const SLOW_MS = 3000;
/** After this long the screen says "Couldn't confirm" and offers to check again. */
export const STUCK_MS = 15000;

export type Phase = 'busy' | 'slow' | 'stuck';

/** Reports 'busy' now, 'slow' at 3 s and 'stuck' at 15 s, unless the promise settles first. */
export function trackPhases<T>(promise: Promise<T>, onPhase: (phase: Phase) => void, ms = { slow: SLOW_MS, stuck: STUCK_MS }): Promise<T> {
  onPhase('busy');
  const slow = setTimeout(() => onPhase('slow'), ms.slow);
  const stuck = setTimeout(() => onPhase('stuck'), ms.stuck);
  const clear = () => {
    clearTimeout(slow);
    clearTimeout(stuck);
  };
  promise.then(clear, clear);
  return promise;
}
