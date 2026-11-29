import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.ts';

describe('parseCsv', () => {
  it('reads quoted fields with commas, doubled quotes and line breaks', () => {
    const text = 'game,pitch,n\r\nA,"Hello, world",1\r\nB,"Say ""hi""\nthen go",2\n\n';
    expect(parseCsv(text)).toEqual([
      { game: 'A', pitch: 'Hello, world', n: '1' },
      { game: 'B', pitch: 'Say "hi"\nthen go', n: '2' },
    ]);
  });

  it('fills missing trailing fields with blanks and ignores a BOM', () => {
    expect(parseCsv('﻿a,b,c\n1')).toEqual([{ a: '1', b: '', c: '' }]);
  });

  it('returns nothing for an empty file', () => {
    expect(parseCsv('')).toEqual([]);
  });
});
