// DEV ONLY (?mock=1 on localhost; never part of the production build).
// An in-memory API built from data/games.csv + the weights file (private/weights.csv if present, else the fake
// data/weights.sample.csv; tests always use the sample). It runs the same shared/actions.ts dispatcher as the
// Apps Script backend, so it answers exactly like the real thing, minus the initData hash check.
import gamesCsv from '../../data/games.csv?raw';
import { csv as weightsCsv } from 'virtual:hogc-weights';
import { dispatch } from '../../shared/actions.ts';
import { buildCatalogue } from '../../shared/catalogue.ts';
import { unsafeUser } from '../../shared/initdata.ts';
import type { AttemptRow, LoanRow, MemberRow } from '../../shared/rows.ts';
import { sgtIso } from '../../shared/time.ts';
import { memoryDb, type Tables } from '../../shared/views.ts';
import { memoryScaleStore } from '../../shared/scale.ts';
import type { Transport } from './api.ts';
import { MOCK_USER } from './tg-mock.ts';

/** An invite that works in demo mode: #tgWebAppStartParam=j_zik0zj-aaaaaaaaaaaaaaaaaaaa (ends in 2038). */
const MOCK_INVITE = 'invite-zik0zj-aaaaaaaaaaaaaaaaaaaa';

export interface MockApiOptions {
  /** Milliseconds before each reply (try 4000 to see "Still loading…"). */
  delayMs?: number;
  /** Put the mock user in the Crew tab. */
  asCrew?: boolean;
  /** …as a Helpdesk IC (with asCrew): sees Settings, with one more crew member and an open invite. */
  asIc?: boolean;
  /** The mock user has no Members row yet (first-time welcome). */
  asNew?: boolean;
  /** Someone else borrows this copy just before the mock user's Borrow lands (shows "Just taken"). */
  raceCode?: string;
  /**
   * Returns use the connected scale (&scale=…): "on" the box weighs what it should, "heavy" 20 g too much,
   * "far" 40 g too much, "stuck" the last box is never taken off, "empty" nothing on the plate, "off" the scale isn't
   * reporting.
   */
  scale?: 'on' | 'heavy' | 'far' | 'stuck' | 'empty' | 'off';
  /** Games are weighed before borrowing (&weigh=1). */
  weighBorrow?: boolean;
}

/** Sample data on top of the catalogue: Ticket to Ride (TTR-A) is out with "Jun Hao" (J.H.); Avalon (AVL-B) is out
 * with the mock user, so its sticker opens Return. */
export function mockTables(opts: MockApiOptions = {}): Tables {
  const now = sgtIso();
  const { games, copies } = buildCatalogue(gamesCsv, weightsCsv, now);
  const member = (tg_id: string, first_name: string): MemberRow => ({
    tg_id, first_name, username: '', cg: 'BE5', consent_version: '1', consent_at: now, write_access: 'allowed', created_at: now,
  });
  const loan = (loan_id: string, code: string, tg_id: string): LoanRow => ({
    loan_id, code, tg_id, borrowed_at: now, due_on: now.slice(0, 10), returned_at: '',
    returned_by: '', check_result: '', flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '',
  });
  // Crew mode gets a busier library: an overdue loan and a return waiting for a crew check.
  const crewExtras = (): { loans: LoanRow[]; attempts: AttemptRow[] } => {
    if (!opts.asCrew) return { loans: [], attempts: [] };
    const daysAgo = (n: number) => sgtIso(new Date(Date.now() - n * 86_400_000));
    return {
      loans: [
        { ...loan('L-MOCK-3', 'RMK-A', '200000003'), borrowed_at: daysAgo(2), due_on: daysAgo(2).slice(0, 10) },
        {
          ...loan('L-MOCK-4', 'SPL-A', '200000002'), borrowed_at: daysAgo(1), due_on: daysAgo(1).slice(0, 10),
          returned_at: now, returned_by: '200000002', check_result: 'crew', flagged_at: now,
        },
        { ...loan('L-MOCK-5', 'CDN-B', '200000003'), borrowed_at: daysAgo(3), due_on: daysAgo(3).slice(0, 10), returned_at: daysAgo(3), check_result: 'ok' },
      ],
      attempts: [1, 2].map((n) => ({
        attempt_id: `A-MOCK-${n}`, loan_id: 'L-MOCK-4', attempt: n, typed_g: 900 + n, photo_file_id: `mock-photo-${n}`, verdict: n === 1 ? 'retry' : 'crew',
        at: now, request_id: '', weighed_by: 'typed',
      })),
    };
  };
  // Older loans, so the borrowing history has a few pages.
  const past = (): LoanRow[] =>
    !opts.asCrew
      ? []
      : Array.from({ length: 45 }, (_, i) => {
          const at = sgtIso(new Date(Date.now() - (i + 5) * 86_400_000));
          const who = ['200000002', '200000003'][i % 2]!;
          return { ...loan(`L-PAST-${String(i).padStart(2, '0')}`, ['CDN-B', 'SPL-A', 'JNS-A'][i % 3]!, who), borrowed_at: at, due_on: at.slice(0, 10), returned_at: at, returned_by: who, check_result: 'ok' };
        });
  const extras = crewExtras();

  // Crew approved Avalon's and Codenames' videos; in crew mode one Splendor copy is Missing.
  for (const g of games) if (['AVL', 'CDN', 'UNF'].includes(g.game_id)) Object.assign(g, { hook_ok: true, howto_ok: true });
  if (opts.asCrew) for (const c of copies) if (c.code === 'SPL-B') Object.assign(c, { status: 'Missing', status_reason: "Can't find it" });

  return {
    games,
    copies,
    members: [
      ...(opts.asNew ? [] : [member(String(MOCK_USER.id), MOCK_USER.first_name)]),
      member('200000002', 'Jun Hao'),
      ...(opts.asCrew ? [{ ...member('200000003', 'Wei Ling'), cg: 'YA 12' }] : []),
    ],
    loans: [loan('L-MOCK-1', 'TTR-A', '200000002'), ...(opts.asNew ? [] : [loan('L-MOCK-2', 'AVL-B', String(MOCK_USER.id))]), ...extras.loans, ...past()],
    crew: opts.asCrew
      ? [
          { tg_id: String(MOCK_USER.id), name: MOCK_USER.first_name, role: opts.asIc ? 'ic' : 'crew', active: true },
          ...(opts.asIc ? [{ tg_id: '200000004', name: 'Grace', role: 'crew', active: true }] : []),
        ]
      : [{ tg_id: MOCK_INVITE, name: 'Jia Hui', role: 'crew', active: true }],
    settings: [
      { key: 'schema_version', value: '1' },
      { key: 'consent_version', value: '1' },
      { key: 'tolerance_default_g', value: '10' },
      ...(opts.scale ? [{ key: 'scale_returns', value: 'on' }] : []),
      ...(opts.weighBorrow ? [{ key: 'borrow_weigh', value: 'on' }] : []),
    ],
    attempts: extras.attempts,
    moments: [
      { moment_id: 'M-1', game_id: 'CDN', code: 'CDN-B', tg_id: '200000002', caption: 'Having fun with Codenames!', photo_file_id: 'mock-m1', status: 'approved', at: now, reviewed_by: '', reviewed_at: '', request_id: '' },
      ...(opts.asCrew
        ? [{ moment_id: 'M-2', game_id: 'TTR', code: 'TTR-A', tg_id: '200000002', caption: 'Chaos with the trains', photo_file_id: 'mock-m2', status: 'pending', at: now, reviewed_by: '', reviewed_at: '', request_id: '' }]
        : []),
    ],
  };
}

export function createMockTransport(opts: MockApiOptions = {}): Transport {
  const tables = mockTables(opts);
  // Crew "View photos" gets a drawn box-on-a-scale picture instead of a real Drive photo.
  const db = { ...memoryDb(tables), readPhoto: drawnScalePhoto };
  let raced = false;
  const scale = memoryScaleStore();
  let changed = 1;
  const changes = { stamp: () => String(changed), bump: () => void changed++ };
  let placement = 0;
  return async (body) => {
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    const req = JSON.parse(body) as { action?: string; payload?: { code?: string; codes?: string[] } };
    const asked = [req.payload?.code, ...(req.payload?.codes ?? [])].filter(Boolean).map((c) => c!.toUpperCase());
    // The pretend scale: on Weigh now, the box is on the plate (or not, or the scale is off).
    if ((req.action === 'loan.weigh' || req.action === 'loan.weighBefore') && opts.scale && opts.scale !== 'off') {
      const expected = tables.copies.find((c) => c.code === asked[0])?.weight_g ?? 1;
      const now = scale.now();
      scale.putState(
        opts.scale === 'empty'
          ? { scaleId: 'mock', state: 'empty', grams: 0, placement: '', seenAt: now, placedAt: 0 }
          : { scaleId: 'mock', state: 'placed', grams: expected + (opts.scale === 'heavy' ? 20 : opts.scale === 'far' ? 40 : 0.4), placement: `m-${opts.scale === 'stuck' ? 0 : ++placement}`, seenAt: now, placedAt: now },
      );
    }
    // The pretend scale checks in whenever crew look at it, and does a zero two seconds after crew ask.
    if (opts.scale && opts.scale !== 'off' && req.action?.startsWith('crew.')) {
      const now = scale.now();
      const s = scale.state();
      scale.putState(s ? { ...s, seenAt: now } : { scaleId: 'mock', state: 'empty', grams: 0, placement: '', seenAt: now, placedAt: 0 });
      const cmd = scale.command();
      if (cmd && cmd.doneAt === null && now - cmd.at >= 2000) scale.putCommand({ ...cmd, doneAt: now });
    }
    if (opts.raceCode && !raced && (req.action === 'loan.borrow' || req.action === 'loan.borrowMany') && asked.includes(opts.raceCode.toUpperCase())) {
      raced = true;
      const at = sgtIso();
      tables.loans.push({
        loan_id: 'L-MOCK-RACE', code: opts.raceCode.toUpperCase(), tg_id: '200000002', borrowed_at: at, due_on: at.slice(0, 10),
        returned_at: '', returned_by: '', check_result: '', flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '',
      });
    }
    const res = dispatch(req, {
      db,
      scale,
      changes,
      // Wei Ling has no Telegram username.
      usernameOf: (id) => (id === '200000003' ? '' : 'junhao_test'),
      authenticate: (initData) => (typeof initData === 'string' ? unsafeUser(initData) : null),
    });
    return JSON.parse(JSON.stringify(res)) as unknown;
  };
}

/** A small JPEG of a red box on a scale with a display, drawn on a canvas (dev mock only). */
function drawnScalePhoto(): string {
  const c = document.createElement('canvas');
  c.width = 300;
  c.height = 400;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d9d4c7';
  g.fillRect(0, 0, 300, 400);
  g.fillStyle = '#c0392b';
  g.fillRect(70, 60, 160, 170);
  g.fillStyle = '#fff';
  g.fillRect(40, 240, 220, 110);
  g.fillStyle = '#1d2420';
  g.fillRect(80, 265, 140, 55);
  g.fillStyle = '#7CFC9A';
  g.font = 'bold 34px monospace';
  g.fillText('901', 115, 305);
  return c.toDataURL('image/jpeg', 0.8).split(',')[1]!;
}
