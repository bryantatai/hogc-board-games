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
  writeAccess: WriteAccess;
  /** Returns use the connected scale ("Weigh now") instead of a typed weight (Settings scale_returns). */
  scaleReturns: boolean;
  /** Each game is weighed before it is borrowed (Settings borrow_weigh). */
  weighBorrow: boolean;
  /** Games in one Borrow (Settings max_games_per_borrow, else as many as one tap can take). */
  maxGames: number;
}

/**
 * free: on the shelf · out: on loan · checking: returned with a weight that looked off, waiting for crew ·
 * missing: crew marked it Missing · inactive: hidden (crew only see it).
 */
export type CopyStatus = 'free' | 'out' | 'checking' | 'missing' | 'inactive';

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
  /** Where the box is kept, e.g. "Helpdesk, Level 2"; "" when crew haven't set one. */
  location: string;
  /** "J.H." when the copy is out with someone else. */
  outWithInitials?: string;
  /** The copy is out with the person asking. */
  mine: boolean;
  players: string;
  minutes: string;
  mood: string;
  /** "See it in action": only when crew ticked it Watched and OK. */
  hook?: Video;
  /** "How to play": only when crew ticked it Watched and OK. */
  howto?: Video;
}

export interface Video {
  url: string;
  title: string;
}

/** Members row write_access: did the person let the bot message them? */
export type WriteAccess = 'allowed' | 'denied' | 'unknown';

/** First borrow only: the CG typed on the welcome screen, sent with "I agree to the rules" ticked. */
export interface JoinPayload {
  cg: string;
}

export interface BorrowPayload {
  code: string;
  join?: JoinPayload;
  /** "YYYY-MM-DD": back by the end of this day. Blank = today. Up to Settings max_loan_days ahead. */
  dueOn?: string;
}

/** The weight taken before borrowing one game: typed, or the id Weigh now gave back, or not weighed (no scale here). */
export interface BeforeWeight {
  code: string;
  typedG?: number;
  weighId?: string;
  skipped?: true;
}

export interface BeforePayload {
  code: string;
  /** From a kitchen scale; left out: use the connected scale. */
  typedG?: number;
  /** Weigh ids of the games already in the bag: the scale must have been emptied since. */
  others?: string[];
}

/** Never contains a weight. retry: it looked off, weigh once more (said at most once per game). */
export interface BeforeResult {
  /** "" for a typed weight, and when the scale is off or the weight must be taken again. */
  weighId: string;
  scale: 'ok' | 'offline';
  check: 'ok' | 'retry';
}

export interface BorrowManyPayload {
  codes: string[];
  weights?: BeforeWeight[];
  join?: JoinPayload;
  dueOn?: string;
}

/** One line per game: borrowed, or why not (e.g. just taken). */
export interface BorrowManyResult {
  borrowed: BorrowResult[];
  failed: { code: string; message: string }[];
}

export interface BorrowResult {
  loanId: string;
  code: string;
  title: string;
  gameId: string;
  /** "2026-11-30": back by the end of this day (Singapore). */
  dueOn: string;
  writeAccess: WriteAccess;
  howto?: Video;
}

/** ok: closed · retry: weight looked off, one more try · crew: off twice (or no expected weight), crew will check. */
export type ReturnVerdict = 'ok' | 'retry' | 'crew';

/** One of typedG (kitchen scale) or weighId (connected scale) is given. */
export interface ReturnPayload {
  code: string;
  /** What the member typed from the scale display, in grams. */
  typedG?: number;
  /** The id "Weigh now" gave back: the backend looks up the weight it took. */
  weighId?: string;
  /** The scale photo: base64 JPEG, without the "data:" prefix. */
  photo: string;
}

/** "Weigh now" for a return. Never contains the weight. offline: the scale wasn't on, so crew will check the photo. */
export interface WeighResult {
  weighId: string;
  scale: 'ok' | 'offline';
}

/**
 * Crew only, asked every few seconds while the dashboard is open: the scale, and a stamp that changes whenever
 * anything is borrowed, returned or edited (the dashboard reloads when it changes).
 */
export interface LiveView {
  scale: ScaleView;
  changed: string;
  zero: { id: string; state: 'waiting' | 'done' | 'failed' } | null;
}

/** Crew only: what is on the connected scale now. */
export interface ScaleView {
  online: boolean;
  /** tare: on, but it reads below zero and needs zeroing (empty it, tap Zero on its page) before its weights count. */
  state: 'placed' | 'empty' | 'off' | 'tare';
  grams: number | null;
  /** Seconds since the scale last reported (null: not in the last 6 hours). */
  seenSecondsAgo: number | null;
  /** Returns use the scale (Settings scale_returns), so crew should see it even when it hasn't checked in. */
  inUse: boolean;
  /** Its last Wi-Fi signal was weak (below -75 dBm): it may drop off. */
  weakSignal: boolean;
}

/** Never contains the expected weight, the difference or the tolerance. */
export interface ReturnResult {
  verdict: ReturnVerdict;
  code: string;
  title: string;
  gameId: string;
  shelf: string;
  location: string;
  triesLeft: number;
  /** The loan was someone else's ("Return it for them"). */
  forSomeoneElse: boolean;
}

export type { Dashboard } from './dashboard.ts';
import type { Dashboard } from './dashboard.ts';
export type { History, HistoryQuery } from './history.ts';
import type { History, HistoryQuery } from './history.ts';
export type { Browse, BrowseGame, MyLoan } from './browse.ts';
export type { MomentView, PendingMoment } from './moments.ts';
export type { Team, TeamInvite } from './team.ts';
import type { Team, TeamInvite } from './team.ts';
import type { MomentView } from './moments.ts';
import type { Browse } from './browse.ts';

/** Everything the first screen needs, in one round trip. copy is null when the sticker is unknown (or hidden). */
export interface BootData {
  session: SessionData;
  browse: Browse;
  copy?: CopyView | null;
}

export interface ActionMap {
  session: { payload: Record<string, never>; data: SessionData };
  'copy.get': { payload: { code: string }; data: CopyView };
  'loan.borrow': { payload: BorrowPayload; data: BorrowResult };
  'loan.borrowMany': { payload: BorrowManyPayload; data: BorrowManyResult };
  'loan.return': { payload: ReturnPayload; data: ReturnResult };
  'loan.weigh': { payload: { code: string }; data: WeighResult };
  'loan.weighBefore': { payload: BeforePayload; data: BeforeResult };
  'crew.scale': { payload: Record<string, never>; data: ScaleView };
  'crew.live': { payload: Record<string, never>; data: LiveView };
  'crew.scaleZero': { payload: Record<string, never>; data: { id: string } };
  browse: { payload: Record<string, never>; data: Browse };
  boot: { payload: { code?: string }; data: BootData };
  'game.photo': { payload: { gameId: string }; data: { base64: string } };
  'moment.post': { payload: { code: string; caption: string; photo: string; consent: boolean }; data: { id: string; status: string } };
  'moment.list': { payload: { gameId: string }; data: { moments: MomentView[] } };
  'moment.photo': { payload: { id: string }; data: { base64: string } };
  'crew.moment': { payload: { id: string; decision: 'approve' | 'hide' }; data: { id: string; status: string } };
  'crew.dashboard': { payload: Record<string, never>; data: Dashboard };
  /** The link that opens the borrower's Telegram chat with a draft message. */
  'crew.contact': { payload: { loanId: string }; data: { url: string } };
  'crew.history': { payload: HistoryQuery; data: History };
  'crew.status': {
    payload: { code: string; status: 'Active' | 'Inactive' | 'Missing'; reason: string };
    data: { code: string; status: 'Active' | 'Inactive' | 'Missing' };
  };
  'crew.weight': { payload: { code: string; weightG: number }; data: { code: string; weightG: number } };
  'crew.shelf': { payload: { code: string; shelf: string }; data: { code: string; shelf: string } };
  'crew.location': { payload: { code: string; location: string }; data: { code: string; location: string } };
  'crew.borrowFor': { payload: { code: string; name: string; cg: string; weight?: BeforeWeight }; data: { loanId: string; code: string; name: string } };
  'crew.addGame': {
    payload: { title: string; players: string; minutes: string; mood: string; pitch: string; copies: { shelf: string; weightG: number; location?: string }[] };
    data: { gameId: string; codes: string[] };
  };
  'crew.boxPhoto': { payload: { gameId: string; photo: string }; data: { gameId: string } };
  /** Settings (ICs only): crew, open invites, and people who could be added. */
  'crew.team': { payload: Record<string, never>; data: Team };
  'crew.invite': { payload: { name: string }; data: TeamInvite };
  'crew.add': { payload: { id: string }; data: { id: string; name: string } };
  'crew.remove': { payload: { id: string }; data: { id: string } };
  /** Anyone who opened an invite link. */
  'crew.join': { payload: { invite: string }; data: { already: boolean } };
  'crew.restore': { payload: { code: string }; data: { code: string } };
  'crew.video': { payload: { gameId: string; which: 'hook' | 'howto'; ok: boolean }; data: { gameId: string; which: 'hook' | 'howto'; ok: boolean } };
  /** Return someone else's game without weighing it (crew counted the pieces). */
  'crew.return': { payload: { code: string }; data: ReturnResult };
  'crew.resolve': { payload: { loanId: string; outcome: 'ok' | 'missing'; newWeight?: boolean }; data: { loanId: string; outcome: 'ok' | 'missing' } };
  'crew.photo': { payload: { fileId: string }; data: { base64: string } };
  'member.writeAccess': { payload: { allowed: boolean }; data: { writeAccess: WriteAccess } };
}

export type ActionName = keyof ActionMap;
