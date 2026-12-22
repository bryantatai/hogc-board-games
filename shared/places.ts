// Where boxes are kept. A box's location ("Games Cart") is the place members look for; the shelf code ("B3") is
// extra detail inside it. Crew pick a location from Settings `locations` (or type another).
import { setting, type ReadDb } from './views.ts';

export const LOCATION_MAX = 40;

/** The places crew can tap when Settings `locations` is missing or blank (PO, 22 Dec 2026). */
export const DEFAULT_PLACES: readonly string[] = ['Helpdesk Cupboard', 'Games Cart'];

/** One tidy line of at most 40 characters. "" means not set. */
export function cleanLocation(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, LOCATION_MAX).trim();
}

/** Settings `locations` ("Helpdesk Cupboard, Games Cart"), then any other place already typed on a box. Case-blind, at most 12. */
export function placesOf(db: ReadDb): string[] {
  const listed = setting(db, 'locations').split(',').map(cleanLocation).filter(Boolean);
  const out: string[] = [];
  for (const p of [...(listed.length > 0 ? listed : DEFAULT_PLACES), ...db.copies().map((c) => c.location)]) {
    if (p && !out.some((x) => x.toLowerCase() === p.toLowerCase())) out.push(p);
  }
  return out.slice(0, 12);
}

export const hasShelf = (shelf: string | undefined) => !!shelf && shelf !== '?';

/** "Games Cart · B3", "Games Cart", "shelf B3", or "" when neither is set. With a location the word "shelf" is left out. */
export function placeText(location: string | undefined, shelf: string | undefined): string {
  if (location) return hasShelf(shelf) ? `${location} · ${shelf}` : location;
  return hasShelf(shelf) ? `shelf ${shelf}` : '';
}
