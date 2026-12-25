// The weighings taken before borrowing, kept on the phone until Borrow sends them (see shared/before.ts).
import type { BeforeWeight, CopyView } from '../../shared/api.ts';
import { BEFORE_MS } from '../../shared/before.ts';

export type Weighed = Omit<BeforeWeight, 'code'> & { at: number };
/** By sticker code. */
export type Before = Readonly<Record<string, Weighed>>;

/** Weighed (or skipped) recently enough. A few minutes less than the server allows, so it is never just too late. */
export const isWeighed = (w: Weighed | undefined, now = Date.now()): boolean => w !== undefined && now - w.at < BEFORE_MS - 5 * 60_000;

/** What Borrow sends for these games; nothing at all when none was weighed. */
export function weightsFor(copies: readonly Pick<CopyView, 'code'>[], before: Before): { weights?: BeforeWeight[] } {
  const weights = copies.flatMap(({ code }) => {
    const w = before[code];
    if (!w) return [];
    const { at: _, ...rest } = w;
    return [{ code, ...rest }];
  });
  return weights.length > 0 ? { weights } : {};
}

/** Forgets every weighing but the bag's: a box left behind may have been out with someone else since. */
export function bagOnly(before: Before, bag: readonly Pick<CopyView, 'code'>[]): Before {
  return Object.fromEntries(Object.entries(before).filter(([code]) => bag.some((c) => c.code === code)));
}
