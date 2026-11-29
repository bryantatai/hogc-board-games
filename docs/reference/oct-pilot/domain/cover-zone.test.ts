// cover-zone.test.ts · QA table B-COVER (test-cases.md 1.18), P-09; photo-rules (P-02, L-06, L-07); zones (UX D1)
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { LoanId, QrId, RequestId } from '@/lib/sheets/adapter';
import { coverModel, parseCoverUrl } from './cover';
import { fallbackAllowed, matchesContentType, photoFileName, photoGuidance, sniffImage } from './photo-rules';
import { parseZone } from './zones';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const DRIVE = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view';

describe('B-COVER: cover addresses', () => {
  it('blank → placeholder, no catalogue warning', () => {
    expect(parseCoverUrl('')).toEqual({ ok: true, source: null });
    expect(parseCoverUrl('   ')).toEqual({ ok: true, source: null });
  });
  it('a Drive link → a Drive cover (both link forms)', () => {
    expect(parseCoverUrl(DRIVE)).toEqual({ ok: true, source: { kind: 'drive', fileId: '1AbCdEfGhIjKlMnOpQrStUvWx' } });
    expect(parseCoverUrl('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWx')).toMatchObject({ ok: true, source: { kind: 'drive' } });
  });
  it('a public https image → a URL cover', () => {
    expect(parseCoverUrl('https://covers.example/codenames.jpg')).toEqual({ ok: true, source: { kind: 'url', url: 'https://covers.example/codenames.jpg' } });
  });
  it.each([
    'http://covers.example/x.jpg', 'javascript:alert(1)', 'data:image/png;base64,iVBOR', 'ftp://covers.example/x.jpg', 'https://',
    'cover.jpg', 'https://cov ers.example/x.jpg',
  ])('%s → placeholder + bad_cover_url warning', (u) => {
    expect(parseCoverUrl(u)).toEqual({ ok: false, reason: 'bad_cover_url' });
  });
  it.each([
    'https://10.0.0.5/x.jpg', 'https://127.0.0.1/x.jpg', 'https://[::1]/x.jpg', 'https://2130706433/x.jpg', 'https://localhost/x.jpg',
    'https://nas.local/x.jpg', 'https://svc.internal/x.jpg', 'https://0x7f000001/x.jpg',
  ])('%s → refused: the server never asks for that host (P-09)', (u) => {
    expect(parseCoverUrl(u)).toEqual({ ok: false, reason: 'bad_cover_url' });
  });
  it('the image address carries 8 hex of the cover_url hash; no cover → placeholder', () => {
    const m = coverModel({ qrId: 'BG-012-B' as QrId, title: 'codenames', coverUrl: DRIVE, cover: { kind: 'url', url: DRIVE } }, 'P', sha);
    expect(m).toMatchObject({ kind: 'image', initial: 'C' });
    expect(m.kind === 'image' && /^\/img\/cover\/bg-012-b\?v=[0-9a-f]{8}$/.test(m.src)).toBe(true);
    expect(coverModel({ qrId: 'BG-012-B' as QrId, title: 'Codenames', coverUrl: null, cover: null }, 'P', sha).kind).toBe('placeholder');
  });
});

describe('photo rules', () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const webp = new TextEncoder().encode('RIFF\u{0}\u{0}\u{0}\u{0}WEBPVP8 ');
  const heic = new TextEncoder().encode('\u{0}\u{0}\u{0}\u{18}ftypheic\u{0}\u{0}');
  it('sniffs magic numbers (P-02)', () => {
    expect([sniffImage(jpeg), sniffImage(png), sniffImage(webp), sniffImage(heic), sniffImage(new TextEncoder().encode('%PDF-1.7'))])
      .toEqual(['jpeg', 'png', 'webp', 'heic', null]);
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
  it('P-MISMATCH: PNG bytes sent as image/jpeg → not an image', () => {
    expect(matchesContentType(png, 'image/jpeg')).toBe(false);
    expect(matchesContentType(jpeg, 'image/jpeg')).toBe(true);
  });
  it('L-07: "Return without a photo" only after 2 server-seen failures and with PHOTO_FALLBACK on', () => {
    expect([fallbackAllowed(true, 1), fallbackAllowed(true, 2), fallbackAllowed(false, 5)]).toEqual([false, true, false]);
  });
  it('L-06 file names: date, qr_id, loan_id or L-none, request_id, retake suffix', () => {
    const rid = 'r-abcdefghijklmnopqrst' as RequestId;
    expect(photoFileName('2026-11-07', 'BG-012-B' as QrId, 'L-023147' as LoanId, rid, 1, 'jpeg')).toBe('2026-11-07_BG-012-B_L-023147_r-abcdefghijklmnopqrst.jpg');
    expect(photoFileName('2026-11-07', 'BG-012-B' as QrId, null, rid, 2, 'png')).toBe('2026-11-07_BG-012-B_L-none_r-abcdefghijklmnopqrst-2.png');
  });
  it('photo guidance per check (PO-02)', () => {
    expect(photoGuidance('weight', 'weight')).toBe('return.photo.how_weight');
    expect(photoGuidance('weight', 'no_scale')).toBe('return.photo.how_box');
    expect(photoGuidance('layout_card', 'layout_card')).toBe('return.photo.how_layout');
    expect(photoGuidance(null, 'none')).toBe('return.photo.how_box');
  });
});

describe('zones', () => {
  it.each([['Strategy · 3', 'S', '3'], ['Party · 4', 'P', '4'], ['Co-op 2', 'C', '2'], ['Classics·1', 'K', '1'], ['quick - 5', 'Q', '5']])(
    '%s → tile %s%s', (z, l, n) => expect(parseZone(z)).toMatchObject({ kind: 'zone', letter: l, number: n }));
  it('anything else is shown as typed', () => expect(parseZone('Back cupboard')).toEqual({ kind: 'raw', raw: 'Back cupboard' }));
});
