// The last My games / Find data on this phone, so those screens appear at once and refresh in the background.
// Kept per Telegram user; holds the public catalogue and the person's own loans only (no weights, no other names).
import type { Browse, SessionData } from '../../shared/api.ts';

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

// Who this person was last time (member yet? crew?), so the crew chip and the right Borrow step show at once.
// Display only: the server checks the role again on every crew action.
const SESSION_KEY = 'hogc.session.v1';

export function readCachedSession(userId: string, store: Pick<Storage, 'getItem'> | undefined = safeStorage()): SessionData | null {
  if (!userId || !store) return null;
  try {
    const v = JSON.parse(store.getItem(SESSION_KEY) ?? 'null') as { u?: string; d?: SessionData } | null;
    const d = v && v.u === userId ? v.d : null;
    return d && typeof d.member === 'boolean' && ['member', 'crew', 'ic'].includes(d.role) ? d : null;
  } catch {
    return null;
  }
}

export function writeCachedSession(userId: string, data: SessionData, store: Pick<Storage, 'setItem'> | undefined = safeStorage()): void {
  if (!userId || !store) return;
  try {
    store.setItem(SESSION_KEY, JSON.stringify({ u: userId, d: data }));
  } catch {
    // Storage full or blocked: the app just asks the server.
  }
}
