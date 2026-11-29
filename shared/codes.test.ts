import { describe, expect, it } from 'vitest';
import {
  basePrefix,
  codeFromScan,
  codeFromStartParam,
  normaliseCode,
  startParamForCode,
  stickerUrl,
  uniquePrefix,
} from './codes.ts';
import { telegramStartLink } from './constants.ts';

describe('normaliseCode', () => {
  it.each([
    ['CDN-B', 'CDN-B'],
    ['cdn-b', 'CDN-B'],
    [' cdn-b ', 'CDN-B'],
    ['NFR-19', 'NFR-19'],
  ])('%j → %j', (input, want) => expect(normaliseCode(input)).toBe(want));

  it.each(['', 'C', 'CDN_B', 'CDN B', '<script>', 'A'.repeat(13), '../etc'])('%j is not a code', (input) => {
    expect(normaliseCode(input)).toBeNull();
  });
  it('rejects non-strings', () => expect(normaliseCode(42)).toBeNull());
});

describe('start parameters and stickers', () => {
  it('reads c_<CODE> and nothing else', () => {
    expect(codeFromStartParam('c_CDN-B')).toBe('CDN-B');
    expect(codeFromStartParam('c_cdn-b')).toBe('CDN-B');
    expect(codeFromStartParam('x_CDN-B')).toBeNull();
    expect(codeFromStartParam('c_')).toBeNull();
    expect(startParamForCode('CDN-B')).toBe('c_CDN-B');
  });

  it('builds the sticker URL and the Telegram link', () => {
    expect(stickerUrl('CDN-B')).toBe('https://bryantatai.github.io/hogc-board-games/c/CDN-B');
    expect(telegramStartLink('c_CDN-B')).toBe('https://t.me/hogc_boardgames_bot?startapp=c_CDN-B');
    expect(telegramStartLink('')).toBe('https://t.me/hogc_boardgames_bot?startapp');
    expect(telegramStartLink('bad param!')).toBe('https://t.me/hogc_boardgames_bot?startapp');
  });
});

describe('codeFromScan', () => {
  it.each([
    ['https://bryantatai.github.io/hogc-board-games/c/CDN-B', 'CDN-B'],
    ['https://bryantatai.github.io/hogc-board-games/c/cdn-b/', 'CDN-B'],
    ['HTTPS://BRYANTATAI.GITHUB.IO/hogc-board-games/c/CDN-B?x=1', 'CDN-B'],
    ['https://t.me/hogc_boardgames_bot?startapp=c_CDN-B', 'CDN-B'],
    ['cdn-b', 'CDN-B'],
  ])('%s → %s', (text, want) => expect(codeFromScan(text)).toBe(want));

  it.each([
    'https://evil.example/hogc-board-games/c/CDN-B',
    'https://bryantatai.github.io/other/c/CDN-B',
    'https://t.me/other_bot?startapp=c_CDN-B',
    'WIFI:S:church;;',
    'not a code at all',
  ])('%s is not one of our stickers', (text) => expect(codeFromScan(text)).toBeNull());
});

describe('game prefixes', () => {
  it.each([
    ['Codenames', 'CDN'],
    ['Avalon', 'AVL'],
    ['Coup', 'COP'],
    ['Uno', 'UNO'],
    ['Checkers', 'CHK'],
    ['Secret Hitler', 'SCH'],
    ['Sushi Go', 'SHG'],
    ['Ticket to Ride', 'TTR'],
    ["We're Not Really Strangers", 'WNR'],
    ['The Resistance', 'RST'],
    ['The Game', 'GAM'],
    ['Connect 4', 'CN4'],
    ['Team 3 (Pink)', 'T3P'],
    ['Go', 'GOX'],
  ])('%s → %s', (title, want) => expect(basePrefix(title)).toBe(want));

  it('picks the next free prefix on a clash, and is stable', () => {
    const taken = new Set(['CDN']);
    expect(uniquePrefix('Codenames', taken)).toBe('CDC');
    expect(uniquePrefix('Codenames', taken)).toBe('CDC');
    expect(uniquePrefix('Codenames', new Set())).toBe('CDN');
  });
});
