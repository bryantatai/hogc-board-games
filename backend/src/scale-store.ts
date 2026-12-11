// The connected scale's readings live in the script cache, not the Sheet: they change every time a box goes on or
// comes off, and only matter for a few minutes. The scale's heartbeat (every minute) puts the state back if the
// cache ever drops it.
import { applyReport, keyMatches, parseScaleReport, type ScaleState, type ScaleStore, type WeighCapture } from '../../shared/scale.ts';

const STATE_KEY = 'scale:state:v1';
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
    pause: (ms) => Utilities.sleep(ms),
    now: () => Date.now(),
  };
}

/** POST {action:"scale.report", key, …} from the scale. Checked against the SCALE_KEY script property. */
export function handleScaleReport(body: Record<string, unknown>, scaleKey: string, store: ScaleStore): { ok: boolean; code?: string } {
  if (!keyMatches(body.key, scaleKey)) return { ok: false, code: 'unauthorized' };
  const report = parseScaleReport(body);
  if (!report) return { ok: false, code: 'invalid' };
  store.putState(applyReport(store.state(), report, store.now()));
  return { ok: true };
}
