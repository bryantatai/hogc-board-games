// The last My games / Find data on this phone, so those screens appear at once and refresh in the background.
// Kept per Telegram user; holds the public catalogue and the person's own loans only (no weights, no other names).
import type { Browse } from '../../shared/api.ts';

const KEY = 'hogc.browse.v2';

export function readCachedBrowse(userId: string, store: Pick<Storage, 'getItem'> | undefined = safeStorage()): Browse | null {
  if (!userId || !store) return null;
  try {
    const v = JSON.parse(store.getItem(KEY) ?? 'null') as { u?: string; d?: Browse } | null;
    return v && v.u === userId && v.d && Array.isArray(v.d.games) ? v.d : null;
  } catch {
    return null;
  }
}

export function writeCachedBrowse(userId: string, data: Browse, store: Pick<Storage, 'setItem'> | undefined = safeStorage()): void {
  if (!userId || !store) return;
  try {
    store.setItem(KEY, JSON.stringify({ u: userId, d: data }));
  } catch {
    // Storage full or blocked: the app just loads from the server.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
