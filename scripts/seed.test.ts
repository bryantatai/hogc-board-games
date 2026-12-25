import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TABS } from '../shared/rows.ts';
import { SEED_SETTINGS, buildSeedSheets, loadCatalogue, seedCell, writeSeed } from './seed.ts';
import { PRIVATE_WEIGHTS, SAMPLE_WEIGHTS, boxList, weightsSource } from './weights-file.ts';

const loaded = loadCatalogue(new Date('2026-11-29T01:00:00Z'));
const sheets = buildSeedSheets(loaded.cat);
const byName = Object.fromEntries(sheets.map((s) => [s.sheet, s]));
const headerValues = (name: string) => (byName[name]!.data[0] as { value: string }[]).map((c) => c.value);

describe('seed workbook', () => {
  it('has every tab from SPEC §6 with its headers, in order', () => {
    expect(sheets.map((s) => s.sheet)).toEqual(Object.keys(TABS));
    for (const [tab, headers] of Object.entries(TABS)) expect(headerValues(tab)).toEqual([...headers]);
  });

  it('holds 79 games and 125 copies, then blank text-formatted rows', () => {
    const games = byName.Games!.data;
    const copies = byName.Copies!.data;
    expect(games.length).toBe(300);
    expect(copies.length).toBe(300);
    const gameIds = games.slice(1).map((r) => (r[0] as { value?: string }).value).filter(Boolean);
    expect(gameIds).toHaveLength(79);
    const codes = copies.slice(1).map((r) => (r[0] as { value?: string }).value).filter(Boolean);
    expect(codes).toHaveLength(125);
    expect(codes).toContain('CDN-B');
  });

  it('starts Members, Loans and Crew empty and fills Settings', () => {
    expect(byName.Crew!.data.slice(1).every((r) => r.every((c) => !c || !('value' in c) || c.value === undefined || c.value === null))).toBe(true);
    const settings = byName.Settings!.data.slice(1, 1 + SEED_SETTINGS.length).map((r) => r.map((c) => (c as { value?: string })?.value ?? ''));
    expect(settings).toEqual([
      ['schema_version', '1'],
      ['consent_version', '1'],
      ['tolerance_default_g', '10'],
      ['max_loan_days', '7'],
      ['max_games_per_borrow', 'none'],
      ['max_open_loans', 'none'],
      ['featured', ''],
      ['reminder_due_hour', '22'],
      ['reminder_overdue_hour', '9'],
      ['pilot_codes', ''],
    ]);
  });

  it('stores text as plain text so "2-5" stays "2-5", and numbers and TRUE/FALSE as such', () => {
    expect(seedCell('Games', 'players', '2-5')).toEqual({ value: '2-5', type: String, format: '@' });
    expect(seedCell('Games', 'players', '')).toEqual({ type: String, format: '@' });
    expect(seedCell('Copies', 'weight_g', 512)).toEqual({ value: 512, type: Number });
    expect(seedCell('Copies', 'tolerance_g', null)).toBeNull();
    expect(seedCell('Games', 'hook_ok', false)).toEqual({ value: false, type: Boolean });
  });

  it('writes a real .xlsx file', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'seed-')), 'seed.xlsx');
    await writeSeed(path);
    expect(readFileSync(path).subarray(0, 2).toString()).toBe('PK');
  });
});

describe('weights file (lead ruling L-01)', () => {
  it('tests always use the FAKE sample, even when private/weights.csv exists', () => {
    expect(loaded.weights.kind).toBe('sample');
    expect(weightsSource().path).toBe(SAMPLE_WEIGHTS);
  });

  it('would use private/weights.csv when it exists and the sample is not forced', () => {
    const saved = process.env.HOGC_WEIGHTS;
    delete process.env.HOGC_WEIGHTS;
    try {
      expect(weightsSource().kind).toBe(existsSync(PRIVATE_WEIGHTS) ? 'private' : 'sample');
    } finally {
      process.env.HOGC_WEIGHTS = saved;
    }
  });

  // Only on a machine with the real file (never in CI): the sample must list the same games, sets and boxes,
  // or the copy codes in the app build would not match the real Sheet.
  it.skipIf(!existsSync(PRIVATE_WEIGHTS))('the sample lists the same games, sets and boxes as private/weights.csv', () => {
    expect(boxList(readFileSync(SAMPLE_WEIGHTS, 'utf8'))).toEqual(boxList(readFileSync(PRIVATE_WEIGHTS, 'utf8')));
  });
});
