// The connected scale (PO, 11 Dec 2026): the scale at the Helpdesk tells the backend when a box goes on or comes off
// (plus a heartbeat a minute). Nothing is tied to a game until a member taps "Weigh now": that takes the steady weight
// on the plate at that moment and ties it to their return of that copy. Members never see a number; crew do.
import type { SettingRow } from './rows.ts';

/** Just the Settings tab (kept separate from views.ts, which imports this file). */
interface SettingsDb {
  settings(): SettingRow[];
}
const setting = (db: SettingsDb, key: string) => db.settings().find((s) => s.key === key)?.value ?? '';

/** What the scale sends (POST {action:"scale.report", key, scaleId, state, grams, placement, heartbeat}). */
export interface ScaleReport {
  scaleId: string;
  state: 'placed' | 'empty';
  grams: number;
  /** Changes each time something is put on: tells two puttings-on apart. Blank when empty. */
  placement: string;
  /**
   * The scale reads below zero with nothing on it: its zero was taken with something on the plate, so every weight
   * reads low. Until crew empty it and tap Zero, Weigh now treats the scale as off (a crew check), not as a reading.
   */
  needsTare?: boolean;
}

/** The newest report, kept by the backend (script cache). Times are epoch ms on the backend's clock. */
export interface ScaleState extends ScaleReport {
  seenAt: number;
  placedAt: number;
  /** Its Wi-Fi signal at that report, dBm (newer firmware only). */
  rssi?: number;
}

/** Below this the scale's Wi-Fi signal is weak enough to drop off now and then. */
export const WEAK_SIGNAL_DBM = -75;

/** A Weigh now: the reading taken for one return. Kept by the backend; members only ever get its id. */
export interface WeighCapture {
  weighId: string;
  code: string;
  /** Blank for a weighing before borrowing (there is no loan yet). */
  loanId: string;
  /** Weighing before borrowing: whose it is. */
  tgId?: string;
  /** null: the scale was off, so the return goes to a crew check. */
  grams: number | null;
  placement: string;
  at: number;
}

/**
 * Crew tapped "Zero the scale" in the dashboard. The scale picks it up on its next check-in (every few seconds),
 * zeroes, and says so in its next report (zeroed: id).
 */
export interface ScaleCommand {
  id: string;
  at: number;
  doneAt: number | null;
}
/** Crew see how a zero went: waiting for the scale, done, or failed (the scale didn't answer in time). */
export interface ZeroView {
  id: string;
  state: 'waiting' | 'done' | 'failed';
}

/** The scale counts as on if it reported within this time (it checks in every few seconds). */
export const ONLINE_MS = 150_000;
/** A zero the scale hasn't done by then is dropped (crew zero it on the scale's own page instead). */
export const ZERO_WAIT_MS = 60_000;
/** Crew see how their last zero went for this long. */
const ZERO_SHOWN_MS = 5 * 60_000;
/** How long the backend waits for a box to settle on the plate after Weigh now. */
export const WEIGH_WAIT_MS = 8_000;
/** A Weigh now stays usable for the photo step this long. */
export const CAPTURE_MS = 15 * 60_000;
export const MAX_SCALE_G = 20_000;
export const DEFAULT_SCALE_TOLERANCE_G = 3;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The report in a scale's POST body, or null if it isn't one. */
export function parseScaleReport(body: unknown): ScaleReport | null {
  if (!isObject(body)) return null;
  const { scaleId, state, grams, placement, needsTare } = body;
  if (typeof scaleId !== 'string' || !/^[\w-]{1,32}$/.test(scaleId)) return null;
  if (state !== 'placed' && state !== 'empty') return null;
  if (typeof grams !== 'number' || !Number.isFinite(grams) || grams < -1000 || grams > MAX_SCALE_G) return null;
  if (typeof placement !== 'string' || !/^[\w-]{0,24}$/.test(placement)) return null;
  if (state === 'placed' && placement === '') return null;
  const r: ScaleReport = { scaleId, state, grams: Math.round(grams * 10) / 10, placement: state === 'placed' ? placement : '' };
  if (needsTare === true) r.needsTare = true;
  return r;
}

/** The scale's key, compared without stopping at the first difference. */
export function keyMatches(given: unknown, expected: string): boolean {
  if (typeof given !== 'string' || expected.length < 16) return false;
  let diff = given.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) diff |= (given.charCodeAt(i) || 0) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** The state after a report: a new placement id starts a new putting-on. */
export function applyReport(prev: ScaleState | null, r: ScaleReport, now: number): ScaleState {
  const samePlacement = prev !== null && r.state === 'placed' && prev.placement === r.placement;
  return { ...r, seenAt: now, placedAt: r.state === 'placed' ? (samePlacement ? prev.placedAt : now) : 0 };
}

export function isOnline(s: ScaleState | null, now: number): s is ScaleState {
  return s !== null && now - s.seenAt <= ONLINE_MS;
}

/** What Weigh now finds on the plate right now. */
export type PlateNow = { kind: 'placed'; grams: number; placement: string } | { kind: 'empty' } | { kind: 'offline' };

export function plateNow(s: ScaleState | null, now: number): PlateNow {
  if (!isOnline(s, now) || s.needsTare) return { kind: 'offline' };
  if (s.state === 'placed' && s.grams > 0) return { kind: 'placed', grams: s.grams, placement: s.placement };
  return { kind: 'empty' };
}

/**
 * Who weighs with the connected scale (Settings scale_returns): "on" everyone, "crew" crew only (to try it out),
 * anything else nobody (they type the weight from a kitchen scale, as before).
 */
export function scaleReturnsFor(db: SettingsDb, role: 'member' | 'crew' | 'ic'): boolean {
  return modeIsOnFor(setting(db, 'scale_returns'), role);
}

/** An "on / crew / off" setting: on for everyone, crew for crew only, anything else for nobody. */
export function modeIsOnFor(value: string, role: 'member' | 'crew' | 'ic'): boolean {
  const v = value.trim().toLowerCase();
  return v === 'on' || (v === 'crew' && role !== 'member');
}

/** Copies row tolerance_g if set; else Settings tolerance_scale_g; else 3 g. */
export function scaleToleranceFor(db: SettingsDb, copyToleranceG: number | null): number {
  if (copyToleranceG !== null && copyToleranceG >= 0) return copyToleranceG;
  const raw = setting(db, 'tolerance_scale_g');
  const n = Number(raw);
  return raw !== '' && Number.isFinite(n) && n >= 0 ? n : DEFAULT_SCALE_TOLERANCE_G;
}

/** The id of a zero the scale should do now, if any. */
export function pendingZero(c: ScaleCommand | null, now: number): string | null {
  return c && c.doneAt === null && now - c.at <= ZERO_WAIT_MS ? c.id : null;
}

export function zeroView(c: ScaleCommand | null, now: number): ZeroView | null {
  if (!c || now - c.at > ZERO_SHOWN_MS) return null;
  return { id: c.id, state: c.doneAt !== null ? 'done' : now - c.at <= ZERO_WAIT_MS ? 'waiting' : 'failed' };
}

export const isZeroId = (v: unknown): v is string => typeof v === 'string' && /^Z-[\w-]{1,24}$/.test(v);

/**
 * A report from the scale (already key-checked): keep the state, mark a zero done if the scale says it did it,
 * and answer with a zero to do now, if crew asked for one.
 */
export function takeReport(store: ScaleStore, body: Record<string, unknown>): { ok: true; zero: string | null } | null {
  const report = parseScaleReport(body);
  if (!report) return null;
  const now = store.now();
  const next = applyReport(store.state(), report, now);
  const rssi = parseScaleDiag(body).rssi;
  if (rssi !== null) next.rssi = rssi;
  store.putState(next);
  const cmd = store.command();
  if (cmd && cmd.doneAt === null && isZeroId(body.zeroed) && body.zeroed === cmd.id) store.putCommand({ ...cmd, doneAt: now });
  return { ok: true, zero: pendingZero(store.command(), now) };
}

// ---- The scale log: a history of the scale coming online, going off, restarting and needing zeroing ----

/** What the scale says about its own health with each report (all optional: older firmware sends none). */
export interface ScaleDiag {
  /** Wi-Fi signal, dBm (-30 strong … -80 weak). */
  rssi: number | null;
  /** Seconds since the scale started. */
  upS: number | null;
  /** Times Wi-Fi dropped since it started. */
  drops: number | null;
  /** Why Wi-Fi last dropped, in words ("signal lost", "wrong password", …). */
  why: string;
  /** Why it last started ("power", "brownout", "no wifi", "app unreachable", …). */
  boot: string;
}

const num = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null;
const words = (v: unknown): string => (typeof v === 'string' && /^[a-z0-9 -]{1,24}$/i.test(v) ? v : '');

export function parseScaleDiag(body: Record<string, unknown>): ScaleDiag {
  return {
    rssi: num(body.rssi, -127, 0),
    upS: num(body.up, 0, 1e9),
    drops: num(body.drops, 0, 1e6),
    why: words(body.why),
    boot: words(body.boot),
  };
}

export type ScaleStatus = 'online' | 'needs zeroing' | 'offline';

/** What the log last wrote, kept by the backend (script cache), so it only writes when something changes. */
export interface ScaleLogMemo {
  status: ScaleStatus;
  upS: number | null;
  rssi: number | null;
  seenAt: number;
}

/** One row of the scale log. */
export interface ScaleLogEntry {
  event: 'online' | 'offline' | 'restarted' | 'needs zeroing' | 'zeroed';
  /** When the scale last reported (epoch ms). */
  lastSeenAt: number;
  details: string;
}

function duration(s: number): string {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function diagText(d: ScaleDiag): string {
  const parts: string[] = [];
  if (d.boot) parts.push(`started by: ${d.boot}`);
  if (d.upS !== null) parts.push(`up ${duration(d.upS)}`);
  if (d.rssi !== null) parts.push(`signal ${d.rssi} dBm${d.rssi < WEAK_SIGNAL_DBM ? ' (weak)' : ''}`);
  if (d.drops) parts.push(`Wi-Fi dropped ${d.drops}x${d.why ? ` (last: ${d.why})` : ''}`);
  return parts.join(', ');
}

/** After a report: the rows to log (it came online, restarted, needs zeroing, was zeroed) and the new memo. */
export function logAfterReport(memo: ScaleLogMemo | null, s: ScaleState, d: ScaleDiag, now: number): { entries: ScaleLogEntry[]; memo: ScaleLogMemo } {
  const status: ScaleStatus = s.needsTare ? 'needs zeroing' : 'online';
  const entries: ScaleLogEntry[] = [];
  const add = (event: ScaleLogEntry['event'], details: string) => entries.push({ event, lastSeenAt: now, details });
  if (!memo || memo.status === 'offline') add('online', diagText(d));
  else if (memo.upS !== null && d.upS !== null && d.upS < memo.upS) add('restarted', diagText(d));
  if (status === 'needs zeroing' && memo?.status !== 'needs zeroing') add('needs zeroing', `reads ${s.grams} g`);
  if (status === 'online' && memo?.status === 'needs zeroing') add('zeroed', '');
  return { entries, memo: { status, upS: d.upS, rssi: d.rssi, seenAt: now } };
}

/** Every minute: the "offline" row once the scale has gone quiet, and the new memo. */
export function logIfOffline(memo: ScaleLogMemo | null, s: ScaleState | null, now: number): { entry: ScaleLogEntry; memo: ScaleLogMemo } | null {
  if (!memo || memo.status === 'offline' || isOnline(s, now)) return null;
  const quiet = Math.round((now - memo.seenAt) / 1000);
  const details = [`nothing heard for ${duration(quiet)}`, memo.rssi !== null ? `last signal ${memo.rssi} dBm` : ''].filter(Boolean).join(', ');
  return { entry: { event: 'offline', lastSeenAt: memo.seenAt, details }, memo: { ...memo, status: 'offline' } };
}

/** Where the backend keeps scale data (the script cache on Apps Script, memory in tests and the mock). */
export interface ScaleStore {
  state(): ScaleState | null;
  putState(s: ScaleState): void;
  capture(weighId: string): WeighCapture | null;
  putCapture(c: WeighCapture): void;
  /** Adds one to the tries kept under `key` (forgotten after an hour) and gives the new count. */
  countTry(key: string): number;
  /** Crew's last "Zero the scale". */
  command(): ScaleCommand | null;
  putCommand(c: ScaleCommand): void;
  /** Wait a moment (Apps Script: Utilities.sleep). */
  pause(ms: number): void;
  now(): number;
}

export function memoryScaleStore(start?: ScaleState | null, clock: () => number = () => Date.now()): ScaleStore & { captures: Map<string, WeighCapture> } {
  let state: ScaleState | null = start ?? null;
  let command: ScaleCommand | null = null;
  const captures = new Map<string, WeighCapture>();
  const tries = new Map<string, number>();
  let skew = 0;
  return {
    captures,
    state: () => state,
    putState: (s) => void (state = s),
    capture: (id) => captures.get(id) ?? null,
    putCapture: (c) => void captures.set(c.weighId, c),
    countTry: (key) => {
      const n = (tries.get(key) ?? 0) + 1;
      tries.set(key, n);
      return n;
    },
    command: () => command,
    putCommand: (c) => void (command = c),
    pause: (ms) => void (skew += ms),
    now: () => clock() + skew,
  };
}
