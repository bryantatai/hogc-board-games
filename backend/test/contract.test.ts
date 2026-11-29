// Contract tests: run the BUILT backend/dist/Code.gs (the file that gets pasted into Apps Script) in a Node vm
// with fake Apps Script services, and call doGet / doPost the way Apps Script would.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';
import { CODE_GS } from '../../scripts/build-backend.ts';
import { buildCatalogue } from '../../shared/catalogue.ts';
import { TABS, type TabName } from '../../shared/rows.ts';
import { TEST_BOT_TOKEN, nowSec, signInitData } from '../../shared/test-helpers.ts';
import { FakeSpreadsheet, fakeServices, type FakeWorld } from './fakes.ts';

const code = readFileSync(CODE_GS, 'utf8');
const csv = (name: string) => readFileSync(new URL(`../../data/${name}`, import.meta.url), 'utf8');
const catalogue = buildCatalogue(csv('games.csv'), csv('weights.sample.csv'), '2026-11-29T09:00:00+08:00');

const ME = 100000001;
const OTHER = 200000002;
const CREW = 900000001;
const IC = 900000002;

type Row = Record<string, unknown>;

/** A tab as rows of cells, in the given header order. */
function tab(headers: readonly string[], rows: Row[]): (string | number | boolean | null)[][] {
  return [[...headers], ...rows.map((r) => headers.map((h) => (r[h] ?? '') as string | number | boolean | null))];
}

function makeWorld(): FakeWorld {
  const copies = catalogue.copies.map((c) => (c.code === 'UNO-A' ? { ...c, status: 'Inactive' } : c));
  // Columns in a different order from SPEC §6: the backend must find them by header name.
  const shuffledCopyHeaders = [...TABS.Copies].reverse();
  const tabs: Record<TabName, ReturnType<typeof tab>> = {
    Games: tab(TABS.Games, catalogue.games as unknown as Row[]),
    Copies: tab(shuffledCopyHeaders, copies as unknown as Row[]),
    Members: tab(TABS.Members, [
      { tg_id: ME, first_name: 'Jia Hui', consent_version: '1' },
      { tg_id: OTHER, first_name: 'Jun Hao', consent_version: '1' },
    ]),
    Loans: tab(TABS.Loans, [
      { loan_id: 'L-1', code: 'TTR-A', tg_id: OTHER, borrowed_at: '2026-11-29T10:00:00+08:00', due_on: '2026-11-29' },
      { loan_id: 'L-2', code: 'JNS-A', tg_id: String(ME), borrowed_at: '2026-11-29T10:05:00+08:00', due_on: '2026-11-29' },
      { loan_id: 'L-0', code: 'CDN-B', tg_id: OTHER, returned_at: '2026-11-22T18:00:00+08:00' },
    ]),
    ReturnAttempts: tab(TABS.ReturnAttempts, []),
    StatusEvents: tab(TABS.StatusEvents, []),
    Reminders: tab(TABS.Reminders, []),
    Crew: tab(TABS.Crew, [
      { tg_id: CREW, name: 'Crew Person', role: 'crew', active: true },
      { tg_id: IC, name: 'In Charge', role: 'ic', active: 'TRUE' },
    ]),
    Settings: tab(TABS.Settings, [
      { key: 'schema_version', value: 1 },
      { key: 'tolerance_default_g', value: 10 },
    ]),
    Health: tab(TABS.Health, []),
  };
  return {
    book: new FakeSpreadsheet(tabs),
    props: { BOT_TOKEN: TEST_BOT_TOKEN, SHEET_ID: '' },
    lockAvailable: true,
    calls: { openById: [], getActive: 0, locks: 0, releases: 0 },
    logs: [],
  };
}

interface App {
  doGet(e?: unknown): { getContent(): string; mimeType: string };
  doPost(e?: unknown): { getContent(): string; mimeType: string };
}

function load(world: FakeWorld): App {
  const ctx = vm.createContext(fakeServices(world));
  vm.runInContext(code, ctx, { filename: 'Code.gs' });
  return ctx as unknown as App;
}

let world: FakeWorld;
let app: App;
const memberResponses: unknown[] = [];

beforeEach(() => {
  world = makeWorld();
  app = load(world);
});

function post(body: unknown): Record<string, unknown> {
  const out = app.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body), type: 'text/plain' } });
  expect(out.mimeType).toBe('JSON');
  return JSON.parse(out.getContent()) as Record<string, unknown>;
}

function call(action: string, payload: unknown, userId = ME, firstName = 'Jia Hui'): Record<string, unknown> {
  const initData = signInitData({ user: { id: userId, first_name: firstName } });
  const res = post({ action, initData, requestId: 'r-aaaaaaaaaaaaaaaaaaaa', payload });
  if (userId !== CREW && userId !== IC) memberResponses.push(res);
  return res;
}

describe('Code.gs as deployed', () => {
  it('exposes doGet and doPost as top-level functions', () => {
    expect(code).toMatch(/^function doGet\(e\) \{ return __app\.doGet\(e\); \}$/m);
    expect(code).toMatch(/^function doPost\(e\) \{ return __app\.doPost\(e\); \}$/m);
  });

  it('uses nothing Apps Script lacks, and holds no token', () => {
    for (const banned of [/\brequire\(/, /\bprocess\./, /^\s*(import|export)\s/m, /\bfetch\(/, /URLSearchParams/, /TextEncoder/, /\bwindow\./, /\bdocument\./]) {
      expect(code).not.toMatch(banned);
    }
    expect(code).not.toContain(TEST_BOT_TOKEN);
  });
});

describe('doGet', () => {
  it('answers a health check with the schema version from Settings', () => {
    const res = JSON.parse(app.doGet({}).getContent());
    expect(res).toEqual({ ok: true, service: 'hogc-board-games', schema: 1, bot_token: 'set' });
  });

  it('says what is missing when the Sheet is not set up', () => {
    world.book.sheets.delete('Settings');
    const res = JSON.parse(app.doGet({}).getContent());
    expect(res).toMatchObject({ ok: false, code: 'error', message: 'The Sheet has no "Settings" tab.' });
  });
});

describe('doPost: session', () => {
  it('a new member: no Members row, role member', () => {
    expect(call('session', {}, 300000003, 'New')).toEqual({ ok: true, data: { member: false, role: 'member' } });
  });

  it('a returning member', () => {
    expect(call('session', {})).toEqual({ ok: true, data: { member: true, role: 'member' } });
  });

  it('crew and IC come from the Crew tab', () => {
    expect(call('session', {}, CREW)).toEqual({ ok: true, data: { member: false, role: 'crew' } });
    expect(call('session', {}, IC)).toEqual({ ok: true, data: { member: false, role: 'ic' } });
  });

  it('uses the attached Sheet when SHEET_ID is blank, and openById when it is set', () => {
    call('session', {});
    expect(world.calls.getActive).toBe(1);
    world.props.SHEET_ID = 'sheet-123';
    call('session', {});
    expect(world.calls.openById).toEqual(['sheet-123']);
  });
});

describe('doPost: copy.get', () => {
  it('a free copy', () => {
    expect(call('copy.get', { code: 'CDN-B' })).toEqual({
      ok: true,
      data: {
        code: 'CDN-B', title: 'Codenames', gameId: 'CDN', status: 'free', availableCount: 1, totalCount: 1, shelf: '?',
        mine: false, players: '2-8', minutes: '15', mood: 'party',
      },
    });
  });

  it('a copy out with someone else shows initials only', () => {
    const res = call('copy.get', { code: 'ttr-a' });
    expect(res).toMatchObject({ ok: true, data: { code: 'TTR-A', status: 'out', outWithInitials: 'J.H.', mine: false, availableCount: 0 } });
    expect(JSON.stringify(res)).not.toContain('Jun Hao');
    expect(JSON.stringify(res)).not.toContain(String(OTHER));
  });

  it('a copy out with me', () => {
    const res = call('copy.get', { code: 'JNS-A' });
    expect(res).toMatchObject({ ok: true, data: { status: 'out', mine: true, availableCount: 2, totalCount: 3 } });
    expect((res.data as Record<string, unknown>).outWithInitials).toBeUndefined();
  });

  it('an unknown code', () => {
    expect(call('copy.get', { code: 'ZZZ-Z' })).toEqual({ ok: false, code: 'not_found', message: "We don't know this sticker." });
  });

  it('an Inactive copy is unknown to members but visible to crew', () => {
    expect(call('copy.get', { code: 'UNO-A' })).toMatchObject({ ok: false, code: 'not_found' });
    expect(call('copy.get', { code: 'UNO-A' }, CREW)).toMatchObject({ ok: true, data: { status: 'inactive' } });
  });

  it('a bad payload', () => {
    expect(call('copy.get', {})).toMatchObject({ ok: false, code: 'invalid' });
  });
});

describe('doPost: sign-in', () => {
  const body = (initData: unknown) => ({ action: 'copy.get', initData, requestId: 'r-x', payload: { code: 'CDN-B' } });

  it('rejects tampered initData as unauthorized', () => {
    const tampered = signInitData({ user: { id: ME, first_name: 'Jia Hui' } }).replace('Jia', 'Jib');
    expect(post(body(tampered))).toEqual({ ok: false, code: 'unauthorized', message: 'Please open the app again from Telegram.' });
  });

  it('rejects missing, expired and wrong-bot initData', () => {
    expect(post(body(''))).toMatchObject({ code: 'unauthorized' });
    expect(post(body(signInitData({ authDate: nowSec() - 2 * 86400 })))).toMatchObject({ code: 'unauthorized' });
    expect(post(body(signInitData({ botToken: '999:OTHER' })))).toMatchObject({ code: 'unauthorized' });
  });

  it('logs the reason but never the initData', () => {
    const raw = signInitData({ botToken: '999:OTHER' });
    post(body(raw));
    expect(world.logs.join('\n')).toContain('initData rejected: bad_hash');
    expect(world.logs.join('\n')).not.toContain(raw.slice(0, 40));
  });

  it('checks sign-in before revealing whether an action exists', () => {
    expect(post({ action: 'admin.dump', initData: 'x', requestId: 'r', payload: {} })).toMatchObject({ code: 'unauthorized' });
    expect(call('admin.dump', {})).toMatchObject({ code: 'invalid', message: 'Unknown action.' });
  });
});

describe('doPost: bad requests and setup problems', () => {
  it('a body that is not JSON', () => {
    expect(post('not json')).toEqual({ ok: false, code: 'invalid', message: 'Bad request.' });
    expect(JSON.parse(app.doPost({}).getContent())).toMatchObject({ code: 'invalid' });
  });

  it('no BOT_TOKEN in Script Properties', () => {
    world.props.BOT_TOKEN = '';
    expect(call('session', {})).toEqual({ ok: false, code: 'error', message: 'The library is not set up yet.' });
    expect(world.logs.join('\n')).toContain('BOT_TOKEN is not set');
  });

  it('a missing column is reported in the log, not to the member', () => {
    const copies = world.book.getSheetByName('Copies')!;
    copies.values[0] = copies.values[0]!.map((h) => (h === 'status' ? 'state' : h));
    expect(call('copy.get', { code: 'CDN-B' })).toMatchObject({ ok: false, code: 'error', message: 'The library is not set up yet.' });
    expect(world.logs.join('\n')).toContain('The "Copies" tab is missing column(s): status.');
  });
});

describe('privacy', () => {
  it('no member-facing response ever contains a weight or tolerance', () => {
    // Make sure every member-facing case ran in this file, then check them all.
    call('session', {});
    call('copy.get', { code: 'CDN-B' });
    call('copy.get', { code: 'TTR-A' });
    call('copy.get', { code: 'JNS-A' });
    call('copy.get', { code: 'ZZZ-Z' });
    expect(memberResponses.length).toBeGreaterThanOrEqual(5);
    const keys = new Set<string>();
    const walk = (v: unknown) => {
      if (!v || typeof v !== 'object') return;
      for (const [k, x] of Object.entries(v)) {
        keys.add(k);
        walk(x);
      }
    };
    memberResponses.forEach(walk);
    expect([...keys].filter((k) => /weight|tolerance/i.test(k))).toEqual([]);
    const cdnWeight = catalogue.copies.find((c) => c.code === 'CDN-B')!.weight_g;
    for (const r of memberResponses) {
      expect(JSON.stringify(r)).not.toMatch(/weight|tolerance/i);
      expect(JSON.stringify(r)).not.toContain(`:${cdnWeight}`);
    }
  });
});
