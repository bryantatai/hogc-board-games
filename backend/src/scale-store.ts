// The connected scale's readings live in the script cache, not the Sheet: they change every time a box goes on or
// comes off, and only matter for a few minutes. The scale checks in every few seconds, which puts the state back if
// the cache ever drops it.
import type { ChangeLog } from '../../shared/actions.ts';
import {
  keyMatches,
  logAfterReport,
  logIfOffline,
  parseScaleDiag,
  takeReport,
  type ScaleCommand,
  type ScaleLogEntry,
  type ScaleLogMemo,
  type ScaleState,
  type ScaleStore,
  type WeighCapture,
} from '../../shared/scale.ts';
import { sgtIso } from '../../shared/time.ts';
import { withScriptLock } from './sheet.ts';

const STATE_KEY = 'scale:state:v1';
const COMMAND_KEY = 'scale:cmd:v1';
const CHANGED_KEY = 'live:changed:v1';
const capKey = (id: string) => `scale:cap:v1:${id}`;
const tryKey = (key: string) => `scale:try:v1:${key}`;
const SIX_HOURS = 21_600;

function parse<T>(text: string | null): T | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function cacheScaleStore(): ScaleStore {
  const cache = CacheService.getScriptCache();
  return {
    state: () => parse<ScaleState>(cache.get(STATE_KEY)),
    putState: (s) => cache.put(STATE_KEY, JSON.stringify(s), SIX_HOURS),
    capture: (id) => parse<WeighCapture>(cache.get(capKey(id))),
    putCapture: (c) => cache.put(capKey(c.weighId), JSON.stringify(c), 3_600),
    countTry: (key) => {
      const n = (Number(cache.get(tryKey(key))) || 0) + 1;
      cache.put(tryKey(key), String(n), 3_600);
      return n;
    },
    command: () => parse<ScaleCommand>(cache.get(COMMAND_KEY)),
    putCommand: (c) => cache.put(COMMAND_KEY, JSON.stringify(c), 900),
    pause: (ms) => Utilities.sleep(ms),
    now: () => Date.now(),
  };
}

/**
 * The "something changed" stamp an open crew dashboard watches. Moved on by every write through the app and by
 * hand edits in the Sheet (onEdit / onSheetChange). If the cache drops it, the next read starts a new one, which
 * also makes open dashboards reload once.
 */
export function cacheChangeLog(): ChangeLog {
  const cache = CacheService.getScriptCache();
  // Always a new value, even for two writes in the same millisecond.
  const next = () => String(Math.max(Date.now(), (Number(cache.get(CHANGED_KEY)) || 0) + 1));
  return {
    stamp: () => {
      const v = cache.get(CHANGED_KEY);
      if (v) return v;
      const fresh = next();
      cache.put(CHANGED_KEY, fresh, SIX_HOURS);
      return fresh;
    },
    bump: () => cache.put(CHANGED_KEY, next(), SIX_HOURS),
  };
}

/**
 * POST {action:"scale.report", key, …} from the scale. Checked against the SCALE_KEY script property.
 * The answer tells the scale to zero itself when crew asked for it ({zero: id}).
 * `log` writes the scale log; it only touches the Sheet when something changed (online, restarted, zeroing).
 */
export function handleScaleReport(
  body: Record<string, unknown>,
  scaleKey: string,
  store: ScaleStore,
  log?: ScaleLog,
): { ok: boolean; code?: string; zero?: string | null } {
  if (!keyMatches(body.key, scaleKey)) return { ok: false, code: 'unauthorized' };
  const out = takeReport(store, body);
  if (!out) return { ok: false, code: 'invalid' };
  const s = store.state();
  if (log && s) {
    try {
      const { entries, memo } = logAfterReport(log.memo(), s, parseScaleDiag(body), store.now());
      if (entries.length > 0) log.write(entries);
      log.putMemo(memo);
    } catch (err) {
      console.warn(`scale log: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return out;
}

// ---- The scale log: a ScaleLog tab, apart from the app's own tabs, written only when something changes ----

const LOG_MEMO_KEY = 'scale:logmemo:v1';
export const SCALE_LOG_TAB = 'ScaleLog';
const SCALE_LOG_HEADERS = ['at', 'event', 'last_seen', 'details'];

export interface ScaleLog {
  memo(): ScaleLogMemo | null;
  putMemo(m: ScaleLogMemo): void;
  write(entries: ScaleLogEntry[]): void;
}

export function sheetScaleLog(book: () => GasSpreadsheet): ScaleLog {
  const cache = CacheService.getScriptCache();
  return {
    memo: () => parse<ScaleLogMemo>(cache.get(LOG_MEMO_KEY)),
    putMemo: (m) => cache.put(LOG_MEMO_KEY, JSON.stringify(m), SIX_HOURS),
    write: (entries) =>
      withScriptLock(() => {
        const b = book();
        let sheet = b.getSheetByName(SCALE_LOG_TAB);
        if (!sheet) {
          sheet = b.insertSheet(SCALE_LOG_TAB);
          sheet.getRange(1, 1, 1, SCALE_LOG_HEADERS.length).setValues([SCALE_LOG_HEADERS]);
        }
        const at = sgtIso();
        // Text only, made by the backend from checked words and numbers (no formulas can get in).
        const rows = entries.map((e) => [at, e.event, sgtIso(new Date(e.lastSeenAt)), e.details]);
        const first = sheet.getLastRow() + 1;
        const range = sheet.getRange(first, 1, rows.length, SCALE_LOG_HEADERS.length);
        range.setNumberFormat('@');
        range.setValues(rows);
        for (const e of entries) console.info(`scale ${e.event}${e.details ? `: ${e.details}` : ''}`);
      }),
  };
}

/** Every minute (from sendQueued): writes "offline" once the scale has gone quiet. Never throws. */
export function logScaleIfOffline(log: ScaleLog, store: ScaleStore): void {
  try {
    const out = logIfOffline(log.memo(), store.state(), store.now());
    if (!out) return;
    log.write([out.entry]);
    log.putMemo(out.memo);
  } catch (err) {
    console.warn(`scale log: ${err instanceof Error ? err.message : String(err)}`);
  }
}
