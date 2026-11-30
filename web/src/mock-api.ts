// DEV ONLY (?mock=1 on localhost; never part of the production build).
// An in-memory API built from data/games.csv + the weights file (private/weights.csv if present, else the fake
// data/weights.sample.csv; tests always use the sample). It runs the same shared/actions.ts dispatcher as the
// Apps Script backend, so it answers exactly like the real thing, minus the initData hash check.
import gamesCsv from '../../data/games.csv?raw';
import { csv as weightsCsv } from 'virtual:hogc-weights';
import { dispatch } from '../../shared/actions.ts';
import { buildCatalogue } from '../../shared/catalogue.ts';
import { unsafeUser } from '../../shared/initdata.ts';
import type { LoanRow, MemberRow } from '../../shared/rows.ts';
import { sgtIso } from '../../shared/time.ts';
import { memoryDb, type Tables } from '../../shared/views.ts';
import type { Transport } from './api.ts';
import { MOCK_USER } from './tg-mock.ts';

export interface MockApiOptions {
  /** Milliseconds before each reply (try 4000 to see "Still loading…"). */
  delayMs?: number;
  /** Put the mock user in the Crew tab. */
  asCrew?: boolean;
  /** The mock user has no Members row yet (first-time welcome). */
  asNew?: boolean;
  /** Someone else borrows this copy just before the mock user's Borrow lands (shows "Just taken"). */
  raceCode?: string;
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
  return {
    games,
    copies,
    members: [...(opts.asNew ? [] : [member(String(MOCK_USER.id), MOCK_USER.first_name)]), member('200000002', 'Jun Hao')],
    loans: [loan('L-MOCK-1', 'TTR-A', '200000002'), ...(opts.asNew ? [] : [loan('L-MOCK-2', 'AVL-B', String(MOCK_USER.id))])],
    crew: opts.asCrew ? [{ tg_id: String(MOCK_USER.id), name: MOCK_USER.first_name, role: 'crew', active: true }] : [],
    settings: [
      { key: 'schema_version', value: '1' },
      { key: 'consent_version', value: '1' },
      { key: 'tolerance_default_g', value: '10' },
    ],
    attempts: [],
  };
}

export function createMockTransport(opts: MockApiOptions = {}): Transport {
  const tables = mockTables(opts);
  const db = memoryDb(tables);
  let raced = false;
  return async (body) => {
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    const req = JSON.parse(body) as { action?: string; payload?: { code?: string } };
    if (opts.raceCode && !raced && req.action === 'loan.borrow' && req.payload?.code?.toUpperCase() === opts.raceCode.toUpperCase()) {
      raced = true;
      const at = sgtIso();
      tables.loans.push({
        loan_id: 'L-MOCK-RACE', code: opts.raceCode.toUpperCase(), tg_id: '200000002', borrowed_at: at, due_on: at.slice(0, 10),
        returned_at: '', returned_by: '', check_result: '', flagged_at: '', resolved_by: '', resolved_at: '', by_crew: false, request_id: '',
      });
    }
    const res = dispatch(req, {
      db,
      authenticate: (initData) => (typeof initData === 'string' ? unsafeUser(initData) : null),
    });
    return JSON.parse(JSON.stringify(res)) as unknown;
  };
}
