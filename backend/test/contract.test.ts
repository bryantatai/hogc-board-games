// Contract tests: run the BUILT backend/dist/Code.gs (the file that gets pasted into Apps Script) in a Node vm
// with fake Apps Script services, and call doGet / doPost the way Apps Script would.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';
import { CODE_GS } from '../../scripts/build-backend.ts';
import { buildCatalogue } from '../../shared/catalogue.ts';
import { TABS, type TabName } from '../../shared/rows.ts';
import { TEST_BOT_TOKEN, nowSec, signInitData } from '../../shared/test-helpers.ts';
import { FakeSpreadsheet, fakeServices, world_calls, type FakeWorld } from './fakes.ts';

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
  // No Moments tab: like the live Sheet before Moments, it is created on first use.
  const tabs: Partial<Record<TabName, ReturnType<typeof tab>>> = {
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
      // Empty rows with a checkbox, as in the live Sheet.
      ...Array.from({ length: 20 }, () => ({ active: false })),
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
    drive: { folders: new Map(), files: [] },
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
    expect(res).toEqual({ ok: true, service: 'hogc-board-games', schema: 1, bot_token: 'set', scale: { key: 'missing', online: false, seenSecondsAgo: null }, ms: { props: expect.any(Number), open: expect.any(Number), read: expect.any(Number) } });
  });

  it('says what is missing when the Sheet is not set up', () => {
    world.book.sheets.delete('Settings');
    const res = JSON.parse(app.doGet({}).getContent());
    expect(res).toMatchObject({ ok: false, code: 'error', message: 'The Sheet has no "Settings" tab.' });
  });
});

describe('doPost: session', () => {
  it('a new member: no Members row, role member', () => {
    expect(call('session', {}, 300000003, 'New')).toEqual({ ok: true, data: { member: false, role: 'member', writeAccess: 'unknown', scaleReturns: false, weighBorrow: false, maxGames: 30 } });
  });

  it('a returning member', () => {
    expect(call('session', {})).toEqual({ ok: true, data: { member: true, role: 'member', writeAccess: 'unknown', scaleReturns: false, weighBorrow: false, maxGames: 30 } });
  });

  it('crew and IC come from the Crew tab', () => {
    expect(call('session', {}, CREW)).toEqual({ ok: true, data: { member: false, role: 'crew', writeAccess: 'unknown', scaleReturns: false, weighBorrow: false, maxGames: 30 } });
    expect(call('session', {}, IC)).toEqual({ ok: true, data: { member: false, role: 'ic', writeAccess: 'unknown', scaleReturns: false, weighBorrow: false, maxGames: 30 } });
  });

  it('uses the attached Sheet when SHEET_ID is blank, and openById when it is set', () => {
    call('session', {});
    expect(world.calls.getActive).toBe(1);
    world.props.SHEET_ID = 'sheet-123';
    world.cache!.clear(); // else the second call is answered from the cache and opens nothing
    call('session', {});
    expect(world.calls.openById).toEqual(['sheet-123']);
  });
});

describe('doPost: copy.get', () => {
  it('a free copy', () => {
    expect(call('copy.get', { code: 'CDN-B' })).toEqual({
      ok: true,
      data: {
        code: 'CDN-B', title: 'Codenames', gameId: 'CDN', status: 'free', availableCount: 1, totalCount: 1, shelf: '?', location: '',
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

// ---- step ②: borrow ----

interface WriteOpts {
  userId?: number;
  firstName?: string;
  requestId?: string;
  authDate?: number;
  allows?: boolean;
}

function write(action: string, payload: unknown, o: WriteOpts = {}): Record<string, unknown> {
  const userId = o.userId ?? ME;
  const initData = signInitData({
    user: { id: userId, first_name: o.firstName ?? 'Jia Hui', username: 'jiahui', allows_write_to_pm: o.allows ?? false },
    authDate: o.authDate,
  });
  const res = post({ action, initData, requestId: o.requestId ?? 'r-bbbbbbbbbbbbbbbbbbbb', payload });
  if (userId !== CREW && userId !== IC) memberResponses.push(res);
  return res;
}

/** A tab's data rows as {header: cell}. */
function rowsOf(tabName: TabName): Record<string, unknown>[] {
  const [headers, ...rows] = world.book.getSheetByName(tabName)!.values;
  return rows
    .filter((r) => r.some((v) => v !== '' && v !== null && v !== undefined))
    .map((r) => Object.fromEntries(headers!.map((h, i) => [String(h), r[i] ?? ''])));
}

describe('doPost: loan.borrow', () => {
  it('writes one Loans row under the script lock, as plain text, and answers without weights', () => {
    const res = write('loan.borrow', { code: 'cdn-b' });
    expect(res).toMatchObject({ ok: true, data: { code: 'CDN-B', title: 'Codenames', gameId: 'CDN', loanId: 'L-bbbbbbbbbbbbbbbbbbbb' } });
    const loans = rowsOf('Loans');
    expect(loans).toHaveLength(4);
    expect(loans[3]).toMatchObject({ code: 'CDN-B', tg_id: String(ME), returned_at: '', by_crew: false, request_id: 'r-bbbbbbbbbbbbbbbbbbbb' });
    expect(String(loans[3]!.borrowed_at)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+08:00$/);
    const sheet = world.book.getSheetByName('Loans')!;
    const tgCol = (sheet.values[0] as string[]).indexOf('tg_id') + 1;
    expect(sheet.formats.get(`5:${tgCol}`)).toBe('@');
    expect(world.calls.locks).toBe(1);
    expect(world.calls.releases).toBe(1);
  });

  it('the same request twice: one row, same answer', () => {
    const a = write('loan.borrow', { code: 'CDN-B' });
    const b = write('loan.borrow', { code: 'CDN-B' });
    expect(b).toEqual(a);
    expect(rowsOf('Loans').filter((l) => l.code === 'CDN-B' && l.returned_at === '')).toHaveLength(1);
  });

  it('two people, one copy: the second gets "Just taken"', () => {
    expect(write('loan.borrow', { code: 'CDN-B' }, { userId: ME })).toMatchObject({ ok: true });
    expect(write('loan.borrow', { code: 'CDN-B' }, { userId: OTHER, requestId: 'r-cccccccccccccccccccc' })).toEqual({
      ok: false,
      code: 'conflict',
      message: 'Just taken. Try another copy.',
    });
    expect(rowsOf('Loans').filter((l) => l.code === 'CDN-B' && l.returned_at === '')).toHaveLength(1);
  });

  it('lock busy: answers busy and writes nothing', () => {
    world.lockAvailable = false;
    expect(write('loan.borrow', { code: 'CDN-B' })).toEqual({ ok: false, code: 'busy', message: 'Busy right now. Try again.' });
    expect(rowsOf('Loans')).toHaveLength(3);
    expect(world.calls.releases).toBe(0);
  });

  it('first time: needs the welcome, then adds a Members row without the username', () => {
    const NEW = 300000003;
    expect(write('loan.borrow', { code: 'CDN-B' }, { userId: NEW, firstName: 'Wei Ling' })).toMatchObject({ ok: false, code: 'forbidden' });
    expect(rowsOf('Members')).toHaveLength(2);
    const res = write('loan.borrow', { code: 'CDN-B', join: { cg: 'ya 12' } }, { userId: NEW, firstName: 'Wei Ling', requestId: 'r-dddddddddddddddddddd' });
    expect(res).toMatchObject({ ok: true, data: { writeAccess: 'unknown' } });
    const m = rowsOf('Members')[2]!;
    expect(m).toMatchObject({ tg_id: String(NEW), first_name: 'Wei Ling', username: '', cg: 'YA 12', consent_version: '1', write_access: 'unknown' });
    expect(String(m.consent_at)).toMatch(/\+08:00$/);
  });

  it('refuses Inactive copies and writes older than an hour', () => {
    expect(write('loan.borrow', { code: 'UNO-A' })).toMatchObject({ ok: false, code: 'not_found' });
    expect(write('loan.borrow', { code: 'CDN-B' }, { authDate: nowSec() - 2 * 3600 })).toMatchObject({ ok: false, code: 'unauthorized' });
    expect(call('copy.get', { code: 'CDN-B' })).toMatchObject({ ok: true });
    expect(rowsOf('Loans')).toHaveLength(3);
  });
});

describe('doPost: member.writeAccess', () => {
  it('updates write_access on the member row, even when tg_id is stored as a number', () => {
    expect(write('member.writeAccess', { allowed: true })).toEqual({ ok: true, data: { writeAccess: 'allowed' } });
    expect(rowsOf('Members')[0]).toMatchObject({ tg_id: ME, write_access: 'allowed' });
    expect(write('member.writeAccess', { allowed: false })).toEqual({ ok: true, data: { writeAccess: 'denied' } });
    expect(rowsOf('Members')[0]).toMatchObject({ write_access: 'denied' });
    expect(rowsOf('Members')[1]).toMatchObject({ write_access: '' });
  });
});

// ---- step ③: return ----

const PHOTO = '/9j/' + 'A'.repeat(400);
const expectedOf = (code: string) => catalogue.copies.find((c) => c.code === code)!.weight_g!;

describe('doPost: loan.return', () => {
  it('in range: closes the loan, saves the photo in a new private folder, logs the attempt', () => {
    const res = write('loan.return', { code: 'JNS-A', typedG: expectedOf('JNS-A') + 4, photo: PHOTO }, { requestId: 'r-eeeeeeeeeeeeeeeeeeee' });
    expect(res).toMatchObject({ ok: true, data: { verdict: 'ok', code: 'JNS-A', forSomeoneElse: false, triesLeft: 0 } });
    expect(JSON.stringify(res)).not.toContain(String(expectedOf('JNS-A')));
    expect(rowsOf('Loans').find((l) => l.loan_id === 'L-2')).toMatchObject({ returned_by: String(ME), check_result: 'ok' });
    expect(world.drive.files).toEqual([expect.objectContaining({ id: 'file-1', folderId: 'folder-1', name: 'L-2-1.jpg', contentType: 'image/jpeg', size: 303 })]);
    expect(world.props.DRIVE_FOLDER_ID).toBe('folder-1');
    expect(rowsOf('ReturnAttempts')).toEqual([
      expect.objectContaining({ loan_id: 'L-2', attempt: 1, photo_file_id: 'file-1', verdict: 'ok', request_id: 'r-eeeeeeeeeeeeeeeeeeee' }),
    ]);
  });

  it('a return makes three Sheet format calls (attempt, loan, message), not one per column (speed)', () => {
    const before = world_calls.formatCalls;
    write('loan.return', { code: 'JNS-A', typedG: expectedOf('JNS-A'), photo: PHOTO });
    expect(world_calls.formatCalls - before).toBe(3);
  });

  it('uses the folder already in DRIVE_FOLDER_ID', () => {
    world.drive.folders.set('kept', { name: 'Return photos' });
    world.props.DRIVE_FOLDER_ID = 'kept';
    write('loan.return', { code: 'JNS-A', typedG: expectedOf('JNS-A'), photo: PHOTO });
    expect(world.drive.files[0]!.folderId).toBe('kept');
  });

  it('off twice: retry, then crew; the copy then shows "checking" to others', () => {
    const off = expectedOf('JNS-A') + 50;
    expect(write('loan.return', { code: 'JNS-A', typedG: off, photo: PHOTO }, { requestId: 'r-ffffffffffffffffffff' })).toMatchObject({
      data: { verdict: 'retry', triesLeft: 1 },
    });
    expect(write('loan.return', { code: 'JNS-A', typedG: off, photo: PHOTO }, { requestId: 'r-gggggggggggggggggggg' })).toMatchObject({
      data: { verdict: 'crew' },
    });
    expect(rowsOf('Loans').find((l) => l.loan_id === 'L-2')).toMatchObject({ check_result: 'crew' });
    expect(call('copy.get', { code: 'JNS-A' }, OTHER)).toMatchObject({ data: { status: 'checking' } });
  });

  it('return for someone else: their loan closes with me as returned_by', () => {
    expect(write('loan.return', { code: 'TTR-A', typedG: expectedOf('TTR-A'), photo: PHOTO })).toMatchObject({
      data: { verdict: 'ok', forSomeoneElse: true },
    });
    expect(rowsOf('Loans').find((l) => l.loan_id === 'L-1')).toMatchObject({ tg_id: OTHER, returned_by: String(ME) });
  });

  it('refuses a copy that is not out, and a non-JPEG photo, without saving anything', () => {
    expect(write('loan.return', { code: 'CDN-B', typedG: 300, photo: PHOTO })).toMatchObject({ ok: false, code: 'conflict' });
    expect(write('loan.return', { code: 'JNS-A', typedG: 300, photo: 'iVBOR' + 'A'.repeat(400) })).toMatchObject({ ok: false, code: 'invalid' });
    expect(world.drive.files).toHaveLength(0);
    expect(rowsOf('ReturnAttempts')).toHaveLength(0);
  });
});

// ---- the connected scale ----

describe('doPost: the connected scale', () => {
  const SCALE_KEY = 's'.repeat(40);
  const report = (grams: number, placement: string, key = SCALE_KEY) =>
    post({ action: 'scale.report', key, scaleId: 'hogc-scale', state: grams > 0 ? 'placed' : 'empty', grams, placement, heartbeat: false });

  it('refuses a report without the right key, and when no key is set up', () => {
    expect(report(100, 'p-1')).toEqual({ ok: false, code: 'unauthorized' });
    world.props.SCALE_KEY = SCALE_KEY;
    expect(report(100, 'p-1', 'wrong'.repeat(8))).toEqual({ ok: false, code: 'unauthorized' });
    expect(post({ action: 'scale.report', key: SCALE_KEY, scaleId: 'hogc-scale', state: 'placed', grams: 'x', placement: 'p' })).toEqual({ ok: false, code: 'invalid' });
  });

  it('report → Weigh now → return: the weight is checked at 3 g and members never see it', () => {
    world.props.SCALE_KEY = SCALE_KEY;
    const grams = expectedOf('JNS-A') + 2.5;
    expect(report(grams, 'p-1')).toEqual({ ok: true, zero: null });
    const weigh = call('loan.weigh', { code: 'JNS-A' });
    expect(weigh).toEqual({ ok: true, data: { weighId: 'W-aaaaaaaaaaaaaaaaaaaa', scale: 'ok' } });
    expect(JSON.stringify(weigh)).not.toContain(String(Math.floor(grams)));
    const res = write('loan.return', { code: 'JNS-A', weighId: 'W-aaaaaaaaaaaaaaaaaaaa', photo: PHOTO });
    expect(res).toMatchObject({ ok: true, data: { verdict: 'ok' } });
    expect(rowsOf('ReturnAttempts')[0]).toMatchObject({ typed_g: grams, weighed_by: 'scale:W-aaaaaaaaaaaaaaaaaaaa', verdict: 'ok' });
  });

  it('4 g off is a retry with the scale', () => {
    world.props.SCALE_KEY = SCALE_KEY;
    report(expectedOf('JNS-A') + 4, 'p-1');
    call('loan.weigh', { code: 'JNS-A' });
    expect(write('loan.return', { code: 'JNS-A', weighId: 'W-aaaaaaaaaaaaaaaaaaaa', photo: PHOTO })).toMatchObject({ ok: true, data: { verdict: 'retry' } });
  });

  it('no scale reporting: Weigh now says offline and the return goes to a crew check', () => {
    expect(call('loan.weigh', { code: 'JNS-A' })).toEqual({ ok: true, data: { weighId: 'W-aaaaaaaaaaaaaaaaaaaa', scale: 'offline' } });
    expect(write('loan.return', { code: 'JNS-A', weighId: 'W-aaaaaaaaaaaaaaaaaaaa', photo: PHOTO })).toMatchObject({ ok: true, data: { verdict: 'crew' } });
  });

  it('crew.scale is crew only', () => {
    world.props.SCALE_KEY = SCALE_KEY;
    report(123.4, 'p-1');
    expect(call('crew.scale', {}, CREW)).toMatchObject({ ok: true, data: { online: true, state: 'placed', grams: 123.4 } });
    expect(call('crew.scale', {})).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('Zero the scale: crew ask, the scale is told on its next check-in, and says when it has done it', () => {
    world.props.SCALE_KEY = SCALE_KEY;
    report(0, '');
    expect(call('crew.scaleZero', {})).toMatchObject({ ok: false, code: 'forbidden' });
    const asked = call('crew.scaleZero', {}, CREW) as { ok: true; data: { id: string } };
    expect(asked.data.id).toMatch(/^Z-/);
    expect(call('crew.live', {}, CREW)).toMatchObject({ ok: true, data: { zero: { id: asked.data.id, state: 'waiting' } } });
    expect(report(0, '')).toEqual({ ok: true, zero: asked.data.id });
    const done = post({ action: 'scale.report', key: SCALE_KEY, scaleId: 'hogc-scale', state: 'empty', grams: 0, placement: '', zeroed: asked.data.id });
    expect(done).toEqual({ ok: true, zero: null });
    expect(call('crew.live', {}, CREW)).toMatchObject({ ok: true, data: { scale: { state: 'empty' }, zero: { state: 'done' } } });
  });

  it('crew.live: the stamp moves on after a write, so open dashboards reload', () => {
    const before = (call('crew.live', {}, CREW) as { ok: true; data: { changed: string } }).data.changed;
    expect(before).not.toBe('');
    expect(call('crew.live', {})).toMatchObject({ ok: false, code: 'forbidden' });
    expect(write('loan.return', { code: 'JNS-A', typedG: 1, photo: PHOTO })).toMatchObject({ ok: true });
    expect((call('crew.live', {}, CREW) as { ok: true; data: { changed: string } }).data.changed).not.toBe(before);
  });

  it('a Sheet without the weighed_by column yet still takes returns (before the migration runs)', () => {
    const sheet = world.book.getSheetByName('ReturnAttempts')!;
    sheet.values = sheet.values.map((r) => r.slice(0, -1));
    expect(write('loan.return', { code: 'JNS-A', typedG: expectedOf('JNS-A'), photo: PHOTO })).toMatchObject({ ok: true });
  });
});

describe('doPost: crew.resolve and crew.photo', () => {
  function flagJnsA(): string {
    const off = expectedOf('JNS-A') + 60;
    write('loan.return', { code: 'JNS-A', typedG: off, photo: PHOTO }, { requestId: 'r-iiiiiiiiiiiiiiiiiiii' });
    write('loan.return', { code: 'JNS-A', typedG: off, photo: PHOTO }, { requestId: 'r-jjjjjjjjjjjjjjjjjjjj' });
    return rowsOf('ReturnAttempts')[0]!.photo_file_id as string;
  }

  it('members are refused; crew get the photo bytes back from Drive', () => {
    const fileId = flagJnsA();
    expect(write('crew.resolve', { loanId: 'L-2', outcome: 'ok' })).toMatchObject({ ok: false, code: 'forbidden' });
    expect(call('crew.photo', { fileId })).toMatchObject({ ok: false, code: 'forbidden' });
    expect(call('crew.photo', { fileId }, CREW)).toEqual({ ok: true, data: { base64: PHOTO } });
  });

  it('Pieces missing: Loans resolved, Copies row out of use (Inactive), a StatusEvents row', () => {
    flagJnsA();
    expect(write('crew.resolve', { loanId: 'L-2', outcome: 'missing' }, { userId: CREW, requestId: 'r-kkkkkkkkkkkkkkkkkkkk' })).toEqual({
      ok: true,
      data: { loanId: 'L-2', outcome: 'missing' },
    });
    expect(rowsOf('Loans').find((l) => l.loan_id === 'L-2')).toMatchObject({ check_result: 'missing', resolved_by: String(CREW) });
    expect(rowsOf('Copies').find((c) => c.code === 'JNS-A')).toMatchObject({ status: 'Inactive', status_reason: 'Pieces missing (return check)' });
    expect(rowsOf('StatusEvents')).toEqual([expect.objectContaining({ code: 'JNS-A', from: 'Active', to: 'Inactive', by: String(CREW) })]);
  });
});

describe('journey: borrow → wrong weight twice → crew resolves (built Code.gs)', () => {
  const NEW = 300000003;
  let n = 0;
  const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
  const rid = () => (++n, `r-journey${'q'.repeat(11)}${B32[(n >> 5) & 31]}${B32[n & 31]}`);
  const member = (action: string, payload: unknown) => write(action, payload, { userId: NEW, firstName: 'Wei Ling', requestId: rid() });
  const crew = (action: string, payload: unknown) => write(action, payload, { userId: CREW, requestId: rid() });

  function borrowAndFlag(): string {
    expect(member('loan.borrow', { code: 'SPL-A', join: { cg: 'YA 12' } })).toMatchObject({ ok: true, data: { code: 'SPL-A' } });
    const loanId = (rowsOf('Loans').find((l) => l.code === 'SPL-A' && l.returned_at === '')!.loan_id) as string;
    const off = expectedOf('SPL-A') + 80;
    expect(member('loan.return', { code: 'SPL-A', typedG: off, photo: PHOTO })).toMatchObject({ data: { verdict: 'retry', triesLeft: 1 } });
    expect(member('loan.return', { code: 'SPL-A', typedG: off + 1, photo: PHOTO })).toMatchObject({ data: { verdict: 'crew' } });
    return loanId;
  }

  it('the flagged copy is blocked for members and shows up for crew with photos and numbers', () => {
    const loanId = borrowAndFlag();
    // Members: "Crew is checking", not borrowable, not counted as available in Find.
    expect(call('copy.get', { code: 'SPL-A' }, OTHER)).toMatchObject({ data: { status: 'checking' } });
    expect(write('loan.borrow', { code: 'SPL-A' }, { userId: OTHER, requestId: rid() })).toMatchObject({ ok: false, code: 'conflict' });
    const spl = (call('browse', {}, OTHER) as { data: { games: { gameId: string; free: number; total: number }[] } }).data.games.find((g) => g.gameId === 'SPL')!;
    expect(spl.free).toBe(spl.total - 1);
    // The member's own My games keeps it as "Crew checking" (no Return) until crew finish.
    expect((call('browse', {}, NEW, 'Wei Ling') as { data: { mine: unknown[] } }).data.mine).toEqual([expect.objectContaining({ code: 'SPL-A', checking: true })]);
    // Crew dashboard: one check with the borrower, the expected weight and both tries.
    const dash = call('crew.dashboard', {}, CREW) as { data: { counts: { checks: number }; checks: { loanId: string; name: string; cg: string; expectedG: number; tries: { typedG: number; photoFileId: string }[] }[] } };
    expect(dash.data.counts.checks).toBe(1);
    const check = dash.data.checks[0]!;
    expect(check).toMatchObject({ loanId, name: 'Wei Ling', cg: 'YA 12', expectedG: expectedOf('SPL-A') });
    expect(check.tries.map((t) => t.typedG)).toEqual([expectedOf('SPL-A') + 80, expectedOf('SPL-A') + 81]);
    for (const t of check.tries) expect(call('crew.photo', { fileId: t.photoFileId }, CREW)).toEqual({ ok: true, data: { base64: PHOTO } });
    // The borrowing history has it too, for crew only.
    expect(call('crew.history', { who: 'wei', gameId: 'SPL' }, CREW)).toMatchObject({ ok: true, data: { total: 1, rows: [{ loanId, name: 'Wei Ling', state: 'checking' }] } });
    expect(call('crew.history', {}, NEW)).toMatchObject({ ok: false, code: 'forbidden' });
    // Members can't open the dashboard or the photos.
    expect(call('crew.dashboard', {}, NEW)).toMatchObject({ ok: false, code: 'forbidden' });
    expect(call('crew.photo', { fileId: check.tries[0]!.photoFileId }, NEW)).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('All good: the copy is available again and the next member can borrow it', () => {
    const loanId = borrowAndFlag();
    expect(member('crew.resolve', { loanId, outcome: 'ok' })).toMatchObject({ ok: false, code: 'forbidden' });
    expect(crew('crew.resolve', { loanId, outcome: 'ok' })).toEqual({ ok: true, data: { loanId, outcome: 'ok' } });
    expect(rowsOf('Loans').find((l) => l.loan_id === loanId)).toMatchObject({ check_result: 'ok', resolved_by: String(CREW) });
    expect((call('crew.dashboard', {}, CREW) as { data: { counts: { checks: number } } }).data.counts.checks).toBe(0);
    expect(call('copy.get', { code: 'SPL-A' }, OTHER)).toMatchObject({ data: { status: 'free' } });
    expect(write('loan.borrow', { code: 'SPL-A' }, { userId: OTHER, requestId: rid() })).toMatchObject({ ok: true });
    expect(rowsOf('StatusEvents')).toEqual([]);
  });

  it('Crew skip the weighing: the loan closes with no photo or weight, and only crew can do it', () => {
    expect(write('loan.borrow', { code: 'SPL-A', join: { cg: 'YA12' } }, { userId: NEW, requestId: rid() })).toMatchObject({ ok: true });
    expect(member('crew.return', { code: 'SPL-A' })).toMatchObject({ ok: false, code: 'forbidden' });
    expect(crew('crew.return', { code: 5 })).toMatchObject({ ok: false, code: 'invalid' });
    expect(crew('crew.return', { code: 'SPL-A' })).toMatchObject({ ok: true, data: { verdict: 'ok', forSomeoneElse: true } });
    expect(rowsOf('Loans').at(-1)).toMatchObject({ code: 'SPL-A', check_result: 'ok', returned_by: String(CREW), flagged_at: '' });
    expect(rowsOf('ReturnAttempts').at(-1)).toMatchObject({ typed_g: '', photo_file_id: '', verdict: 'ok', weighed_by: 'crew' });
    expect(rowsOf('Reminders').at(-1)).toMatchObject({ kind: 'returned_for_you' });
    expect(call('copy.get', { code: 'SPL-A' }, OTHER)).toMatchObject({ data: { status: 'free' } });
  });

  it('Pieces missing: the copy is out of use (not Missing), logged, and nobody can borrow it', () => {
    const loanId = borrowAndFlag();
    expect(crew('crew.resolve', { loanId, outcome: 'missing' })).toEqual({ ok: true, data: { loanId, outcome: 'missing' } });
    expect(rowsOf('Copies').find((c) => c.code === 'SPL-A')).toMatchObject({ status: 'Inactive' });
    expect(rowsOf('StatusEvents')).toEqual([expect.objectContaining({ code: 'SPL-A', from: 'Active', to: 'Inactive', by: String(CREW) })]);
    // A copy that is out of use is not shown to members at all.
    expect(call('copy.get', { code: 'SPL-A' }, OTHER)).toMatchObject({ ok: false, code: 'not_found' });
    expect(write('loan.borrow', { code: 'SPL-A' }, { userId: OTHER, requestId: rid() })).toMatchObject({ ok: false, code: 'not_found' });
    const dash = call('crew.dashboard', {}, CREW) as { data: { counts: { checks: number; missing: number } } };
    expect(dash.data.counts).toMatchObject({ checks: 0, missing: 0 });
    // A second crew member tapping the other button afterwards is refused, not silently applied.
    expect(crew('crew.resolve', { loanId, outcome: 'ok' })).toMatchObject({ ok: false, code: 'conflict' });
  });
});

describe('Telegram messages (outbox + jobs)', () => {
  type Jobs = { sendQueued(): number; remindDueTonight(): number; remindOverdue(): number };
  const jobs = () => app as unknown as Jobs;
  const allow = (tgId: number) => {
    const m = world.book.getSheetByName('Members')!;
    const h = m.values[0] as string[];
    for (const r of m.values.slice(1)) if (String(r[h.indexOf('tg_id')]) === String(tgId)) r[h.indexOf('write_access')] = 'allowed';
  };

  it('a borrow queues "borrowed"; the job sends it to the borrower and records "sent"', () => {
    allow(ME);
    write('loan.borrow', { code: 'CDN-B' });
    expect(rowsOf('Reminders')).toEqual([expect.objectContaining({ kind: 'borrowed', result: 'queued' })]);
    expect(jobs().sendQueued()).toBe(1);
    const sent = world.telegram!.sent;
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe(`https://api.telegram.org/bot${TEST_BOT_TOKEN}/sendMessage`);
    expect(sent[0]!.body).toMatchObject({ chat_id: String(ME), text: expect.stringContaining('You borrowed Codenames (CDN-B)') });
    expect(rowsOf('Reminders')[0]!.result).toMatch(/^sent /);
    expect(world.logs.join('\n')).not.toContain(TEST_BOT_TOKEN);
    // Sending again does nothing: nothing is queued.
    expect(jobs().sendQueued()).toBe(0);
  });

  it('a backlog is dropped, not sent late; a fresh message still goes out', () => {
    allow(ME);
    write('loan.borrow', { code: 'CDN-B' });
    const sheet = world.book.getSheetByName('Reminders')!;
    const h = sheet.values[0] as string[];
    sheet.values[1]![h.indexOf('at')] = new Date(Date.now() - 16 * 60_000).toISOString();
    write('loan.return', { code: 'CDN-B', typedG: expectedOf('CDN-B'), photo: PHOTO }, { requestId: 'r-gggggggggggggggggggg' });
    expect(jobs().sendQueued()).toBe(2);
    expect(rowsOf('Reminders').map((r) => String(r.result))).toEqual(['skipped: too old', expect.stringMatching(/^sent /)]);
    expect(world.telegram!.sent).toHaveLength(1);
  });

  it('no write access: skipped, nothing sent', () => {
    write('loan.borrow', { code: 'CDN-B' });
    jobs().sendQueued();
    expect(world.telegram?.sent ?? []).toHaveLength(0);
    expect(rowsOf('Reminders')[0]!.result).toBe('skipped: no write access');
  });

  it('a Telegram error is recorded without the token', () => {
    allow(ME);
    world.telegram = { sent: [], reply: () => ({ code: 403, text: '{"ok":false,"description":"Forbidden: bot was blocked by the user"}' }) };
    write('loan.borrow', { code: 'CDN-B' });
    jobs().sendQueued();
    expect(rowsOf('Reminders')[0]!.result).toBe('error: 403 Forbidden: bot was blocked by the user');
  });

  it('crew Message: asks Telegram for the username, saves and logs none of it; members are refused', () => {
    const ask = (as: number) =>
      JSON.parse(
        app.doPost({ postData: { contents: JSON.stringify({ action: 'crew.contact', initData: signInitData({ user: { id: as, first_name: 'X' } }), payload: { loanId: 'L-1' } }) } }).getContent(),
      ) as { ok: boolean; code?: string; message?: string; data?: { url: string } };
    world.telegram = { sent: [], reply: () => ({ code: 200, text: '{"ok":true,"result":{"id":200000002,"username":"junhao_tg"}}' }) };
    expect(ask(ME)).toMatchObject({ ok: false, code: 'forbidden' });
    expect(world.telegram.sent).toHaveLength(0);
    const res = ask(CREW);
    expect(res.data?.url).toMatch(/^https:\/\/t\.me\/junhao_tg\?text=Hi%20Jun%20Hao/);
    expect(world.telegram.sent).toEqual([{ url: `https://api.telegram.org/bot${TEST_BOT_TOKEN}/getChat`, body: { chat_id: String(OTHER) } }]);
    expect(JSON.stringify(rowsOf('Members'))).not.toContain('junhao_tg');
    expect(world.logs.join('\n')).not.toMatch(/junhao_tg/);
    world.telegram.reply = () => ({ code: 400, text: '{"ok":false,"description":"Bad Request: chat not found"}' });
    expect(ask(CREW)).toMatchObject({ ok: false, code: 'not_found', message: "Can't open a chat: Jun Hao has no Telegram username." });
    world.telegram.reply = () => ({ code: 502, text: 'oops' });
    expect(ask(CREW)).toMatchObject({ ok: false, code: 'busy' });
    (app as unknown as { UrlFetchApp: { fetchAll: () => never } }).UrlFetchApp.fetchAll = () => {
      throw new Error(`Address unavailable: https://api.telegram.org/bot${TEST_BOT_TOKEN}/getChat`);
    };
    expect(ask(CREW)).toMatchObject({ ok: false, code: 'busy' });
    expect(world.logs.join('\n')).not.toContain(TEST_BOT_TOKEN);
  });

  it('crew Settings: ICs only; an invite link makes one person crew, once', () => {
    const ask = (as: number, action: string, payload: unknown = {}, n = 1) =>
      JSON.parse(
        app.doPost({ postData: { contents: JSON.stringify({ action, initData: signInitData({ user: { id: as, first_name: 'Sarah' } }), payload, requestId: `r-${String.fromCharCode(96 + n).repeat(20)}` }) } }).getContent(),
      ) as { ok: boolean; code?: string; data?: Record<string, unknown> & { crew: { name: string }[]; invites: { id: string }[] } };
    for (const as of [ME, CREW, 555]) {
      expect(ask(as, 'crew.team')).toMatchObject({ ok: false, code: 'forbidden' });
      expect(ask(as, 'crew.invite', { name: 'Me' })).toMatchObject({ ok: false, code: 'forbidden' });
      expect(ask(as, 'crew.add', { id: String(as) })).toMatchObject({ ok: false, code: 'forbidden' });
      expect(ask(as, 'crew.remove', { id: String(CREW) })).toMatchObject({ ok: false, code: 'forbidden' });
    }
    const named = () => rowsOf('Crew').filter((r) => r.tg_id !== '');
    expect(named()).toHaveLength(2);
    const made = ask(IC, 'crew.invite', { name: 'Sarah' }, 2);
    const invite = String(made.data!.id);
    expect(ask(IC, 'crew.team').data!.invites).toHaveLength(1);
    // A person who has never used the app, then someone else with the same link.
    expect(ask(555, 'crew.join', { invite }, 3)).toMatchObject({ ok: true, data: { already: false } });
    expect(ask(556, 'crew.join', { invite }, 4)).toMatchObject({ ok: false, code: 'conflict' });
    expect(ask(555, 'session')).toMatchObject({ ok: true, data: { role: 'crew' } });
    expect(named()).toHaveLength(3);
    expect(String(rowsOf('Crew')[2]!.tg_id)).toBe('555');
    expect(ask(IC, 'crew.add', { id: String(ME) }, 5)).toMatchObject({ ok: true });
    expect(ask(ME, 'session')).toMatchObject({ data: { role: 'crew' } });
    expect(ask(IC, 'crew.remove', { id: '555' }, 6)).toMatchObject({ ok: true });
    expect(ask(555, 'session')).toMatchObject({ data: { role: 'member' } });
    expect(ask(IC, 'crew.remove', { id: String(IC) }, 7)).toMatchObject({ ok: false, code: 'conflict' });
    expect(world.logs.join('\n')).not.toContain(invite.slice(-20));
  });

  it('return for someone else tells the borrower who returned it', () => {
    allow(OTHER);
    write('loan.return', { code: 'TTR-A', typedG: expectedOf('TTR-A'), photo: PHOTO });
    jobs().sendQueued();
    expect(world.telegram!.sent[0]!.body).toMatchObject({ chat_id: String(OTHER), text: expect.stringContaining('Jia Hui returned Ticket to Ride for you') });
  });

  it('22:00: one "due tonight" per open loan due today, with a Return now button; never twice', () => {
    allow(ME);
    allow(OTHER);
    const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    const loans = world.book.getSheetByName('Loans')!;
    const h = loans.values[0] as string[];
    for (const r of loans.values.slice(1)) if (r[h.indexOf('returned_at')] === '') r[h.indexOf('due_on')] = today;
    expect(jobs().remindDueTonight()).toBe(2);
    const bodies = world.telegram!.sent.map((s) => s.body);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toMatchObject({
      text: expect.stringContaining('is due back tonight'),
      reply_markup: { inline_keyboard: [[{ text: '↩️ Return now', url: expect.stringMatching(/^https:\/\/t\.me\/hogc_boardgames_bot\?startapp=c_/) }]] },
    });
    expect(jobs().remindDueTonight()).toBe(0);
  });

  it('09:00: one overdue nudge per loan past its day', () => {
    allow(OTHER);
    const loans = world.book.getSheetByName('Loans')!;
    const h = loans.values[0] as string[];
    for (const r of loans.values.slice(1)) r[h.indexOf('due_on')] = '2026-11-01';
    expect(jobs().remindOverdue()).toBe(2);
    expect(world.telegram!.sent.filter((s) => String(s.body.text).includes('is overdue'))).toHaveLength(1); // ME has no write access
    expect(jobs().remindOverdue()).toBe(0);
  });

  it('crew decisions are sent to the borrower', () => {
    allow(ME);
    const off = expectedOf('JNS-A') + 70;
    write('loan.return', { code: 'JNS-A', typedG: off, photo: PHOTO }, { requestId: 'r-llllllllllllllllllll' });
    write('loan.return', { code: 'JNS-A', typedG: off, photo: PHOTO }, { requestId: 'r-mmmmmmmmmmmmmmmmmmmm' });
    write('crew.resolve', { loanId: 'L-2', outcome: 'ok' }, { userId: CREW, requestId: 'r-nnnnnnnnnnnnnnnnnnnn' });
    jobs().sendQueued();
    const texts = world.telegram!.sent.map((s) => String(s.body.text));
    expect(texts).toEqual([expect.stringContaining('the crew will check it'), expect.stringContaining('all good')]);
  });
});

describe('daily housekeeping (03:00)', () => {
  type Jobs = { dailyHousekeeping(): string; sendQueued(): number };
  it('deletes photos older than 30 days (not ones a crew check needs) and writes one Health row', () => {
    write('loan.return', { code: 'JNS-A', typedG: expectedOf('JNS-A'), photo: PHOTO }, { requestId: 'r-oooooooooooooooooooo' });
    const sheet = world.book.getSheetByName('ReturnAttempts')!;
    const h = sheet.values[0] as string[];
    sheet.values[1]![h.indexOf('at')] = '2026-01-01T10:00:00+08:00';
    const msg = (app as unknown as Jobs).dailyHousekeeping();
    expect(msg).toMatch(/^housekeeping: 1 photo\(s\) deleted, health written for \d{4}-\d\d-\d\d$/);
    expect((world.drive.files[0] as { trashed?: boolean }).trashed).toBe(true);
    expect(rowsOf('ReturnAttempts')[0]).toMatchObject({ photo_file_id: 'deleted' });
    expect(rowsOf('Health')).toHaveLength(1);
    expect((app as unknown as Jobs).dailyHousekeeping()).toMatch(/0 photo\(s\) deleted, health already written/);
    expect(rowsOf('Health')).toHaveLength(1);
  });

  it('the every-minute job installs any missing trigger by itself', () => {
    world.triggers = [{ handler: 'sendQueued', every: '1m' }];
    (app as unknown as Jobs).sendQueued();
    expect(world.triggers.map((t) => t.handler).sort()).toEqual(['dailyHousekeeping', 'onSheetChange', 'remindDueTonight', 'remindOverdue', 'sendQueued']);
    // The change trigger is tried once only (it is not re-created every minute if Google refused it).
    world.triggers = world.triggers.filter((t) => t.handler !== 'onSheetChange');
    (app as unknown as Jobs).sendQueued();
    expect(world.triggers.map((t) => t.handler)).not.toContain('onSheetChange');
  });
});

describe('moments (built Code.gs)', () => {
  it('the Moments tab is created on first use; post → crew approve → listed; hidden photos are cleaned up', () => {
    expect(world.book.getSheetByName('Moments')).toBeNull();
    expect(write('moment.post', { code: 'JNS-A', caption: 'Lunge for the totem!', photo: PHOTO, consent: true }, { requestId: 'r-pppppppppppppppppppp' })).toEqual({
      ok: true,
      data: { id: 'M-pppppppppppppppppppp', status: 'pending' },
    });
    expect(world.book.getSheetByName('Moments')!.values[0]).toEqual([...TABS.Moments]);
    expect(call('moment.list', { gameId: 'JNS' })).toEqual({ ok: true, data: { moments: [] } });
    expect(call('crew.dashboard', {}, CREW)).toMatchObject({ data: { moments: [expect.objectContaining({ caption: 'Lunge for the totem!' })] } });
    expect(write('crew.moment', { id: 'M-pppppppppppppppppppp', decision: 'approve' }, { userId: CREW, requestId: 'r-qqqqqqqqqqqqqqqqqqqq' })).toMatchObject({ ok: true });
    expect(call('moment.list', { gameId: 'jns' }, OTHER)).toMatchObject({ data: { moments: [{ caption: 'Lunge for the totem!', by: 'J.H.' }] } });
    expect(call('moment.photo', { id: 'M-pppppppppppppppppppp' }, OTHER)).toEqual({ ok: true, data: { base64: PHOTO } });
    write('crew.moment', { id: 'M-pppppppppppppppppppp', decision: 'hide' }, { userId: CREW, requestId: 'r-rrrrrrrrrrrrrrrrrrrr' });
    (app as unknown as { dailyHousekeeping(): string }).dailyHousekeeping();
    expect(rowsOf('Moments')[0]).toMatchObject({ status: 'hidden', photo_file_id: 'deleted' });
  });

  it('members cannot post for a game they never had', () => {
    expect(write('moment.post', { code: 'CDN-B', caption: 'x', photo: PHOTO, consent: true })).toMatchObject({ ok: false, code: 'forbidden' });
  });
});

describe('speed: boot and the shared cache', () => {
  it('boot answers session, browse and the sticker copy in one call', () => {
    const r = call('boot', { code: 'cdn-b' }) as { ok: true; data: { session: unknown; browse: { games: unknown[] }; copy: { code: string } } };
    expect(r.ok).toBe(true);
    expect(r.data.session).toEqual({ member: true, role: 'member', writeAccess: 'unknown', scaleReturns: false, weighBorrow: false, maxGames: 30 });
    expect(r.data.browse.games.length).toBeGreaterThan(50);
    expect(r.data.copy).toMatchObject({ code: 'CDN-B', status: 'free' });
    expect(call('boot', { code: 'ZZZ-9' })).toMatchObject({ ok: true, data: { copy: null } });
    expect(call('boot', {})).not.toHaveProperty('data.copy');
  });

  it('reads Games/Copies/Crew/Settings once, then serves them from the cache; writes drop the cached copy', () => {
    call('boot', {});
    expect([...world.cache!.keys()].sort()).toEqual(['Copies', 'Crew', 'Games', 'Loans:live', 'Members', 'Settings'].map((n) => `tab:v3:${n}:0:0`));
    // A hand edit in the Sheet is not seen while the cached copy lives…
    const copies = world.book.getSheetByName('Copies')!;
    const h = copies.values[0] as string[];
    const row = copies.values.find((r) => r[h.indexOf('code')] === 'CDN-B')!;
    row[h.indexOf('shelf')] = 'Z9';
    expect(call('copy.get', { code: 'CDN-B' })).toMatchObject({ data: { shelf: '?' } });
    // …but a crew edit through the app is seen at once.
    write('crew.shelf', { code: 'CDN-B', shelf: 'B3' }, { userId: CREW, requestId: 'r-ssssssssssssssssssss' });
    expect(call('copy.get', { code: 'CDN-B' })).toMatchObject({ data: { shelf: 'B3' } });
  });

  it('writes never trust the cache: a borrow sees a copy that was just set Inactive in the Sheet', () => {
    call('browse', {});
    const copies = world.book.getSheetByName('Copies')!;
    const h = copies.values[0] as string[];
    copies.values.find((r) => r[h.indexOf('code')] === 'CDN-B')![h.indexOf('status')] = 'Inactive';
    expect(write('loan.borrow', { code: 'CDN-B' })).toMatchObject({ ok: false, code: 'not_found' });
  });
});

describe('speed: start-up reads without the Sheet', () => {
  const opens = () => world.calls.getActive + world.calls.openById.length;
  const loansTab = () => {
    const sheet = world.book.getSheetByName('Loans')!;
    const h = sheet.values[0] as string[];
    return { sheet, col: (name: string) => h.indexOf(name) };
  };

  it('the second boot, browse, copy.get and session never open the Sheet', () => {
    call('boot', { code: 'CDN-B' });
    const before = opens();
    expect(call('boot', { code: 'CDN-B' })).toMatchObject({ ok: true, data: { copy: { code: 'CDN-B', status: 'free' } } });
    expect(call('browse', {})).toMatchObject({ ok: true, data: { mine: [{ code: 'JNS-A' }] } });
    expect(call('copy.get', { code: 'TTR-A' })).toMatchObject({ data: { status: 'out', outWithInitials: 'J.H.' } });
    expect(call('session', {}, CREW)).toMatchObject({ data: { role: 'crew' } });
    expect(opens()).toBe(before);
  });

  it('a borrow or return through the app shows at once', () => {
    call('boot', {});
    expect(write('loan.borrow', { code: 'CDN-B' })).toMatchObject({ ok: true });
    expect(call('copy.get', { code: 'CDN-B' })).toMatchObject({ data: { status: 'out', mine: true } });
    expect(call('browse', {})).toMatchObject({ data: { mine: [{ code: 'JNS-A' }, { code: 'CDN-B' }] } });
    // A brand-new member joining with their first borrow is a member on the next start-up read.
    expect(call('session', {}, 300000003, 'New')).toMatchObject({ data: { member: false } });
    expect(write('loan.borrow', { code: 'SPL-A', join: { cg: 'BE5' } }, { userId: 300000003, firstName: 'New', requestId: 'r-nnnnnnnnnnnnnnnnnnnn' })).toMatchObject({ ok: true });
    expect(call('session', {}, 300000003, 'New')).toMatchObject({ data: { member: true } });
  });

  it('a hand edit of a loan shows as soon as onEdit fires (and within the cache time without it)', () => {
    call('copy.get', { code: 'TTR-A' });
    const { sheet, col } = loansTab();
    sheet.values.find((r) => r[col('loan_id')] === 'L-1')![col('returned_at')] = '2026-11-29T20:00:00+08:00';
    expect(call('copy.get', { code: 'TTR-A' })).toMatchObject({ data: { status: 'out' } });
    (app as unknown as { onEdit(e: unknown): void }).onEdit({ range: { getSheet: () => ({ getName: () => 'Loans' }) } });
    expect(call('copy.get', { code: 'TTR-A' })).toMatchObject({ data: { status: 'free' } });
  });

  it('a row deleted by hand shows as soon as the change trigger fires; a plain edit is left to onEdit', () => {
    call('session', {}, CREW);
    const crew = world.book.getSheetByName('Crew')!;
    const h = crew.values[0] as string[];
    crew.values.splice(crew.values.findIndex((r) => r[h.indexOf('tg_id')] === CREW), 1);
    const change = (app as unknown as { onSheetChange(e: unknown): void }).onSheetChange;
    change({ changeType: 'EDIT' });
    expect(call('session', {}, CREW)).toMatchObject({ data: { role: 'crew' } });
    change({ changeType: 'REMOVE_ROW' });
    expect(call('session', {}, CREW)).toMatchObject({ data: { role: 'member' } });
  });

  it('a borrow never trusts the cached loans', () => {
    call('copy.get', { code: 'CDN-B' });
    const { sheet, col } = loansTab();
    const row = sheet.values[0]!.map(() => '' as string | number | boolean | null);
    row[col('loan_id')] = 'L-hand';
    row[col('code')] = 'CDN-B';
    row[col('tg_id')] = OTHER;
    row[col('due_on')] = '2026-11-30';
    sheet.values.push(row);
    expect(write('loan.borrow', { code: 'CDN-B' })).toMatchObject({ ok: false, code: 'conflict' });
  });

  it('crew actions read Crew from the Sheet even after start-up reads cached it', () => {
    expect(call('session', {}, CREW)).toMatchObject({ data: { role: 'crew' } });
    const crew = world.book.getSheetByName('Crew')!;
    const h = crew.values[0] as string[];
    crew.values.find((r) => r[h.indexOf('tg_id')] === CREW)![h.indexOf('active')] = false;
    expect(call('crew.dashboard', {}, CREW)).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('the every-minute job fills the cache, so the first person in opens no Sheet', () => {
    (app as unknown as { sendQueued(): number }).sendQueued();
    const before = opens();
    expect(call('boot', { code: 'CDN-B' })).toMatchObject({ ok: true, data: { session: { member: true }, copy: { code: 'CDN-B' } } });
    expect(opens()).toBe(before);
  });

  it('/exec?speed=1 times the cache path against the Sheet path and returns numbers only', () => {
    const speed = () => (JSON.parse(app.doGet({ parameter: { speed: '1' } }).getContent()) as { speed: Record<string, unknown> }).speed;
    expect(speed()).toEqual({ cacheMs: expect.any(Number), openedSheet: true, sheetMs: expect.any(Number) });
    expect(speed()).toMatchObject({ openedSheet: false });
  });

  it('a tab too big for one cache value is split and read back whole', () => {
    const members = world.book.getSheetByName('Members')!;
    for (let i = 0; i < 1500; i++) members.values.push([400000000 + i, `Person ${i} é`, '', 'BE5', '1', '2026-11-29T10:00:00+08:00', 'allowed', '2026-11-29T10:00:00+08:00']);
    call('session', {});
    expect([...world.cache!.keys()].filter((k) => k.startsWith('tab:v3:Members:0:')).length).toBeGreaterThan(1);
    expect([...world.cache!.values()].every((v) => v.length <= 100_000)).toBe(true);
    const before = opens();
    expect(call('session', {}, 400001499, 'Person')).toMatchObject({ data: { member: true } });
    expect(opens()).toBe(before);
  });
});

describe('speed: borrow and return read the Sheet as little as is safe', () => {
  const reads = (fn: () => unknown): number => {
    const before = world_calls.reads;
    fn();
    return world_calls.reads - before;
  };
  const warm = () => (app as unknown as { sendQueued(): number }).sendQueued();

  it('a borrow reads Loans and Copies, then the Reminders tab to add its message', () => {
    warm();
    let res: unknown;
    const n = reads(() => (res = write('loan.borrow', { code: 'CDN-B' })));
    expect(res).toMatchObject({ ok: true });
    expect(n).toBe(3); // was 10
    expect(rowsOf('Loans').at(-1)).toMatchObject({ code: 'CDN-B' });
    expect(rowsOf('Reminders').at(-1)).toMatchObject({ kind: 'borrowed' });
  });

  it('three games in one borrow cost the same reads as one, and each gets its loan and message', () => {
    warm();
    let res: unknown;
    const n = reads(() => (res = write('loan.borrowMany', { codes: ['CDN-B', 'SPL-A', 'SPL-B'] })));
    expect(res).toMatchObject({ ok: true, data: { borrowed: [{ code: 'CDN-B' }, { code: 'SPL-A' }, { code: 'SPL-B' }], failed: [] } });
    expect(n).toBe(3); // was 20
    expect(rowsOf('Loans').slice(-3).map((r) => r.code)).toEqual(['CDN-B', 'SPL-A', 'SPL-B']);
    expect(rowsOf('Reminders').filter((r) => r.kind === 'borrowed')).toHaveLength(3);
    // The same copy twice in one request is still one loan.
    expect(write('loan.borrowMany', { codes: ['AVL-B', 'AVL-B'] }, { requestId: 'r-dddddddddddddddddddd' })).toMatchObject({ data: { borrowed: [{ code: 'AVL-B' }] } });
    expect(rowsOf('Loans').filter((r) => r.code === 'AVL-B')).toHaveLength(1);
  });

  it('a return reads ReturnAttempts, Loans and Copies, then only what it must to write', () => {
    warm();
    let res: unknown;
    const n = reads(() => (res = write('loan.return', { code: 'JNS-A', typedG: 1, photo: PHOTO })));
    expect(res).toMatchObject({ ok: true, data: { verdict: 'retry' } });
    expect(n).toBe(3); // was 7
    expect(rowsOf('ReturnAttempts').at(-1)).toMatchObject({ verdict: 'retry', attempt: 1 });
    const m = reads(() => (res = write('loan.return', { code: 'JNS-A', typedG: 2, photo: PHOTO }, { requestId: 'r-eeeeeeeeeeeeeeeeeeee' })));
    expect(res).toMatchObject({ ok: true, data: { verdict: 'crew' } });
    expect(m).toBe(5); // + Loans (update, read again on purpose) + Reminders (add)
    expect(rowsOf('Loans').find((r) => r.loan_id === 'L-2')).toMatchObject({ check_result: 'crew' });
    expect(rowsOf('ReturnAttempts')).toHaveLength(2);
  });

  it('a first-time borrow that fails on its return day adds no member and no loan', () => {
    const before = { members: rowsOf('Members').length, loans: rowsOf('Loans').length };
    expect(write('loan.borrowMany', { codes: ['CDN-B'], join: { cg: 'BE5' }, dueOn: '2020-01-01' }, { userId: 300000003, firstName: 'New' })).toMatchObject({ ok: false, code: 'invalid' });
    expect({ members: rowsOf('Members').length, loans: rowsOf('Loans').length }).toEqual(before);
  });

  it('a borrow still reads Loans and Copies from the Sheet even when everything is cached', () => {
    warm();
    call('boot', {});
    const copies = world.book.getSheetByName('Copies')!;
    const h = copies.values[0] as string[];
    copies.values.find((r) => r[h.indexOf('code')] === 'CDN-B')![h.indexOf('status')] = 'Missing';
    expect(write('loan.borrow', { code: 'CDN-B' })).toMatchObject({ ok: false, code: 'conflict' });
  });

  it('crew actions read every tab from the Sheet, as before', () => {
    warm();
    const games = world.book.getSheetByName('Games')!;
    const h = games.values[0] as string[];
    games.values.find((r) => r[h.indexOf('game_id')] === 'CDN')![h.indexOf('title')] = 'Codenames (hand edit)';
    expect(write('crew.borrowFor', { code: 'CDN-B', name: 'Walk In', cg: 'BE5' }, { userId: CREW, requestId: 'r-cccccccccccccccccccc' })).toMatchObject({ ok: true });
    expect(call('crew.dashboard', {}, CREW)).toMatchObject({ ok: true });
  });
});

describe('tidySheet (built Code.gs)', () => {
  type Jobs = { tidySheet(): string; sendQueued(): number };
  it('styles every tab, adds the Guide and helper columns, cleans data, and stays out of the app columns', () => {
    const copies = world.book.getSheetByName('Copies')!;
    const ch = copies.values[0] as string[];
    copies.values[1]![ch.indexOf('status')] = ' missing ';
    copies.values[1]![ch.indexOf('code')] = copies.values[1]![ch.indexOf('code')]!.toString().toLowerCase() + ' ';
    const msg = (app as unknown as Jobs).tidySheet();
    expect(msg).toMatch(/^tidySheet v\d+: 10 tabs styled, \d+ cell\(s\) cleaned/);
    expect(world.book.getSheetByName('Guide')!.values[0]![0]).toBe('HOGC Board Games: how this Sheet works');
    expect(copies.values[1]![ch.indexOf('status')]).toBe('Missing');
    const loans = world.book.getSheetByName('Loans')!;
    expect(loans.frozenRows).toBe(1);
    expect((loans.values[0] as string[]).slice(-3)).toEqual(['↳ game (auto)', '↳ borrower (auto)', '↳ CG (auto)']);
    expect([...loans.formulas.values()][0]).toMatch(/^=\{"↳ game \(auto\)"; ARRAYFORMULA/);
    expect(loans.hidden.has(TABS.Loans.indexOf('request_id') + 1)).toBe(true);
    expect(loans.rules).toHaveLength(3);
    expect(loans.protections.filter((p) => !p.removed)).toHaveLength(1);
    expect(world.props.TIDY_VERSION).toBeTruthy();

    // A borrow after tidying writes only the app columns: the helper formulas stay.
    const before = [...loans.formulas.entries()];
    expect(write('loan.borrow', { code: 'CDN-B' })).toMatchObject({ ok: true });
    expect([...loans.formulas.entries()]).toEqual(before);
    const added = loans.values.at(-1)!;
    expect(added[TABS.Loans.indexOf('code')]).toBe('CDN-B');
    expect(added.length).toBeLessThanOrEqual(TABS.Loans.length);

    // Running it again replaces (not doubles) the header protection.
    (app as unknown as Jobs).tidySheet();
    expect(loans.protections.filter((p) => !p.removed)).toHaveLength(1);
    expect((loans.values[0] as string[]).filter((h) => h.startsWith('↳'))).toHaveLength(3);
  });

  it('runs once by itself from the every-minute job', () => {
    expect(world.props.TIDY_VERSION).toBeUndefined();
    (app as unknown as Jobs).sendQueued();
    expect(world.book.getSheetByName('Guide')).not.toBeNull();
    const v = world.props.TIDY_VERSION;
    world.book.sheets.delete('Guide');
    (app as unknown as Jobs).sendQueued();
    expect(world.book.getSheetByName('Guide')).toBeNull();
    expect(world.props.TIDY_VERSION).toBe(v);
  });
});

describe('bug sweep fixes (server)', () => {
  it('crew edits reach rows typed by hand in lower case', () => {
    const copies = world.book.getSheetByName('Copies')!;
    const h = copies.values[0] as string[];
    const row = copies.values.find((r) => r[h.indexOf('code')] === 'CDN-B')!;
    row[h.indexOf('code')] = ' cdn-b';
    expect(write('crew.shelf', { code: 'CDN-B', shelf: 'C2' }, { userId: CREW, requestId: 'r-tttttttttttttttttttt' })).toMatchObject({ ok: true });
    expect(row[h.indexOf('shelf')]).toBe('C2');
  });

  it('an update that finds no row fails instead of saying Saved', () => {
    write('crew.shelf', { code: 'CDN-B', shelf: 'C2' }, { userId: CREW, requestId: 'r-uuuuuuuuuuuuuuuuuuuu' });
    const copies = world.book.getSheetByName('Copies')!;
    const h = copies.values[0] as string[];
    // The row disappears between the read and the write (deleted by hand): no silent "Saved".
    const games = world.book.getSheetByName('Games')!;
    const gh = games.values[0] as string[];
    games.values = games.values.filter((r, i) => i === 0 || r[gh.indexOf('game_id')] !== 'CDN');
    expect(write('crew.video', { gameId: 'CDN', which: 'hook', ok: false }, { userId: CREW, requestId: 'r-vvvvvvvvvvvvvvvvvvvv' })).toMatchObject({ ok: false });
    expect(h.length).toBeGreaterThan(0);
  });

  it('a network failure marks queued messages "error: network", is not re-sent, and logs no token', () => {
    const m = world.book.getSheetByName('Members')!;
    const mh = m.values[0] as string[];
    m.values[1]![mh.indexOf('write_access')] = 'allowed';
    write('loan.borrow', { code: 'CDN-B' });
    world.telegram = { sent: [] };
    const services = fakeServices(world) as { UrlFetchApp: unknown };
    void services;
    const ctx = app as unknown as { UrlFetchApp: { fetchAll: () => never }; sendQueued(): number };
    ctx.UrlFetchApp.fetchAll = () => {
      throw new Error(`Address unavailable: https://api.telegram.org/bot${TEST_BOT_TOKEN}/sendMessage`);
    };
    ctx.sendQueued();
    expect(rowsOf('Reminders')[0]!.result).toBe('error: network');
    expect(world.logs.join('\n')).not.toContain(TEST_BOT_TOKEN);
    expect(ctx.sendQueued()).toBe(0);
  });

  it('photos outside the app folder (or not images) are never served', () => {
    world.drive.folders.set('elsewhere', { name: 'Private' });
    world.drive.files.push({ id: 'secret-doc', folderId: 'elsewhere', name: 'tax.pdf', contentType: 'application/pdf', size: 3, bytes: [1, 2, 3] });
    const games = world.book.getSheetByName('Games')!;
    const gh = games.values[0] as string[];
    games.values.find((r) => r[gh.indexOf('game_id')] === 'CDN')![gh.indexOf('box_photo_file_id')] = 'secret-doc';
    expect(call('game.photo', { gameId: 'CDN' })).toMatchObject({ ok: false, code: 'error' });
  });

  it('removing someone from Crew takes effect at once (Crew is never cached)', () => {
    expect(call('crew.dashboard', {}, CREW)).toMatchObject({ ok: true });
    const crew = world.book.getSheetByName('Crew')!;
    const h = crew.values[0] as string[];
    crew.values.find((r) => r[h.indexOf('tg_id')] === CREW)![h.indexOf('active')] = false;
    expect(call('crew.dashboard', {}, CREW)).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('a cached tab is never served after a write bumped its version', () => {
    call('browse', {});
    write('crew.shelf', { code: 'CDN-B', shelf: 'D4' }, { userId: CREW, requestId: 'r-wwwwwwwwwwwwwwwwwwww' });
    const stale = [...world.cache!.keys()].filter((k) => k.startsWith('tab:v3:Copies:0:'));
    expect(stale).toHaveLength(1); // the old entry may linger, but nothing reads version 0 any more
    expect(call('copy.get', { code: 'CDN-B' })).toMatchObject({ data: { shelf: 'D4' } });
  });
});

describe('one-off migrations', () => {
  it('ticks the checked videos once, only where the Sheet still has the same link', () => {
    const games = world.book.getSheetByName('Games')!;
    const h = games.values[0] as string[];
    const row = (id: string) => games.values.find((r) => r[h.indexOf('game_id')] === id)!;
    // Crew changed Codenames' how-to link: it must not be ticked.
    row('CDN')[h.indexOf('howto_url')] = 'https://www.youtube.com/watch?v=somethingElse1';
    (app as unknown as { sendQueued(): number }).sendQueued();
    expect(row('CDN')[h.indexOf('hook_ok')]).toBe(true);
    expect(row('CDN')[h.indexOf('howto_ok')]).toBe(false);
    expect(row('AVL')[h.indexOf('howto_ok')]).toBe(true);
    expect(world.props.MIGRATIONS_DONE).toBe('videos-2026-12-01,titles-2026-12-01,new-games-2026-12-01,settings-2026-12-01,ranks-2026-12-01,shorts-2026-12-01,shorts-po-2026-12-01,shorts-po2-2026-12-01,shorts-po3-2026-12-01,videos-po4-2026-12-01,scale-2026-12-11,location-2026-12-22,places-2026-12-22,member-weights-2026-12-25,no-limits-2026-12-25');
    expect(row('UGD')[h.indexOf('howto_url')]).toBe('https://www.youtube.com/watch?v=MqKAoTS4gy8');
    expect(row('UGD')[h.indexOf('howto_ok')]).toBe(true);
    expect(row('UNF')[h.indexOf('hook_url')]).toBe('https://www.youtube.com/shorts/mqGPynMqm2o');
    expect(row('UNF')[h.indexOf('hook_ok')]).toBe(true);
    expect(row('CDN')[h.indexOf('hook_url')]).toBe('https://www.youtube.com/shorts/vccar8XmyQ0');
    expect(row('SPL')[h.indexOf('hook_ok')]).toBe(true);
    expect(row('AZL')[h.indexOf('title')]).toBe('Azul');
    expect(rowsOf('Copies').filter((c) => String(c.code).startsWith('CHS-'))).toHaveLength(3);
    expect(rowsOf('Copies').find((c) => c.code === 'MNI-A')).toMatchObject({ game_id: 'MNI', status: 'Active', weight_g: '' });
    expect(rowsOf('Settings').map((s) => s.key)).toEqual(expect.arrayContaining(['max_loan_days', 'max_games_per_borrow', 'featured']));
    expect(call('copy.get', { code: 'AZL-B' })).toMatchObject({ data: { title: 'Azul', status: 'free' } });
    expect(row('AVL')[h.indexOf('loans_rank')]).toBe(1);
    expect(row('CDN')[h.indexOf('howto_title')]).toBe('How to play Codenames · 3 min');
    expect(row('AVL')[h.indexOf('hook_title')]).toBe('Avalon: Short');
    expect(call('copy.get', { code: 'AVL-B' })).toMatchObject({ data: { hook: { url: expect.stringContaining('youtube') } } });
    row('AVL')[h.indexOf('howto_ok')] = false;
    (app as unknown as { sendQueued(): number }).sendQueued();
    expect(row('AVL')[h.indexOf('howto_ok')]).toBe(false);
  });
});

describe('box location (crew set it, members see it)', () => {
  it('members are refused; crew save one tidy line; the copy and Where is it show it', () => {
    expect(write('crew.location', { code: 'CDN-B', location: 'Helpdesk' })).toMatchObject({ ok: false, code: 'forbidden' });
    expect(write('crew.location', { code: 'CDN-B', location: ' Helpdesk,  Level 2 ' }, { userId: CREW, requestId: 'r-llllllllllllllllllll' })).toMatchObject({
      ok: true,
      data: { code: 'CDN-B', location: 'Helpdesk, Level 2' },
    });
    expect(rowsOf('Copies').find((c) => c.code === 'CDN-B')).toMatchObject({ location: 'Helpdesk, Level 2' });
    expect(call('copy.get', { code: 'CDN-B' })).toMatchObject({ data: { location: 'Helpdesk, Level 2' } });
    const browse = call('browse', {}) as { ok: true; data: { games: { gameId: string; location: string }[] } };
    expect(browse.data.games.find((g) => g.gameId === 'CDN')).toMatchObject({ location: 'Helpdesk, Level 2' });
  });

  it('a Sheet without the location column still works, and the every-minute job adds it once', () => {
    const copies = world.book.getSheetByName('Copies')!;
    const at = (copies.values[0] as string[]).indexOf('location');
    copies.values = copies.values.map((r) => r.filter((_, i) => i !== at));
    expect(call('copy.get', { code: 'CDN-B' })).toMatchObject({ ok: true, data: { location: '' } });
    (app as unknown as { sendQueued(): number }).sendQueued();
    expect((copies.values[0] as string[]).filter((h) => h === 'location')).toHaveLength(1);
    expect(write('crew.location', { code: 'CDN-B', location: 'Café shelf' }, { userId: CREW, requestId: 'r-mmmmmmmmmmmmmmmmmmmm' })).toMatchObject({ ok: true });
    expect(call('copy.get', { code: 'CDN-B' })).toMatchObject({ data: { location: 'Café shelf' } });
  });

  it('crew tap places from a Settings row the job adds once; places typed on boxes join the list', () => {
    (app as unknown as { sendQueued(): number }).sendQueued();
    (app as unknown as { sendQueued(): number }).sendQueued();
    expect(rowsOf('Settings').filter((s) => s.key === 'locations')).toEqual([{ key: 'locations', value: 'Helpdesk Cupboard, Games Cart' }]);
    write('crew.location', { code: 'CDN-B', location: 'Music Room' }, { userId: CREW, requestId: 'r-nnnnnnnnnnnnnnnnnnnn' });
    const dash = call('crew.dashboard', {}, CREW) as { ok: true; data: { places: string[] } };
    expect(dash.data.places).toEqual(['Helpdesk Cupboard', 'Games Cart', 'Music Room']);
  });
});

describe('no borrowing limits', () => {
  it('the job turns the old limits off once; a number typed later is kept and works', () => {
    const settings = world.book.getSheetByName('Settings')!;
    settings.values.push(['max_games_per_borrow', '3']);
    const tick = () => (app as unknown as { sendQueued(): number }).sendQueued();
    tick();
    const value = (key: string) => rowsOf('Settings').filter((s) => s.key === key).map((s) => s.value);
    expect(value('max_games_per_borrow')).toEqual(['none']);
    expect(value('max_open_loans')).toEqual(['none']);
    const codes = rowsOf('Copies').filter((c) => c.status === 'Active' && !['TTR-A', 'JNS-A'].includes(String(c.code))).slice(0, 12).map((c) => String(c.code));
    expect(write('loan.borrowMany', { codes })).toMatchObject({ ok: true, data: { failed: [] } });
    expect(rowsOf('Loans').filter((l) => codes.includes(String(l.code)) && l.returned_at === '')).toHaveLength(12);

    const row = settings.values.find((r) => r[0] === 'max_games_per_borrow')!;
    row[1] = '2';
    world.cache!.clear();
    tick();
    expect(value('max_games_per_borrow')).toEqual(['2']);
    expect(call('session', {})).toMatchObject({ data: { maxGames: 2 } });
  });
});

describe('weighing before borrowing', () => {
  const OLD: Record<string, string[]> = { Copies: ['member_last_g'], Loans: ['member_before_g', 'before_by', 'member_after_g'] };
  const headers = (name: string) => world.book.getSheetByName(name)!.values[0] as string[];
  /** The live Sheet as it is before this change: none of the new columns, and helper columns after the app's own. */
  const oldSheet = () => {
    for (const [name, gone] of Object.entries(OLD)) {
      const sheet = world.book.getSheetByName(name)!;
      const drop = headers(name).map((h, i) => (gone.includes(h) ? i : -1));
      sheet.values = sheet.values.map((r) => r.filter((_, i) => !drop.includes(i)));
      sheet.values = sheet.values.map((r, i) => [...r, i === 0 ? '↳ game (auto)' : 'helper']);
    }
  };
  const tick = () => (app as unknown as { sendQueued(): number }).sendQueued();
  const crewWeights = () => Object.fromEntries(rowsOf('Copies').map((c) => [String(c.code), c.weight_g]));

  it('the every-minute job adds the blue columns once, right beside the crew weight, and changes no weight', () => {
    oldSheet();
    const before = crewWeights();
    const loans = rowsOf('Loans').map((l) => [l.loan_id, l.check_result, l.returned_at, l['↳ game (auto)']]);
    tick();
    tick();
    const c = headers('Copies');
    expect(c[c.indexOf('weight_g') + 1]).toBe('member_last_g');
    const l = headers('Loans');
    expect(l.slice(l.indexOf('check_result'), l.indexOf('check_result') + 5)).toEqual(['check_result', 'member_before_g', 'before_by', 'member_after_g', 'flagged_at']);
    for (const [name, added] of Object.entries(OLD)) for (const h of added) expect(headers(name).filter((x) => x === h)).toHaveLength(1);
    const after = crewWeights();
    for (const code of Object.keys(before)) expect(after[code]).toBe(before[code]);
    expect(rowsOf('Loans').slice(0, loans.length).map((x) => [x.loan_id, x.check_result, x.returned_at, x['↳ game (auto)']])).toEqual(loans);
    const copies = world.book.getSheetByName('Copies')!;
    const style = (h: string, key: string) => copies.styles.get(`1:${headers('Copies').indexOf(h) + 1}:${key}`);
    expect(style('member_last_g', 'bg')).toBe('#D6E6FF');
    expect(style('member_last_g', 'note')).toMatch(/^MEMBER WEIGHT/);
    expect(style('weight_g', 'note')).toMatch(/^CREW WEIGHT/);
    expect(JSON.stringify(copies.rules).match(/ABS/g)).toHaveLength(1);
    expect(rowsOf('Settings').filter((s) => ['borrow_weigh', 'tolerance_sheet_g'].includes(String(s.key)))).toEqual([{ key: 'borrow_weigh', value: 'on' }, { key: 'tolerance_sheet_g', value: '20' }]);
    expect(call('session', {})).toMatchObject({ data: { weighBorrow: true } });
  });

  it('the new app works on the old Sheet too, in the minute before the columns are added', () => {
    oldSheet();
    expect(write('loan.borrowMany', { codes: ['CDN-B'], weights: [{ code: 'CDN-B', typedG: 300 }] })).toMatchObject({ ok: true });
    expect(write('loan.return', { code: 'CDN-B', typedG: expectedOf('CDN-B'), photo: PHOTO }, { requestId: 'r-bbbbbbbbbbbbbbbbbbbb' })).toMatchObject({ ok: true, data: { verdict: 'ok' } });
    expect(rowsOf('Loans').every((l) => l['↳ game (auto)'] === 'helper' || l.code === 'CDN-B')).toBe(true);
  });

  it('three games in one go: a before weight each, written once, with the crew weights left alone', () => {
    oldSheet();
    tick();
    const before = crewWeights();
    const codes = ['CDN-B', 'SPL-A', 'AVL-B'];
    const g = codes.map((c) => expectedOf(c));
    const res = write('loan.borrowMany', { codes, weights: [{ code: 'CDN-B', typedG: g[0]! + 4 }, { code: 'SPL-A', typedG: g[1]! + 60 }, { code: 'AVL-B', skipped: true }] });
    expect(res).toMatchObject({ ok: true, data: { failed: [] } });
    const mine = codes.map((c) => rowsOf('Loans').find((l) => l.code === c && l.returned_at === '')!);
    expect(mine.map((l) => [l.member_before_g, l.before_by])).toEqual([[g[0]! + 4, 'member: typed'], [g[1]! + 60, 'member: typed'], ['', 'member: not weighed']]);
    expect(codes.map((c) => rowsOf('Copies').find((x) => x.code === c)!.member_last_g)).toEqual([g[0]! + 4, g[1]! + 60, '']);
    expect(crewWeights()).toEqual(before);
    // Crew see the one that was far off.
    const dash = call('crew.dashboard', {}, CREW) as { data: { out: { code: string; beforeOff: boolean }[] } };
    expect(dash.data.out.filter((l) => l.beforeOff).map((l) => l.code)).toEqual(['SPL-A']);

    // Back the same: fine by itself for a small difference, a crew check when far from the crew weight.
    expect(write('loan.return', { code: 'CDN-B', typedG: g[0]! + 5, photo: PHOTO }, { requestId: 'r-bbbbbbbbbbbbbbbbbbbb' })).toMatchObject({ data: { verdict: 'ok' } });
    expect(write('loan.return', { code: 'SPL-A', typedG: g[1]! + 60, photo: PHOTO }, { requestId: 'r-cccccccccccccccccccc' })).toMatchObject({ data: { verdict: 'crew' } });
    const loan = rowsOf('Loans').find((l) => l.code === 'SPL-A' && l.check_result === 'crew')!;
    expect(loan).toMatchObject({ member_before_g: g[1]! + 60, member_after_g: g[1]! + 60 });
    expect(crewWeights()).toEqual(before);

    // Crew counted every piece and keep the new weight: only that box changes, with the old one on record.
    expect(write('crew.resolve', { loanId: loan.loan_id, outcome: 'ok', newWeight: true }, { userId: CREW, requestId: 'r-dddddddddddddddddddd' })).toMatchObject({ ok: true });
    expect(crewWeights()).toEqual({ ...before, 'SPL-A': g[1]! + 60 });
    expect(rowsOf('StatusEvents').at(-1)).toMatchObject({ code: 'SPL-A', reason: `Crew weight ${g[1]} g → ${g[1]! + 60} g (return check)`, by: String(CREW) });
  });

  it('with the connected scale: weigh, borrow, and nothing that comes back holds the weight', () => {
    tick();
    world.props.SCALE_KEY = 's'.repeat(40);
    const grams = expectedOf('CDN-B') + 1.5;
    post({ action: 'scale.report', key: 's'.repeat(40), scaleId: 'hogc-scale', state: 'placed', grams, placement: 'p-1', heartbeat: false });
    const weigh = call('loan.weighBefore', { code: 'CDN-B' });
    expect(weigh).toEqual({ ok: true, data: { weighId: 'B-aaaaaaaaaaaaaaaaaaaa', scale: 'ok', check: 'ok' } });
    const res = write('loan.borrowMany', { codes: ['CDN-B'], weights: [{ code: 'CDN-B', weighId: 'B-aaaaaaaaaaaaaaaaaaaa' }] });
    expect(res).toMatchObject({ ok: true });
    expect(JSON.stringify([weigh, res])).not.toContain(String(Math.floor(grams)));
    expect(rowsOf('Loans').at(-1)).toMatchObject({ member_before_g: grams, before_by: 'member: scale' });
  });

  it('weighing does not make the borrow slower: no extra reads of the Sheet, and the cached Copies stay', () => {
    tick();
    call('browse', {});
    const reads = (fn: () => void) => {
      const from = world_calls.reads;
      fn();
      return world_calls.reads - from;
    };
    const ver = () => world.cache!.get('ver:Copies');
    write('loan.borrowMany', { codes: ['CDN-B'] }, { requestId: 'r-cccccccccccccccccccc' }); // fills the caches
    const plain = reads(() => write('loan.borrowMany', { codes: ['AVL-B'] }));
    const was = ver();
    const withWeight = reads(() => write('loan.borrowMany', { codes: ['SPL-A'], weights: [{ code: 'SPL-A', typedG: 500 }] }, { requestId: 'r-dddddddddddddddddddd' }));
    expect(withWeight).toBe(plain);
    expect(rowsOf('Copies').find((c) => c.code === 'SPL-A')!.member_last_g).toBe(500);
    expect(ver()).toBe(was);
  });

  it('tidySheet keeps the blue headings and the highlight', () => {
    oldSheet();
    tick();
    (app as unknown as { tidySheet(): string }).tidySheet();
    const copies = world.book.getSheetByName('Copies')!;
    expect(copies.styles.get(`1:${headers('Copies').indexOf('member_last_g') + 1}:bg`)).toBe('#D6E6FF');
    expect(JSON.stringify(copies.rules).match(/ABS/g)).toHaveLength(1);
  });
});

describe('authorize (run once from the editor)', () => {
  it('asks for every permission first, and says if Telegram can be reached', () => {
    const world = makeWorld();
    const app = load(world) as App & { authorize(): string; UrlFetchApp: { fetchAll: () => never } };
    const health = () => JSON.parse(app.doGet({ parameter: { telegram: '1' } }).getContent()) as unknown;
    expect(app.authorize()).toContain('Telegram: connected.');
    expect(world.logs[0]).toBe('requireAllScopes FULL');
    expect(health()).toEqual({ ok: true, service: 'hogc-board-games', telegram: 'connected' });
    world.telegram!.reply = () => ({ code: 401, text: '{"ok":false}' });
    expect(health()).toMatchObject({ telegram: 'wrong token' });
    app.UrlFetchApp.fetchAll = () => {
      throw new Error('You do not have permission to call UrlFetchApp.fetchAll. Required permissions: https://www.googleapis.com/auth/script.external_request');
    };
    expect(health()).toMatchObject({ telegram: 'no permission' });
    app.UrlFetchApp.fetchAll = () => {
      throw new Error(`Address unavailable: https://api.telegram.org/bot${TEST_BOT_TOKEN}/getMe`);
    };
    expect(health()).toEqual({ ok: true, service: 'hogc-board-games', telegram: 'no answer' });
    expect(world.logs.join('\n')).not.toContain(TEST_BOT_TOKEN);
  });

  it('is a top-level function that checks the Sheet and creates the photo folder', () => {
    expect(code).toMatch(/^function authorize\(e\) \{ return __app\.authorize\(e\); \}$/m);
    const msg = (app as unknown as { authorize(): string }).authorize();
    expect(msg).toBe(
      'OK: Sheet readable (2 settings), photo folder folder-1, jobs: sendQueued every minute, remindDueTonight 22:00, remindOverdue 9:00, dailyHousekeeping 3:00, Telegram: connected.',
    );
    expect(world.triggers).toEqual([
      { handler: 'sendQueued', every: '1m' },
      { handler: 'remindDueTonight', every: '1d@22 Asia/Singapore' },
      { handler: 'remindOverdue', every: '1d@9 Asia/Singapore' },
      { handler: 'dailyHousekeeping', every: '1d@3 Asia/Singapore' },
    ]);
    (app as unknown as { authorize(): string }).authorize();
    expect(world.triggers).toHaveLength(4);
    expect(world.props.DRIVE_FOLDER_ID).toBe('folder-1');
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
    write('loan.borrow', { code: 'CDN-B' });
    write('loan.return', { code: 'JNS-A', typedG: 5, photo: PHOTO }, { requestId: 'r-hhhhhhhhhhhhhhhhhhhh' });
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
