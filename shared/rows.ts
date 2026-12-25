// The Sheet contract (SPEC.md §6): tab names, header names, and typed rows.
// The backend finds tabs by name and columns by header, never by position, so crew may reorder columns.
import { unguardText } from './neutralise.ts';
import { sgtIso } from './time.ts';

export const TABS = {
  Games: [
    'game_id', 'title', 'players', 'minutes', 'mood', 'pitch', 'loans_rank', 'hook_url', 'hook_title', 'hook_ok',
    'howto_url', 'howto_title', 'howto_ok', 'box_photo_file_id', 'active',
  ],
  Copies: ['code', 'game_id', 'set_letter', 'shelf', 'weight_g', 'tolerance_g', 'status', 'status_reason', 'updated_at', 'location', 'member_last_g'],
  Members: ['tg_id', 'first_name', 'username', 'cg', 'consent_version', 'consent_at', 'write_access', 'created_at'],
  Loans: [
    'loan_id', 'code', 'tg_id', 'borrowed_at', 'due_on', 'returned_at', 'returned_by', 'check_result',
    'member_before_g', 'before_by', 'member_after_g', 'flagged_at', 'resolved_by', 'resolved_at', 'by_crew', 'request_id',
  ],
  ReturnAttempts: ['attempt_id', 'loan_id', 'attempt', 'typed_g', 'photo_file_id', 'verdict', 'at', 'request_id', 'weighed_by'],
  StatusEvents: ['at', 'code', 'from', 'to', 'reason', 'by'],
  Reminders: ['at', 'loan_id', 'kind', 'result'],
  Crew: ['tg_id', 'name', 'role', 'active'],
  Settings: ['key', 'value'],
  Health: ['date', 'borrows', 'returns', 'flags', 'errors', 'median_scan_to_borrow_s'],
  Moments: ['moment_id', 'game_id', 'code', 'tg_id', 'caption', 'photo_file_id', 'status', 'at', 'reviewed_by', 'reviewed_at', 'request_id'],
} as const satisfies Record<string, readonly string[]>;

export type TabName = keyof typeof TABS;
export type Header<T extends TabName> = (typeof TABS)[T][number];

/**
 * Columns added after a Sheet was set up. A tab without one still works: reads see it blank and writes skip it,
 * until the migration that adds its header has run.
 */
export const OPTIONAL_COLUMNS: Readonly<Partial<Record<TabName, readonly string[]>>> = {
  ReturnAttempts: ['weighed_by'],
  Copies: ['location', 'member_last_g'],
  Loans: ['member_before_g', 'before_by', 'member_after_g'],
};

/** Columns that hold numbers. Every other column is stored as plain text (Sheets format "@"). */
export const NUMBER_COLUMNS: Readonly<Partial<Record<TabName, readonly string[]>>> = {
  Games: ['loans_rank'],
  Copies: ['weight_g', 'tolerance_g', 'member_last_g'],
  Loans: ['member_before_g', 'member_after_g'],
  ReturnAttempts: ['attempt', 'typed_g'],
  Health: ['borrows', 'returns', 'flags', 'errors', 'median_scan_to_borrow_s'],
};

/** Columns that hold TRUE / FALSE. */
export const BOOLEAN_COLUMNS: Readonly<Partial<Record<TabName, readonly string[]>>> = {
  Games: ['hook_ok', 'howto_ok', 'active'],
  Loans: ['by_crew'],
  Crew: ['active'],
};

export type CopyStatusCell = 'Active' | 'Inactive' | 'Missing';

export interface GameRow {
  game_id: string;
  title: string;
  players: string;
  minutes: string;
  mood: string;
  pitch: string;
  loans_rank: number | null;
  hook_url: string;
  hook_title: string;
  hook_ok: boolean;
  howto_url: string;
  howto_title: string;
  howto_ok: boolean;
  box_photo_file_id: string;
  active: boolean;
}

export interface CopyRow {
  code: string;
  game_id: string;
  set_letter: string;
  shelf: string;
  /** The official crew weight. Only crew change it. Crew only: never sent to members. */
  weight_g: number | null;
  /** Crew only. Blank → Settings tolerance_default_g. Never sent to members. */
  tolerance_g: number | null;
  status: CopyStatusCell;
  status_reason: string;
  updated_at: string;
  /** Where the box is kept, e.g. "Helpdesk, Level 2" (free text set by crew; members see it with the shelf). Blank = not set. */
  location: string;
  /** The latest weight from a borrow or return. Written for people reading the Sheet (WriteDb.noteMemberWeight); the app works it out from Loans. */
  member_last_g?: number | null;
}

export interface MemberRow {
  tg_id: string;
  first_name: string;
  username: string;
  cg: string;
  consent_version: string;
  consent_at: string;
  write_access: string;
  created_at: string;
}

export interface LoanRow {
  loan_id: string;
  code: string;
  tg_id: string;
  borrowed_at: string;
  due_on: string;
  returned_at: string;
  returned_by: string;
  check_result: string;
  /** Weighed before borrowing (null / missing: not weighed). Crew only. */
  member_before_g?: number | null;
  /** "member: scale" · "member: typed" · "member: not weighed" · "crew: …" (crew lent it). Blank: weighing was off. */
  before_by?: string;
  /** The weight the return was judged on. Crew only. */
  member_after_g?: number | null;
  flagged_at: string;
  resolved_by: string;
  resolved_at: string;
  by_crew: boolean;
  request_id: string;
}

export interface AttemptRow {
  attempt_id: string;
  loan_id: string;
  attempt: number;
  typed_g: number | null;
  photo_file_id: string;
  /** ok · retry · crew */
  verdict: string;
  at: string;
  request_id: string;
  /** "typed" (kitchen scale, typed by the member) · "scale:<weighId>" (connected scale) · "scale-off:<weighId>" (scale was off) · "crew" (crew returned it without weighing). Blank on older rows = typed. */
  weighed_by: string;
}

export interface StatusEventRow {
  at: string;
  code: string;
  from: string;
  to: string;
  reason: string;
  by: string;
}

export interface CrewRow {
  tg_id: string;
  name: string;
  role: string;
  /** Blank counts as active; only an explicit FALSE / no / 0 switches a crew member off. */
  active: boolean;
}

export interface SettingRow {
  key: string;
  value: string;
}

// ---- cell converters (a Sheet cell can come back as string, number, boolean or Date) ----

export type RawRow = Record<string, unknown>;

export function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (isDate(v)) return Number.isNaN(v.getTime()) ? '' : sgtIso(v);
  return unguardText(String(v).trim());
}

// Not `instanceof Date`: Apps Script values (and test fakes) may come from another realm.
function isDate(v: unknown): v is Date {
  return Object.prototype.toString.call(v) === '[object Date]';
}

/** Ids such as tg_id: a number cell must not turn into "1.23e+9". */
export function cellId(v: unknown): string {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v).toFixed(0);
  return cellText(v);
}

export function cellNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = cellText(v);
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** TRUE/yes/y/1 → true; FALSE/no/n/0 → false; blank → `blank`. */
export function cellBool(v: unknown, blank: boolean): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = cellText(v).toLowerCase();
  if (s === '') return blank;
  if (['true', 'yes', 'y', '1', '✓', 'ok'].includes(s)) return true;
  if (['false', 'no', 'n', '0'].includes(s)) return false;
  return blank;
}

/** Blank or anything unexpected counts as Active; "inactive" and "missing" in any case are recognised. */
export function cellCopyStatus(v: unknown): CopyStatusCell {
  const s = cellText(v).toLowerCase();
  if (s === 'inactive') return 'Inactive';
  if (s === 'missing') return 'Missing';
  return 'Active';
}

export function toGameRow(r: RawRow): GameRow {
  return {
    game_id: cellText(r.game_id).toUpperCase(),
    title: cellText(r.title),
    players: cellText(r.players),
    minutes: cellText(r.minutes),
    mood: cellText(r.mood),
    pitch: cellText(r.pitch),
    loans_rank: cellNumber(r.loans_rank),
    hook_url: cellText(r.hook_url),
    hook_title: cellText(r.hook_title),
    hook_ok: cellBool(r.hook_ok, false),
    howto_url: cellText(r.howto_url),
    howto_title: cellText(r.howto_title),
    howto_ok: cellBool(r.howto_ok, false),
    box_photo_file_id: cellText(r.box_photo_file_id),
    active: cellBool(r.active, true),
  };
}

export function toCopyRow(r: RawRow): CopyRow {
  return {
    code: cellText(r.code).toUpperCase(),
    game_id: cellText(r.game_id).toUpperCase(),
    set_letter: cellText(r.set_letter),
    shelf: cellText(r.shelf),
    weight_g: cellNumber(r.weight_g),
    tolerance_g: cellNumber(r.tolerance_g),
    status: cellCopyStatus(r.status),
    status_reason: cellText(r.status_reason),
    updated_at: cellText(r.updated_at),
    location: cellText(r.location),
  };
}

export function toMemberRow(r: RawRow): MemberRow {
  return {
    tg_id: cellId(r.tg_id),
    first_name: cellText(r.first_name),
    username: cellText(r.username),
    cg: cellText(r.cg),
    consent_version: cellText(r.consent_version),
    consent_at: cellText(r.consent_at),
    write_access: cellText(r.write_access),
    created_at: cellText(r.created_at),
  };
}

export function toLoanRow(r: RawRow): LoanRow {
  return {
    loan_id: cellText(r.loan_id),
    code: cellText(r.code).toUpperCase(),
    tg_id: cellId(r.tg_id),
    borrowed_at: cellText(r.borrowed_at),
    due_on: cellText(r.due_on),
    returned_at: cellText(r.returned_at),
    returned_by: cellId(r.returned_by),
    check_result: cellText(r.check_result),
    member_before_g: cellNumber(r.member_before_g),
    before_by: cellText(r.before_by),
    member_after_g: cellNumber(r.member_after_g),
    flagged_at: cellText(r.flagged_at),
    resolved_by: cellId(r.resolved_by),
    resolved_at: cellText(r.resolved_at),
    by_crew: cellBool(r.by_crew, false),
    request_id: cellText(r.request_id),
  };
}

export function toAttemptRow(r: RawRow): AttemptRow {
  return {
    attempt_id: cellText(r.attempt_id),
    loan_id: cellText(r.loan_id),
    attempt: cellNumber(r.attempt) ?? 0,
    typed_g: cellNumber(r.typed_g),
    photo_file_id: cellText(r.photo_file_id),
    verdict: cellText(r.verdict).toLowerCase(),
    at: cellText(r.at),
    request_id: cellText(r.request_id),
    weighed_by: cellText(r.weighed_by),
  };
}

export function toReminderRow(r: RawRow): { at: string; loan_id: string; kind: string; result: string } {
  return { at: cellText(r.at), loan_id: cellText(r.loan_id), kind: cellText(r.kind), result: cellText(r.result) };
}

export function toMomentRow(r: RawRow) {
  return {
    moment_id: cellText(r.moment_id),
    game_id: cellText(r.game_id).toUpperCase(),
    code: cellText(r.code).toUpperCase(),
    tg_id: cellId(r.tg_id),
    caption: cellText(r.caption),
    photo_file_id: cellText(r.photo_file_id),
    status: cellText(r.status).toLowerCase(),
    at: cellText(r.at),
    reviewed_by: cellId(r.reviewed_by),
    reviewed_at: cellText(r.reviewed_at),
    request_id: cellText(r.request_id),
  };
}

export function toCrewRow(r: RawRow): CrewRow {
  return {
    tg_id: cellId(r.tg_id),
    name: cellText(r.name),
    role: cellText(r.role).toLowerCase(),
    active: cellBool(r.active, true),
  };
}

export function toSettingRow(r: RawRow): SettingRow {
  return { key: cellText(r.key), value: cellText(r.value) };
}
