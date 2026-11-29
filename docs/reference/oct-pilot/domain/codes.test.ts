// codes.test.ts · BR-01; QA tables B-CODE and B-BADURL (test-cases.md 1.3, 1.4); L-03
import { describe, expect, it } from 'vitest';
import type { QrId } from '@/lib/sheets/adapter';
import { displayCode, fromShortCode, isOurQr, parseCode, qrContent, shortCode, stickerPath } from './codes';

describe('parseCode (BR-01)', () => {
  it.each([
    '/g/BG-012-B', '/g/bg-012-b', '/G/BG-012-B', '/g/bg012b', '/g/BG-12-B', '/g/bg-12-b', '/g/BG-012-B/', '/g/BG%2D012%2DB',
  ])('B-CODE address %s → BG-012-B', (input) => {
    expect(parseCode(input)).toBe('BG-012-B');
  });

  it.each([
    ['bg 012 b', 'BG-012-B'], ['BG012B', 'BG-012-B'], ['BG 12 B', 'BG-012-B'], ['BG-012-B', 'BG-012-B'], ['bg-1-a', 'BG-001-A'],
    ['HTTPS://BGQR.EXAMPLE/G/BG-012-B', 'BG-012-B'],
  ])('B-CODE typed %s → %s', (input, want) => {
    expect(parseCode(input)).toBe(want);
  });

  it.each([
    '/g/', '/g/hello', '/g/BG-012', '/g/BG-0123-B', '/g/' + 'A'.repeat(2000), '/g/<script>alert(1)</script>',
    '/g/%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E', '/g/BG-012-B-extra', '/g/..%2F..%2Fapi%2F__test%2Fclock', '', 'https://bgqr.example/',
  ])('B-BADURL %s → no code (unknown page)', (input) => {
    expect(parseCode(input)).toBeNull();
  });

  it('BG%2D999%2DZ is a well-formed code that the catalogue simply does not have', () => {
    expect(parseCode('/g/BG%2D999%2DZ')).toBe('BG-999-Z');
  });

  it('shows a bad code back as plain text, cut to 20 characters', () => {
    expect(displayCode('A'.repeat(2000))).toHaveLength(20);
    expect(displayCode('%3Cimg%3E')).toBe('<img>');
  });
});

describe('stickers and scanner (L-03, BOR-15 AC6)', () => {
  const q = 'BG-012-B' as QrId;
  it('prints the address in lower case in the pilot (L-03)', () => {
    expect(stickerPath(q)).toBe('/g/bg-012-b');
    expect(qrContent('https://bgqr.example/', q)).toBe('https://bgqr.example/g/bg-012-b');
    expect(qrContent('https://bgqr.example', q, true)).toBe('https://bgqr.example/g/BG-012-B');
  });
  it('recognises our stickers and refuses other QR codes', () => {
    expect(isOurQr('https://bgqr.example/g/bg-012-b', 'https://bgqr.example')).toBe('BG-012-B');
    expect(isOurQr('https://evil.example/g/bg-012-b', 'https://bgqr.example')).toBe('not_ours');
    expect(isOurQr('https://bgqr.example/other', 'https://bgqr.example')).toBe('not_ours');
    expect(isOurQr('BG-012-B', 'https://bgqr.example')).toBe('BG-012-B');
    expect(isOurQr('WIFI:S:church;;', 'https://bgqr.example')).toBe('not_ours');
  });
  it('round-trips the bag short form', () => {
    expect(shortCode(q)).toBe('012B');
    expect(fromShortCode('012B')).toBe(q);
    expect(fromShortCode('12B')).toBeNull();
  });
});
