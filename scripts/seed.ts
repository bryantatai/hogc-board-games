// Writes backend/dist/seed.xlsx: every tab and header from SPEC.md §6, the 68 games (data/games.csv) and 110 copies
// (private/weights.csv, or the fake data/weights.sample.csv when that's missing), and the starting Settings.
// Upload it to Google Drive and open it with Google Sheets (see the deploy runbook). It holds real weights: keep it
// out of the repo and anywhere public.
//   node scripts/seed.ts      (or: npm run seed)
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import writeXlsxFile, { type Cell } from 'write-excel-file/node';
import { buildCatalogue, type Catalogue } from '../shared/catalogue.ts';
import { SCHEMA_VERSION } from '../shared/constants.ts';
import { BOOLEAN_COLUMNS, NUMBER_COLUMNS, TABS, type TabName } from '../shared/rows.ts';
import { sgtIso } from '../shared/time.ts';
import { SAMPLE_WEIGHTS, boxList, readWeights, type WeightsSource } from './weights-file.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SEED_XLSX = resolve(root, 'backend/dist/seed.xlsx');

/** Starting Settings rows (key, value). */
export const SEED_SETTINGS: [string, string][] = [
  ['schema_version', String(SCHEMA_VERSION)],
  ['consent_version', '1'],
  ['tolerance_default_g', '10'],
  ['max_loan_days', '7'],
  ['max_games_per_borrow', 'none'],
  ['max_open_loans', 'none'],
  ['featured', ''],
  ['reminder_due_hour', '22'],
  ['reminder_overdue_hour', '9'],
  ['pilot_codes', ''],
];

/** Rows per tab (header included) formatted as plain text, so typing "2-5" in a blank row never becomes a date. */
const PREFORMATTED_ROWS = 300;

const WIDTHS: Record<string, number> = {
  title: 30, pitch: 60, hook_url: 44, hook_title: 40, howto_url: 44, howto_title: 40, status_reason: 30,
  updated_at: 26, consent_at: 26, created_at: 26, borrowed_at: 26, returned_at: 26, flagged_at: 26, resolved_at: 26,
  at: 26, box_photo_file_id: 24, photo_file_id: 24, request_id: 26, name: 24, key: 24, value: 30,
};

export type SeedRow = Record<string, string | number | boolean | null>;

/** One worksheet, in the shape write-excel-file's multi-sheet call takes. */
export interface SeedSheet {
  sheet: string;
  data: Cell[][];
  columns: { width: number }[];
  stickyRowsCount: number;
}

/** The rows for each tab, before formatting. */
export function seedRows(cat: Catalogue): Record<TabName, SeedRow[]> {
  return {
    Games: cat.games as unknown as SeedRow[],
    Copies: cat.copies as unknown as SeedRow[],
    Members: [],
    Loans: [],
    ReturnAttempts: [],
    StatusEvents: [],
    Reminders: [],
    Crew: [],
    Settings: SEED_SETTINGS.map(([key, value]) => ({ key, value })),
    Health: [],
    Moments: [],
  };
}

/** One cell, typed by column: numbers, TRUE/FALSE, or plain text ("@"). */
export function seedCell(tab: TabName, header: string, value: unknown): Cell {
  if ((NUMBER_COLUMNS[tab] ?? []).includes(header)) {
    return typeof value === 'number' && Number.isFinite(value) ? { value, type: Number } : null;
  }
  if ((BOOLEAN_COLUMNS[tab] ?? []).includes(header)) {
    return typeof value === 'boolean' ? { value, type: Boolean } : null;
  }
  const text = value === null || value === undefined ? '' : String(value);
  return text === '' ? { type: String, format: '@' } : { value: text, type: String, format: '@' };
}

export function buildSeedSheets(cat: Catalogue): SeedSheet[] {
  const rows = seedRows(cat);
  return (Object.keys(TABS) as TabName[]).map((tab) => {
    const headers = TABS[tab];
    const header: Cell[] = headers.map((h) => ({ value: h, type: String, format: '@', fontWeight: 'bold' }));
    const body: Cell[][] = rows[tab].map((r) => headers.map((h) => seedCell(tab, h, r[h])));
    const blank: Cell[][] = Array.from({ length: Math.max(0, PREFORMATTED_ROWS - 1 - body.length) }, () =>
      headers.map((h) => seedCell(tab, h, '')),
    );
    return {
      sheet: tab,
      data: [header, ...body, ...blank],
      columns: headers.map((h) => ({ width: WIDTHS[h] ?? Math.max(12, h.length + 2) })),
      stickyRowsCount: 1,
    };
  });
}

export interface LoadedCatalogue {
  cat: Catalogue;
  weights: WeightsSource;
  /** True when private/weights.csv lists different games, sets or boxes from the sample (codes would differ). */
  sampleOutOfStep: boolean;
}

/** Games from data/games.csv; weights from private/weights.csv if present, else the fake sample. */
export function loadCatalogue(now = new Date()): LoadedCatalogue {
  const games = readFileSync(resolve(root, 'data/games.csv'), 'utf8');
  const { csv, source } = readWeights();
  const sampleOutOfStep =
    source.kind === 'private' && boxList(csv).join('\n') !== boxList(readFileSync(SAMPLE_WEIGHTS, 'utf8')).join('\n');
  return { cat: buildCatalogue(games, csv, sgtIso(now)), weights: source, sampleOutOfStep };
}

export async function writeSeed(path = SEED_XLSX): Promise<LoadedCatalogue> {
  const loaded = loadCatalogue();
  mkdirSync(dirname(path), { recursive: true });
  await writeXlsxFile(buildSeedSheets(loaded.cat), {}).toFile(path);
  return loaded;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { cat, weights, sampleOutOfStep } = await writeSeed();
  console.info(`Weights: ${weights.label} (${weights.kind === 'private' ? 'real weights' : 'FAKE sample weights'}).`);
  if (weights.kind === 'sample') {
    console.warn('This seed.xlsx has FAKE weights: fine for testing, never for the real Sheet. Put the real file at private/weights.csv.');
  }
  if (sampleOutOfStep) {
    console.warn('data/weights.sample.csv no longer lists the same games, sets and boxes as private/weights.csv. Update the sample so codes match.');
  }
  console.info(`Wrote ${SEED_XLSX}: ${cat.games.length} games, ${cat.copies.length} copies.`);
  console.info(`${cat.lettered.length} boxes had no set letter and were given one (e.g. ${cat.lettered.slice(0, 3).join(', ')}).`);
  for (const w of cat.warnings) console.warn(`Check: ${w}`);
}
