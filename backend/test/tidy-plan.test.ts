import { describe, expect, it } from 'vitest';
import { TABS, type TabName } from '../../shared/rows.ts';
import { CLEAN, STYLE, columnLetter, helpersFor, highlightsFor } from '../src/tidy-plan.ts';

const headers = Object.fromEntries(Object.entries(TABS).map(([k, v]) => [k, [...v]])) as Record<TabName, string[]>;

describe('tidy plan', () => {
  it('column letters', () => {
    expect([1, 2, 26, 27, 52, 53].map(columnLetter)).toEqual(['A', 'B', 'Z', 'AA', 'AZ', 'BA']);
  });

  it('every contract column has a note or is hidden, and hidden/list/checkbox columns exist', () => {
    for (const [tab, style] of Object.entries(STYLE) as [TabName, (typeof STYLE)[TabName]][]) {
      const known = new Set(headers[tab]);
      for (const h of [...style.hidden, ...Object.keys(style.lists ?? {}), ...(style.checkboxes ?? []), ...Object.keys(style.notes)]) {
        expect(known.has(h), `${tab}.${h}`).toBe(true);
      }
    }
  });

  it('helper formulas look up by header position and leave blank rows blank', () => {
    const [game, borrower] = helpersFor('Loans', headers);
    expect(game!.header).toBe('↳ game (auto)');
    expect(game!.formula).toMatch(/^=\{"↳ game \(auto\)"; ARRAYFORMULA\(IF\(B2:B="", "", /);
    expect(game!.formula).toContain('Copies!A2:A');
    expect(borrower!.formula).toContain('Members!A2:A, Members!B2:B');
    expect(helpersFor('Settings', headers)).toEqual([]);
  });

  it('highlights: overdue, due today and crew checks on Loans', () => {
    expect(highlightsFor('Loans', headers).map((h) => h.background)).toEqual(['#FDE3DF', '#FFF4D2', '#FDE8D6']);
    expect(highlightsFor('Loans', headers)[0]!.formula).toBe('=AND($B2<>"", $F2="", $E2<TEXT(NOW(), "yyyy-mm-dd"))');
  });

  it('clean-up rules', () => {
    expect(CLEAN.Copies!.code!(' cdn-b ')).toBe('CDN-B');
    expect(CLEAN.Copies!.status!('missing')).toBe('Missing');
    expect(CLEAN.Copies!.status!('')).toBe('Active');
    expect(CLEAN.Copies!.shelf!('')).toBe('?');
    expect(CLEAN.Crew!.role!(' IC ')).toBe('ic');
    expect(CLEAN.Crew!.active!('yes')).toBe(true);
    expect(CLEAN.Games!.title!('  Ticket  to Ride ')).toBe('Ticket to Ride');
    expect(CLEAN.Members!.cg!(' be  5')).toBe('BE 5');
    expect(CLEAN.Games!.hook_ok!(42)).toBe(42);
  });
});
