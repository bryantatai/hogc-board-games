// stickers.test.ts · US-IC-05 AC1, AC5–AC8, print-sheet §1–§4, L-03.
import { describe, expect, it } from 'vitest';
import type { Game, QrId } from '@/lib/sheets/adapter';
import { clampStart, LAYOUTS, qrContent, selectCopies, sheetCount, sheets, shortAddress, titleLines } from './stickers';

const g = (qrId: string, over: Partial<Game> = {}): Game => ({
  qrId: qrId as QrId, title: 'Catan', copy: qrId.slice(7), zone: 'Strategy · 3', checkMethod: 'weight', refWeightG: 1250, toleranceG: 10,
  videoUrl: null, status: 'in', pilot: true, coverUrl: null, cover: null, ...over,
});

describe('stickers', () => {
  it('AC6 / L-03: the QR holds PUBLIC_BASE_URL + /g/ + the code in lower case; the short address is host/g', () => {
    expect(qrContent('https://bgqr.example', 'BG-012-B' as QrId)).toBe('https://bgqr.example/g/bg-012-b');
    expect(qrContent('https://bgqr.example/', 'BG-012-B' as QrId)).toBe('https://bgqr.example/g/bg-012-b');
    expect(shortAddress('https://BGQR.vercel.app')).toBe('bgqr.vercel.app/g');
  });
  it('AC1 / AC5 / AC7: live, all, or picked; sorted by code; blocking copies left off', () => {
    const games = [g('BG-012-B'), g('BG-007-A'), g('BG-041-A', { status: 'retired' }), g('BG-055-A', { pilot: false }), g('BG-007-B')];
    const blocking = new Set(['BG-007-B' as QrId]);
    const live = selectCopies(games, 'live', new Set(), blocking);
    expect(live.print.map((x) => x.qrId)).toEqual(['BG-007-A', 'BG-012-B']);
    expect(live.leftOff.map((x) => x.qrId)).toEqual(['BG-007-B']);
    expect(selectCopies(games, 'all', new Set(), new Set()).print).toHaveLength(5);
    expect(selectCopies(games, 'pick', new Set(['BG-012-B']), new Set()).print.map((x) => x.qrId)).toEqual(['BG-012-B']); // one reprint
  });
  it('AC8: start at label n; sheets = ceil((n − 1 + copies) / per sheet); later sheets start at 1', () => {
    expect(sheetCount(8, 5, 'standard')).toBe(1);
    expect(sheetCount(9, 5, 'standard')).toBe(2);
    expect(sheetCount(21, 1, 'small')).toBe(1);
    expect(sheetCount(0, 3, 'standard')).toBe(0);
    const s = sheets(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], 5, 'standard');
    expect(s).toHaveLength(2);
    expect(s[0]!.slice(0, 5)).toEqual([null, null, null, null, 'a']);
    expect(s[1]).toEqual(['i']);
    expect(clampStart(99, 'standard')).toBe(12);
    expect(clampStart(0, 'small')).toBe(1);
  });
  it('§1: the layouts in mm; QR 30 mm standard, 25 mm small', () => {
    expect(LAYOUTS.standard).toMatchObject({ perSheet: 12, labelW: 63.5, labelH: 72, qr: 30 });
    expect(LAYOUTS.small).toMatchObject({ perSheet: 21, labelH: 38.1, qr: 25 });
    const pitch = LAYOUTS.standard.marginLeft * 2 + LAYOUTS.standard.cols * LAYOUTS.standard.labelW + (LAYOUTS.standard.cols - 1) * LAYOUTS.standard.gapX;
    expect(pitch).toBeCloseTo(210, 5);
  });
  it('§4.1: a title wraps to 2 lines, then shrinks, and is never cut', () => {
    expect(titleLines('Catan', 'standard')).toEqual({ lines: ['Catan'], size: 4.6 });
    const long = titleLines('The Quacks of Quedlinburg: The Herb Witches Expansion Deluxe', 'standard');
    expect(long.lines.join(' ')).toBe('The Quacks of Quedlinburg: The Herb Witches Expansion Deluxe');
    expect(long.size).toBeLessThan(4.6);
  });
});
