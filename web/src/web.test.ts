import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Launch } from './tg.ts';
import type { Browse, BrowseGame, BorrowResult } from '../../shared/api.ts';
import { firstView, knownGame, withBorrowed, withReturned } from './app.tsx';
import { readCachedSession, writeCachedSession } from './browse-cache.ts';
import { coverLayout, paletteFor } from './components/Cover.tsx';
import { isApiUrl } from './config.ts';
import { minutesText, playersText } from './copy.ts';

describe('config.json API URL', () => {
  it.each([
    'https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec',
    'https://script.google.com/a/macros/church.org/s/AKfycbx1234567890abcdefghij/exec',
  ])('accepts %s', (u) => expect(isApiUrl(u)).toBe(true));

  it.each(['REPLACE_WITH_APPS_SCRIPT_EXEC_URL', 'http://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec', 'https://evil.example/exec', 42])(
    'rejects %j',
    (u) => expect(isApiUrl(u)).toBe(false),
  );

  it('the committed config.json holds an API address', () => {
    const cfg = JSON.parse(readFileSync(new URL('../public/config.json', import.meta.url), 'utf8')) as { apiUrl: string };
    expect(typeof cfg.apiUrl).toBe('string');
  });
});

describe('first screen', () => {
  const launch = (over: Partial<Launch>): Launch => ({
    inTelegram: true, initData: 'x', startParam: '', version: '8.0', platform: 'ios', firstName: 'Jia Hui', userId: '100000001', allowsWriteToPm: true, ...over,
  });

  it('picks the screen from how the app was opened', () => {
    expect(firstView(launch({ inTelegram: false, startParam: 'c_CDN-B' }), true)).toEqual({ name: 'outside', startParam: 'c_CDN-B' });
    expect(firstView(launch({}), false)).toMatchObject({ name: 'problem', kind: 'setup' });
    expect(firstView(launch({}), true)).toEqual({ name: 'home' });
    expect(firstView(launch({ startParam: 'c_cdn-b' }), true)).toEqual({ name: 'loading', code: 'CDN-B', slow: false, from: 'start' });
    expect(firstView(launch({ startParam: 'c_TOO-LONG-CODE-X' }), true)).toMatchObject({ name: 'unknown', shown: 'TOO-LONG-CODE-X' });
    expect(firstView(launch({ startParam: 'hello' }), true)).toMatchObject({ name: 'unknown' });
  });
});

describe('display helpers', () => {
  it('formats players and minutes', () => {
    expect(playersText('3-4 (catalogue)')).toBe('3–4');
    expect(minutesText('15')).toBe('15 min');
    expect(minutesText('30-60')).toBe('30–60 min');
    expect(minutesText('flexible')).toBe('Any length');
    expect(minutesText('(n/a)')).toBe('');
  });

  it('gives each game stable cover colours and wraps long titles', () => {
    expect(paletteFor('CDN')).toEqual(paletteFor('CDN'));
    expect(coverLayout("We're Not Really Strangers").lines).toEqual(["WE'RE NOT", 'REALLY', 'STRANGERS']);
  });
});

describe('styles', () => {
  it('never sizes with a bare 100vh (only as the fallback of --tg-viewport-stable-height)', () => {
    const dir = new URL('./', import.meta.url);
    const css = readdirSync(dir, { recursive: true })
      .filter((f) => String(f).endsWith('.css'))
      .map((f) => readFileSync(new URL(String(f), dir), 'utf8'))
      .join('\n')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    const uses = css.match(/[^\n;{]*100vh[^\n;}]*/g) ?? [];
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u).toContain('var(--tg-viewport-stable-height, 100vh)');
  });
});

import { readCachedBrowse, writeCachedBrowse } from './browse-cache.ts';
import { metaApiUrl } from './config.ts';

describe('speed helpers', () => {
  it('the browse cache is per user and ignores junk', () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const data = { games: [], mine: [], featured: [] };
    writeCachedBrowse('1', data, store);
    expect(readCachedBrowse('1', store)).toEqual(data);
    expect(readCachedBrowse('2', store)).toBeNull();
    m.set('hogc.browse.v2', '{not json');
    expect(readCachedBrowse('1', store)).toBeNull();
    expect(readCachedBrowse('', store)).toBeNull();
  });

  it('reads the API URL built into the page', () => {
    const url = 'https://script.google.com/macros/s/AKfycbxethdFK1jZujmehEEC3_j3HnCEoObuqcZY4mgg6_Abr0P1gs-qsvclA9BmkdZ0ZA1e/exec';
    const doc = (content: string | null) => ({ querySelector: () => (content === null ? null : { getAttribute: () => content }) }) as unknown as Document;
    expect(metaApiUrl(doc(url))).toBe(url);
    expect(metaApiUrl(doc('https://evil.example/exec'))).toBeNull();
    expect(metaApiUrl(doc(null))).toBeNull();
  });
});

describe('speed: what shows before the server answers', () => {
  const game = (gameId: string, title: string, free: number, total: number): BrowseGame => ({
    gameId, title, players: '2-4', minutes: '30', mood: 'party', rank: null, free, total, shelf: 'A1', location: '', pitch: '', boxPhoto: false,
  });
  const browse: Browse = {
    games: [game('CDN', 'Codenames (renamed)', 2, 2), game('ZZQ', 'Added By Crew', 1, 1)],
    mine: [{ loanId: 'L-1', code: 'ZZQ-A', title: 'Added By Crew', gameId: 'ZZQ', dueOn: '2026-12-10', overdueDays: 0 }],
    featured: [],
  };
  const borrowed = (code: string, gameId: string): BorrowResult => ({ loanId: `L-${code}`, code, title: 'Codenames', gameId, dueOn: '2026-12-10', writeAccess: 'allowed' });

  it('a scanned game is known from the last visit first, then from the built-in catalogue, else not at all', () => {
    expect(knownGame('CDN-B', browse)?.title).toBe('Codenames (renamed)');
    expect(knownGame('ZZQ-A', browse)?.title).toBe('Added By Crew');
    expect(knownGame('CDN-B', null)).toMatchObject({ gameId: 'CDN', title: 'Codenames' });
    expect(knownGame('QQQ-A', null)).toBeNull();
  });

  it('the built-in catalogue holds only public facts', () => {
    expect(Object.keys(knownGame('CDN-B', null)!).sort()).toEqual(['gameId', 'minutes', 'mood', 'players', 'title']);
  });

  it('My games has a new loan at once, and the shelf count drops', () => {
    const next = withBorrowed(browse, [borrowed('CDN-A', 'CDN'), borrowed('CDN-B', 'CDN')]);
    expect(next.mine.map((l) => l.code)).toEqual(['ZZQ-A', 'CDN-A', 'CDN-B']);
    expect(next.games[0]).toMatchObject({ free: 0, total: 2 });
    // The same answer twice (Check again) adds nothing.
    expect(withBorrowed(next, [borrowed('CDN-A', 'CDN')])).toBe(next);
  });

  it("a returned game leaves My games at once; returning someone else's changes nothing", () => {
    const next = withReturned(browse, 'ZZQ-A', 'ZZQ');
    expect(next.mine).toEqual([]);
    expect(next.games[1]).toMatchObject({ free: 1, total: 1 });
    expect(withReturned(browse, 'CDN-A', 'CDN')).toBe(browse);
  });

  it('remembers who this was (per person), and ignores anything malformed', () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
    writeCachedSession('100', { member: true, role: 'crew', writeAccess: 'allowed', scaleReturns: false, weighBorrow: false, maxGames: 30 }, store);
    expect(readCachedSession('100', store)).toMatchObject({ member: true, role: 'crew' });
    expect(readCachedSession('200', store)).toBeNull();
    box.set('hogc.session.v1', '{"u":"100","d":{"member":"yes","role":"boss"}}');
    expect(readCachedSession('100', store)).toBeNull();
  });
});
