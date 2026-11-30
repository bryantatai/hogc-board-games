import { describe, expect, it } from 'vitest';
import { browseView, pitchOf } from './browse.ts';
import type { CopyRow, GameRow } from './rows.ts';
import { memoryDb } from './views.ts';

const game = (id: string, title: string, rank: number, pitch = 'A hook.'): GameRow => ({
  game_id: id, title, players: '2-8', minutes: '15', mood: 'party', pitch, loans_rank: rank, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true,
});
const copy = (code: string): CopyRow => ({
  code, game_id: code.split('-')[0]!, set_letter: '', shelf: 'A1', weight_g: 1, tolerance_g: null, status: 'Active', status_reason: '', updated_at: '',
});
const games = [game('AAA', 'A', 1), game('BBB', 'B', 2, '(Game not identified: x)'), game('CCC', 'C', 3), game('DDD', 'D', 4), game('EEE', 'E', 5), game('FFF', 'F', 6)];
const copies = games.map((g) => copy(`${g.game_id}-A`));

describe('browse: hooks and featured', () => {
  it('catalogue notes are not hooks', () => {
    expect(pitchOf('  Draw cards.  ')).toBe('Draw cards.');
    expect(pitchOf('(Game not identified: the catalogue …)')).toBe('');
  });

  it('featured = the most borrowed games that have a hook, when crew picked none', () => {
    const b = browseView(memoryDb({ games, copies }), '1', new Date());
    expect(b.featured).toEqual(['AAA', 'CCC', 'DDD', 'EEE']);
    expect(b.crewPicks).toBe(false);
    expect(b.games[0]!.pitch).toBe('A hook.');
  });

  it('crew picks from Settings "featured" win (unknown ids ignored)', () => {
    const b = browseView(memoryDb({ games, copies, settings: [{ key: 'featured', value: 'eee, zzz,ccc' }] }), '1', new Date());
    expect(b.featured).toEqual(['EEE', 'CCC']);
    expect(b.crewPicks).toBe(true);
  });
});
