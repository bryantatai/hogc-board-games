// src/domain/stickers.ts · S11b Print QR stickers (print-sheet.md §1–§4; US-IC-05 AC1–AC9, T-11, L-03). Pure.
// Which copies, the A4 label layouts in mm, start at label n, the sheet count and order, and the QR content:
// PUBLIC_BASE_URL + "/g/" + the code, the path in lower case for the pilot stickers (L-03, DEV-G2-12).
import type { Game, QrId } from '@/lib/sheets/adapter';

/** L-03: the one constant for the letter case of the printed path. Routes don't depend on case (BR-01). */
export const UPPER_CASE_QR = false;

export type SheetKind = 'standard' | 'small';
export interface Layout {
  kind: SheetKind; perSheet: number; cols: number; rows: number;
  labelW: number; labelH: number; marginTop: number; marginLeft: number; gapX: number; gapY: number;
  /** QR side in mm, the 4-module quiet zone included. */
  qr: number;
}
export const LAYOUTS: Readonly<Record<SheetKind, Layout>> = {
  standard: { kind: 'standard', perSheet: 12, cols: 3, rows: 4, labelW: 63.5, labelH: 72, marginTop: 4.5, marginLeft: 7.25, gapX: 2.5, gapY: 0, qr: 30 },
  small: { kind: 'small', perSheet: 21, cols: 3, rows: 7, labelW: 63.5, labelH: 38.1, marginTop: 15.15, marginLeft: 7.25, gapX: 2.5, gapY: 0, qr: 25 },
};

export type Which = 'live' | 'all' | 'pick';

/** US-IC-05 AC6: the address in the QR. */
export function qrContent(baseUrl: string, qr: QrId): string {
  return `${baseUrl.replace(/\/+$/, '')}/g/${UPPER_CASE_QR ? qr.toUpperCase() : qr.toLowerCase()}`;
}

/** The short typed fallback under the QR: the host of PUBLIC_BASE_URL plus "/g", in lower case. */
export function shortAddress(baseUrl: string): string {
  try {
    return `${new URL(baseUrl).host.toLowerCase()}/g`;
  } catch {
    return `${baseUrl.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase()}/g`;
  }
}

/** "All live copies": pilot = yes and not retired. "All copies": every row with a code. */
export function isLive(g: Game): boolean {
  return g.pilot && g.status !== 'retired';
}

/** The copies the choice covers, by code (print-sheet §3 "Order"), with blocking copies split off (AC7). */
export function selectCopies(games: readonly Game[], which: Which, picked: ReadonlySet<string>, blocking: ReadonlySet<QrId>)
  : { print: Game[]; leftOff: Game[] } {
  const seen = new Set<string>();
  const chosen = games.filter((g) => {
    if (seen.has(g.qrId)) return false;
    seen.add(g.qrId);
    return which === 'all' ? true : which === 'live' ? isLive(g) : picked.has(g.qrId);
  });
  chosen.sort((a, b) => a.qrId.localeCompare(b.qrId));
  return { print: chosen.filter((g) => !blocking.has(g.qrId)), leftOff: chosen.filter((g) => blocking.has(g.qrId)) };
}

/** Start at label n (1-based), clamped to the sheet. */
export function clampStart(n: number, kind: SheetKind): number {
  const per = LAYOUTS[kind].perSheet;
  return Number.isInteger(n) ? Math.min(Math.max(n, 1), per) : 1;
}

/** sheets = ceil((n − 1 + copies) / perSheet); 0 copies → 0 sheets. */
export function sheetCount(copies: number, start: number, kind: SheetKind): number {
  if (copies <= 0) return 0;
  return Math.ceil((clampStart(start, kind) - 1 + copies) / LAYOUTS[kind].perSheet);
}

/** The printed sheets: the first begins with n − 1 blank cells; every later sheet starts at label 1. */
export function sheets<T>(items: readonly T[], start: number, kind: SheetKind): (T | null)[][] {
  const per = LAYOUTS[kind].perSheet;
  const cells: (T | null)[] = [...Array<null>(clampStart(start, kind) - 1).fill(null), ...items];
  const out: (T | null)[][] = [];
  for (let i = 0; i < cells.length; i += per) out.push(cells.slice(i, i + per));
  return items.length ? out : [];
}

/** Title lines for the label: up to 2 lines at the normal size, else shrink (never cut, print-sheet §4.1). */
export function titleLines(title: string, kind: SheetKind): { lines: string[]; size: number } {
  const sizes = kind === 'standard' ? [4.6, 3.9, 3.3] : [3.5, 3.0, 2.6];
  const width = kind === 'standard' ? 57.5 : 31;
  for (const size of sizes) {
    const perLine = Math.floor(width / (size * 0.56));
    const lines = wrap(title, perLine);
    if (lines.length <= 2) return { lines, size };
  }
  const size = sizes[sizes.length - 1]!;
  return { lines: wrap(title, Math.floor(width / (size * 0.56))), size };
}

function wrap(text: string, perLine: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (`${cur} ${w}`.length <= perLine) cur = `${cur} ${w}`;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

/** print-sheet §4.3 zone colours, always with black text. */
export const ZONE_COLOURS: Readonly<Record<string, string>> = {
  P: '#FF6FAE', Q: '#FF9F43', S: '#5AA9FF', C: '#4FD18B', K: '#B794FF',
};
