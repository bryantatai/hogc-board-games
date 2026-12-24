import { describe, expect, it } from 'vitest';
import { readStickersHash, stickersPageUrl } from './sticker-link.ts';
import { SIZE, printable, stickerPdf, titleLines } from './sticker-pdf.ts';

const text = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');
const items = (count: number) => Array.from({ length: count }, (_, i) => ({ code: `CDN-${String.fromCharCode(65 + i)}`, title: 'Codenames' }));

describe('sticker PDF', () => {
  it('A4, eight a page, 89 × 58 mm cards with a 48 mm QR', () => {
    expect(SIZE).toMatchObject({ pageW: 210, pageH: 297, cardW: 89, cardH: 58, qr: 48 });
    expect(text(stickerPdf(items(8)))).toContain('/Count 1 ');
    const nine = text(stickerPdf(items(9)));
    expect(nine).toContain('/Count 2 ');
    expect(nine).toContain('/MediaBox [0 0 595.276 841.89]');
    expect(nine.match(/\(Scan to borrow\)/g)).toHaveLength(9);
  });
  it('the cross-reference table points at every object', () => {
    const pdf = text(stickerPdf(items(9)));
    const offsets = [...pdf.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(pdf.slice(o, o + 10)).toContain(`${i + 1} 0 obj`));
    expect(Number(/startxref\n(\d+)/.exec(pdf)![1])).toBe(pdf.indexOf('xref\n0 '));
  });
  it('titles: brackets are escaped, curly quotes straightened, long words shrink to fit', () => {
    expect(text(stickerPdf([{ code: 'NFR-A', title: 'No Filter (Red Box)' }]))).toMatch(/\\\(Red/);
    expect(printable('Cheater’s 游戏 Édition')).toBe("Cheater's Édition");
    expect(titleLines('Codenames', 85)).toEqual({ size: 13, lines: ['Codenames'] });
    expect(titleLines('Supercalifragilisticexpialidocious', 85).size).toBeLessThan(13);
  });
});

describe('sticker page address', () => {
  it('round-trips the title and codes', () => {
    const url = stickersPageUrl('Uno & Co #2', ['UNO-A', 'UNO-B']);
    expect(url).toContain('/hogc-board-games/stickers.html#');
    expect(readStickersHash(new URL(url).hash)).toEqual({ title: 'Uno & Co #2', codes: ['UNO-A', 'UNO-B'] });
  });
  it('drops anything that is not a sticker code, and repeats', () => {
    expect(readStickersHash('#codes=cdn-b,CDN-B,<img>,a/b&title=x').codes).toEqual(['CDN-B']);
    expect(readStickersHash('').codes).toEqual([]);
  });
});
