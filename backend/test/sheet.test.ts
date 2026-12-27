// Unit tests for the Sheet adapter's write helpers (no write action uses them until step ②).
import { afterEach, describe, expect, it } from 'vitest';
import { TABS } from '../../shared/rows.ts';
import { appendRows, readTable, withScriptLock } from '../src/sheet.ts';
import { FakeSpreadsheet } from './fakes.ts';

const g = globalThis as Record<string, unknown>;

afterEach(() => {
  delete g.LockService;
});

function fakeLock(available: boolean) {
  const calls = { tries: [] as number[], releases: 0 };
  g.LockService = {
    getScriptLock: () => ({
      tryLock: (ms: number) => (calls.tries.push(ms), available),
      releaseLock: () => calls.releases++,
    }),
  };
  return calls;
}

describe('withScriptLock', () => {
  it('waits up to 10 s for the lock, runs, and always releases', () => {
    const calls = fakeLock(true);
    expect(withScriptLock(() => 7)).toBe(7);
    expect(() => withScriptLock(() => { throw new Error('boom'); })).toThrow('boom');
    expect(calls).toEqual({ tries: [10000, 10000], releases: 2 });
  });

  it('answers busy when the lock is not free', () => {
    fakeLock(false);
    expect(() => withScriptLock(() => 1)).toThrow(expect.objectContaining({ code: 'busy' }));
  });
});

describe('appendRows', () => {
  it('matches columns by header, guards formulas and keeps text as plain text', () => {
    const headers = [...TABS.Members].reverse();
    const book = new FakeSpreadsheet({ Members: [headers] });
    appendRows(book, 'Members', [{ tg_id: '42', first_name: '=HYPERLINK("x")', cg: '2-5', created_at: '2026-11-29T10:00:00+08:00' }]);
    const sheet = book.getSheetByName('Members')!;
    const row = Object.fromEntries(headers.map((h, i) => [h, sheet.values[1]![i]]));
    expect(row).toMatchObject({ tg_id: '42', first_name: '\'=HYPERLINK("x")', cg: '2-5', created_at: '2026-11-29T10:00:00+08:00' });
    expect(sheet.formats.get(`2:${headers.indexOf('cg') + 1}`)).toBe('@');
    expect(readTable(book, 'Members')[0]).toMatchObject({ cg: '2-5' });
  });

  it('adds below the last filled row, not below empty rows with an unticked checkbox', () => {
    const blank = TABS.Crew.map((h) => (h === 'active' ? false : ''));
    const filled = (id: string, active: boolean) => TABS.Crew.map((h) => (h === 'tg_id' ? id : h === 'active' ? active : ''));
    const book = new FakeSpreadsheet({ Crew: [[...TABS.Crew], filled('1', true), filled('2', false), ...Array.from({ length: 50 }, () => [...blank])] });
    appendRows(book, 'Crew', [{ tg_id: '3', active: true }]);
    const id = TABS.Crew.indexOf('tg_id');
    expect(book.getSheetByName('Crew')!.values.slice(0, 5).map((r) => r[id])).toEqual(['tg_id', '1', '2', '3', '']);
  });

  it('writes numbers and booleans as such', () => {
    const book = new FakeSpreadsheet({ Copies: [[...TABS.Copies]], Crew: [[...TABS.Crew]] });
    appendRows(book, 'Copies', [{ code: 'CDN-B', weight_g: '512' }]);
    appendRows(book, 'Crew', [{ tg_id: '1', active: true }]);
    const copies = book.getSheetByName('Copies')!;
    expect(copies.values[1]![TABS.Copies.indexOf('weight_g')]).toBe(512);
    expect(copies.formats.get(`2:${TABS.Copies.indexOf('weight_g') + 1}`)).toBe('General');
    expect(book.getSheetByName('Crew')!.values[1]![TABS.Crew.indexOf('active')]).toBe(true);
  });
});
