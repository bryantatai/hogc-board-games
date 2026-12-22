import { describe, expect, it } from 'vitest';
import { browseView, dailyFeatured, maxPlayers, minMinutes, pitchOf, type BrowseGame } from './browse.ts';
import type { CopyRow, GameRow } from './rows.ts';
import { memoryDb } from './views.ts';

const game = (id: string, title: string, rank: number, over: Partial<GameRow> = {}): GameRow => ({
  game_id: id, title, players: '2-8', minutes: '30', mood: 'party', pitch: 'A hook.', loans_rank: rank, hook_url: '', hook_title: '',
  hook_ok: false, howto_url: '', howto_title: '', howto_ok: false, box_photo_file_id: '', active: true, ...over,
});
const copy = (code: string, over: Partial<CopyRow> = {}): CopyRow => ({
  code, game_id: code.split('-')[0]!, set_letter: '', shelf: 'A1', weight_g: 1, tolerance_g: null, status: 'Active', status_reason: '', updated_at: '', location: '', ...over,
});
const moods = ['fast', 'party', 'brainy', 'liars', 'talk', 'mystery'];
const games = Array.from({ length: 20 }, (_, i) =>
  game(`G${String(i).padStart(2, '0')}`, `Game ${i}`, i + 1, { mood: moods[i % 6]!, minutes: i % 4 === 0 ? '10' : '45', pitch: i === 3 ? '(Game not identified)' : 'A hook.' }),
);
const copies = games.map((g) => copy(`${g.game_id}-A`));
const NOW = new Date('2026-12-01T04:00:00Z');

describe('browse helpers', () => {
  it('hooks, players, minutes', () => {
    expect(pitchOf('  Draw cards.  ')).toBe('Draw cards.');
    expect(pitchOf('(Game not identified: …)')).toBe('');
    expect([maxPlayers('5-10'), maxPlayers('3+'), maxPlayers('2'), maxPlayers('')]).toEqual([10, 99, 2, 0]);
    expect([minMinutes('10-30'), minMinutes('15'), minMinutes('flexible')]).toEqual([10, 15, Infinity]);
  });
});

describe('Featured: the daily mix', () => {
  const view = (over: Parameters<typeof memoryDb>[0] = {}, now = NOW) => browseView(memoryDb({ games, copies, ...over }), '1', now);

  it('five different games: a top borrow, a hidden gem, a quick one, then other moods; only games with a hook', () => {
    const f = view().featured;
    expect(f).toHaveLength(5);
    expect(new Set(f.map((x) => x.gameId)).size).toBe(5);
    expect(f[0]).toMatchObject({ kind: 'top', rank: expect.any(Number) });
    expect(f[0]!.rank).toBeLessThanOrEqual(5);
    expect(f.map((x) => x.kind)).toContain('gem');
    expect(f.map((x) => x.kind)).toContain('quick');
    expect(f.map((x) => x.gameId)).not.toContain('G03');
    const gem = f.find((x) => x.kind === 'gem')!;
    expect(Number(gem.gameId.slice(1))).toBeGreaterThanOrEqual(10);
  });

  it('the same all day for everyone, and a different mix on another day', () => {
    const a = view().featured;
    expect(view({}, new Date('2026-12-01T15:00:00Z')).featured).toEqual(a);
    const days = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((d) => view({}, new Date(`${d}T04:00:00Z`)).featured.map((x) => x.gameId).join());
    expect(new Set([a.map((x) => x.gameId).join(), ...days]).size).toBeGreaterThan(1);
  });

  it('crew picks come first; a new arrival shows up for 30 days', () => {
    const f = view({
      settings: [{ key: 'featured', value: 'g07' }],
      copies: [...copies.slice(0, 19), copy('G19-A', { status_reason: 'Added (crew)', updated_at: '2026-11-20T10:00:00+08:00' })],
    }).featured;
    expect(f[0]).toEqual({ gameId: 'G07', kind: 'pick' });
    expect(f).toContainEqual({ gameId: 'G19', kind: 'new' });
  });

  it('games with a free copy come first', () => {
    const top5 = games.slice(0, 5).map((g, i) => ({ gameId: g.game_id, title: g.title, players: '', minutes: '45', mood: '', rank: i + 1, free: i === 4 ? 1 : 0, total: 1, shelf: '', pitch: 'x', boxPhoto: false }) as BrowseGame);
    expect(dailyFeatured(top5, [], new Set(), '2026-12-01')[0]).toEqual({ gameId: 'G04', kind: 'top', rank: 5 });
  });
});
