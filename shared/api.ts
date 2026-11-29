// The API contract between the Mini App and the Apps Script web app.
//
// Request:  POST text/plain  {"action":"copy.get","initData":"…","requestId":"r-…","payload":{"code":"CDN-B"}}
// Response: {"ok":true,"data":{…}}  or  {"ok":false,"code":"not_found","message":"…"}

export const ERROR_CODES = ['unauthorized', 'forbidden', 'conflict', 'not_found', 'invalid', 'busy', 'error'] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiRequest {
  action: string;
  initData: string;
  requestId: string;
  payload: unknown;
}

export type ApiOk<T> = { ok: true; data: T };
export type ApiErr = { ok: false; code: ErrorCode; message: string };
export type ApiResponse<T> = ApiOk<T> | ApiErr;

export type Role = 'member' | 'crew' | 'ic';

export interface SessionData {
  /** A Members row exists for this Telegram user (false → first-time welcome in step ②). */
  member: boolean;
  role: Role;
}

/** free: on the shelf · out: on loan · missing: crew marked it Missing · inactive: hidden (crew only see it). */
export type CopyStatus = 'free' | 'out' | 'missing' | 'inactive';

/** What a member sees about one copy. Never contains weights, tolerances or other members' names. */
export interface CopyView {
  code: string;
  title: string;
  gameId: string;
  status: CopyStatus;
  /** Active copies of this game with no open loan. */
  availableCount: number;
  /** Active copies of this game. */
  totalCount: number;
  shelf: string;
  /** "J.H." when the copy is out with someone else. */
  outWithInitials?: string;
  /** The copy is out with the person asking. */
  mine: boolean;
  players: string;
  minutes: string;
  mood: string;
}

export interface ActionMap {
  session: { payload: Record<string, never>; data: SessionData };
  'copy.get': { payload: { code: string }; data: CopyView };
}

export type ActionName = keyof ActionMap;
