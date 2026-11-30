import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assignSetLetters, buildCatalogue } from './catalogue.ts';
import { CODE_PATTERN } from './codes.ts';

const csv = (name: string) => readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8');
// The FAKE sample weights (data/weights.sample.csv): same games, sets and boxes as the real file.
const cat = buildCatalogue(csv('games.csv'), csv('weights.sample.csv'), '2026-11-29T00:00:00+08:00');

describe('seed catalogue from data/*.csv', () => {
  it('has 79 games and 125 copies', () => {
    expect(cat.games).toHaveLength(79);
    expect(cat.copies).toHaveLength(125);
  });

  it('gives every game and copy a unique, valid code', () => {
    expect(new Set(cat.games.map((g) => g.game_id)).size).toBe(79);
    expect(new Set(cat.copies.map((c) => c.code)).size).toBe(125);
    for (const c of cat.copies) {
      expect(c.code).toMatch(CODE_PATTERN);
      expect(c.code).toBe(`${c.game_id}-${c.set_letter}`);
    }
  });

  it('makes CDN-B for Codenames set B, with its (sample) weight', () => {
    const c = cat.copies.find((x) => x.code === 'CDN-B');
    expect(c).toMatchObject({ game_id: 'CDN', set_letter: 'B', weight_g: 306, shelf: '?', status: 'Active' });
    expect(cat.games.find((g) => g.game_id === 'CDN')?.title).toBe('Codenames');
  });

  it('keeps codes stable (a change here means reprinted stickers)', () => {
    expect(cat.copies.map((c) => c.code).join(' ')).toMatchSnapshot();
  });

  it('reports duplicate set labels and letters unlabelled boxes', () => {
    expect(cat.warnings).toEqual([
      'Throw Throw Burrito: two boxes are labelled A; the second became TTB-B.',
      'Ramen Fury: two boxes are labelled A; the second became RMF-B.',
    ]);
    expect(cat.lettered).toContain('SCH-A');
    expect(cat.lettered).toHaveLength(40);
  });

  it('starts every video as not yet approved', () => {
    expect(cat.games.every((g) => !g.hook_ok && !g.howto_ok && g.active)).toBe(true);
  });
});

describe('assignSetLetters', () => {
  it('keeps written labels, then gives free letters to unlabelled and repeated boxes', () => {
    expect(assignSetLetters(['B', '-'])).toEqual(['B', 'A']);
    expect(assignSetLetters(['A', 'A'])).toEqual(['A', 'B']);
    expect(assignSetLetters(['-', 'A'])).toEqual(['B', 'A']);
    expect(assignSetLetters(['1', '2', '19'])).toEqual(['1', '2', '19']);
  });
});
