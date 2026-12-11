// The connected scale's readings live in the script cache, not the Sheet: they change every time a box goes on or
// comes off, and only matter for a few minutes. The scale checks in every few seconds, which puts the state back if
// the cache ever drops it.
import type { ChangeLog } from '../../shared/actions.ts';
import { keyMatches, takeReport, type ScaleCommand, type ScaleState, type ScaleStore, type WeighCapture } from '../../shared/scale.ts';

const STATE_KEY = 'scale:state:v1';
const COMMAND_KEY = 'scale:cmd:v1';
const CHANGED_KEY = 'live:changed:v1';
const capKey = (id: string) => `scale:cap:v1:${id}`;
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
 */
export function handleScaleReport(body: Record<string, unknown>, scaleKey: string, store: ScaleStore): { ok: boolean; code?: string; zero?: string | null } {
  if (!keyMatches(body.key, scaleKey)) return { ok: false, code: 'unauthorized' };
  return takeReport(store, body) ?? { ok: false, code: 'invalid' };
}
