import { describe, expect, it } from 'vitest';
import { DEFAULT_PLACES, cleanLocation, placeText, placesOf } from './places.ts';
import type { CopyRow } from './rows.ts';
import { memoryDb } from './views.ts';

const copy = (code: string, location: string): CopyRow => ({
  code, game_id: code.split('-')[0]!, set_letter: '', shelf: '?', weight_g: 1, tolerance_g: null, status: 'Active', status_reason: '', updated_at: '', location,
});
const db = (locations: string | null, copies: CopyRow[] = []) =>
  memoryDb({ copies, settings: locations === null ? [] : [{ key: 'locations', value: locations }] });

describe('places', () => {
  it('Helpdesk Cupboard and Games Cart when Settings has no list (or a blank one)', () => {
    expect(placesOf(db(null))).toEqual([...DEFAULT_PLACES]);
    expect(placesOf(db(' , '))).toEqual(['Helpdesk Cupboard', 'Games Cart']);
  });

  it('Settings "locations" first, then other places typed on boxes, without repeats in another case', () => {
    const copies = [copy('AAA-A', 'Music Room'), copy('BBB-A', 'games cart'), copy('CCC-A', ''), copy('DDD-A', 'Music Room')];
    expect(placesOf(db(' Games Cart ,  Level 3   Lounge ', copies))).toEqual(['Games Cart', 'Level 3 Lounge', 'Music Room']);
  });

  it('a place is one tidy line of at most 40 characters', () => {
    expect(cleanLocation('  Games\n Cart ')).toBe('Games Cart');
    expect(cleanLocation('x'.repeat(50))).toHaveLength(40);
  });

  it('reads "Games Cart · B3", "Games Cart", "shelf B3", or nothing', () => {
    expect(placeText('Games Cart', 'B3')).toBe('Games Cart · B3');
    expect(placeText('Games Cart', '?')).toBe('Games Cart');
    expect(placeText('', 'B3')).toBe('shelf B3');
    expect(placeText(undefined, '?')).toBe('');
  });
});
