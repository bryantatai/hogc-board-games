// What "tidy the Sheet" does, as data (tested without Apps Script): header notes, colours, drop-downs, tick boxes,
// hidden technical columns, read-only helper columns (game title, borrower name) and highlight rules. The executor
// in tidy.ts applies it. Helper columns sit after the contract columns; the app never writes them.
import { DEFAULT_SHEET_TOLERANCE_G } from '../../shared/before.ts';
import { TABS, type TabName } from '../../shared/rows.ts';

export const TIDY_VERSION = '4';

export interface TabStyle {
  color: string;
  /** One line per column, shown as a note on the header cell. */
  notes: Record<string, string>;
  hidden: string[];
  lists?: Record<string, string[]>;
  checkboxes?: string[];
  /** Columns with a member's weighing: a blue heading, so nobody takes them for the crew weight. */
  memberColumns?: string[];
}

export const HEADER_BG = '#FFF4D2';
export const MEMBER_BG = '#D6E6FF';
export const headerColour = (tab: TabName, header: string) => (STYLE[tab].memberColumns?.includes(header) ? MEMBER_BG : HEADER_BG);

export const GUIDE_TAB = 'Guide';

export const STYLE: Record<TabName, TabStyle> = {
  Games: {
    color: '#FFC72C',
    notes: {
      game_id: 'Short code (3 letters) used in sticker codes. Never change once stickers are printed.',
      title: 'Name shown in the app.',
      players: 'e.g. 2-8 or 3+',
      minutes: 'e.g. 15 or 15-30',
      mood: 'fast · party · brainy · liars · talk · mystery',
      pitch: 'One-line hook shown on Featured and the game page.',
      loans_rank: '1 = most borrowed (Featured and "Popular first" use this).',
      hook_url: 'YouTube trailer ("See it in action"). Shows only when hook_ok is ticked.',
      hook_ok: 'Tick after a crew member watched the hook video and it is OK.',
      howto_url: 'YouTube how-to ("How to play"). Shows only when howto_ok is ticked.',
      howto_ok: 'Tick after a crew member watched the how-to video and it is OK.',
      box_photo_file_id: 'Drive file id of a crew photo of the box (shown instead of the publisher cover).',
      active: 'Untick to hide the whole game from members.',
    },
    hidden: [],
    checkboxes: ['hook_ok', 'howto_ok', 'active'],
  },
  Copies: {
    color: '#F26B1D',
    notes: {
      code: 'Sticker code (game_id-letter). Printed on the QR sticker; never change.',
      game_id: 'Which game (Games tab).',
      shelf: 'Where it lives, e.g. B3. Members see it on "Where is it".',
      weight_g: 'CREW WEIGHT (official), in grams. Only crew change it. Never shown to members.',
      member_last_g: 'MEMBER WEIGHT: the latest one, from a borrow or a return. The app fills this in: do not edit. Orange = far from the crew weight.',
      tolerance_g: 'Allowed difference in grams. Blank = Settings tolerance_default_g.',
      status: 'Active (borrowable) · Inactive (hidden) · Missing. Change it in the app to keep a history.',
      status_reason: 'Why the status was set.',
      updated_at: 'Last change (Singapore time).',
      location: 'Where the box is kept, e.g. Games Cart. Members see it instead of the word "Shelf". Pick places in Settings "locations". Blank = not set.',
    },
    hidden: [],
    memberColumns: ['member_last_g'],
    lists: { status: ['Active', 'Inactive', 'Missing'] },
  },
  Members: {
    color: '#3D7DD8',
    notes: {
      tg_id: 'Telegram user id ("x-…" = lent by crew to someone without Telegram).',
      first_name: 'From Telegram (or typed by crew).',
      cg: 'Connect Group, typed once.',
      consent_at: 'When they ticked "I agree to the rules".',
      write_access: 'allowed = the bot may message them · denied · unknown · none (no Telegram).',
      created_at: 'First borrow.',
    },
    hidden: ['username', 'consent_version'],
    lists: { write_access: ['allowed', 'denied', 'unknown', 'none'] },
  },
  Loans: {
    color: '#1F8A4C',
    notes: {
      loan_id: 'Unique id of this loan.',
      code: 'Which copy (sticker code).',
      tg_id: 'Who borrowed it (Members tab).',
      borrowed_at: 'Singapore time.',
      due_on: 'Back by the end of this day.',
      returned_at: 'Blank = still out. Type a time here only if the app cannot be used.',
      returned_by: 'Who returned it (can be someone else).',
      check_result: 'ok · crew (weight looked off; crew must check) · missing (pieces missing).',
      member_before_g: 'MEMBER WEIGHT before borrowing, in grams. The app fills this in: do not edit.',
      before_by: 'Who weighed it before borrowing (member, or crew who lent it) and how: scale · typed · not weighed.',
      member_after_g: 'MEMBER WEIGHT when returned, in grams (returned_by shows who). The app fills this in: do not edit.',
      flagged_at: 'When the weight looked off twice.',
      resolved_by: 'Crew member who checked a flagged return.',
      resolved_at: 'When it was checked.',
      by_crew: 'Lent by crew to someone without Telegram.',
    },
    hidden: ['request_id'],
    memberColumns: ['member_before_g', 'before_by', 'member_after_g'],
    checkboxes: ['by_crew'],
  },
  ReturnAttempts: {
    color: '#7A5AF0',
    notes: {
      loan_id: 'Which loan (Loans tab).',
      attempt: '1st or 2nd try.',
      typed_g: 'Grams the member typed from the scale. Blank = scale was off, or crew returned it without weighing.',
      weighed_by: 'typed · scale:… · scale-off:… · crew (returned without weighing)',
      photo_file_id: 'The scale photo in Drive ("deleted" after 30 days).',
      verdict: 'ok · retry · crew',
    },
    hidden: ['attempt_id', 'request_id'],
  },
  StatusEvents: {
    color: '#5c5c58',
    notes: { code: 'Which copy.', from: 'Status before.', to: 'Status after.', reason: 'Why.', by: 'Crew Telegram id.' },
    hidden: [],
  },
  Reminders: {
    color: '#5c5c58',
    notes: {
      kind: 'borrowed · due_tonight · overdue · returned · returned_for_you · crew_checking · crew_ok · crew_missing',
      result: 'queued (sends within a minute) · sent · skipped: why · error: why',
    },
    hidden: [],
  },
  Crew: {
    color: '#E2412E',
    notes: {
      tg_id: 'Their Telegram id. "invite-…" = an invite link not used yet (Crew dashboard → Settings).',
      name: 'Name, for your own reference.',
      role: 'crew · ic (ic can also edit this tab and settings)',
      active: 'Untick to remove crew access.',
    },
    hidden: [],
    lists: { role: ['crew', 'ic'] },
    checkboxes: ['active'],
  },
  Settings: {
    color: '#111111',
    notes: {
      key: 'Setting name (do not rename). featured = crew picks for Featured (game ids, e.g. CDN, TTB) · max_loan_days = how far ahead people may pick a return day · max_games_per_borrow = games per borrow (a number, or none for no limit) · max_open_loans = games one member may have out at once (a number, or none for no limit; crew not limited) · borrow_weigh = weigh before borrowing: on (everyone), crew (crew only) or off · tolerance_sheet_g = how far a member weight may be from the crew weight before crew are told · locations = places crew tap for where a box is kept, comma-separated (e.g. Helpdesk Cupboard, Games Cart).',
      value: 'Its value.',
    },
    hidden: [],
  },
  Health: {
    color: '#5c5c58',
    notes: { date: 'One row per day (written at 03:00).', errors: 'Bot messages that failed that day.' },
    hidden: [],
  },
  Moments: {
    color: '#F9A8D4',
    notes: {
      caption: 'Written by the member.',
      status: 'pending (waiting for crew) · approved (shown) · hidden',
      photo_file_id: 'The photo in Drive.',
    },
    hidden: ['request_id', 'photo_file_id'],
    lists: { status: ['pending', 'approved', 'hidden'] },
  },
};

/** "A", "B", … "AA" for a 1-based column. */
export function columnLetter(n: number): string {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

export interface Helper {
  header: string;
  /** Formula for the header cell: a literal header plus an ARRAYFORMULA that fills the column. */
  formula: string;
}

type Headers = Record<TabName, string[]>;

const col = (headers: Headers, tab: TabName, name: string) => headers[tab].indexOf(name) + 1;

/** "Game" next to codes, "Borrower" next to Telegram ids: read-only formulas for people reading the Sheet. */
export function helpersFor(tab: TabName, headers: Headers): Helper[] {
  const L = (t: TabName, name: string) => columnLetter(col(headers, t, name));
  const lookup = (key: string, fromTab: TabName, fromKey: string, fromValue: string) =>
    `IFERROR(XLOOKUP(${key}, ${fromTab}!${L(fromTab, fromKey)}2:${L(fromTab, fromKey)}, ${fromTab}!${L(fromTab, fromValue)}2:${L(fromTab, fromValue)}), "")`;
  const arr = (header: string, keyCol: string, expr: string) => ({
    header,
    formula: `={"${header}"; ARRAYFORMULA(IF(${keyCol}2:${keyCol}="", "", ${expr}))}`,
  });
  switch (tab) {
    case 'Copies': {
      const g = L('Copies', 'game_id');
      return [arr('↳ game (auto)', g, lookup(`${g}2:${g}`, 'Games', 'game_id', 'title'))];
    }
    case 'Loans': {
      const c = L('Loans', 'code');
      const t = L('Loans', 'tg_id');
      const gameOfCode = lookup(lookup(`${c}2:${c}`, 'Copies', 'code', 'game_id'), 'Games', 'game_id', 'title');
      return [
        arr('↳ game (auto)', c, gameOfCode),
        arr('↳ borrower (auto)', t, lookup(`${t}2:${t}&""`, 'Members', 'tg_id', 'first_name')),
        arr('↳ CG (auto)', t, lookup(`${t}2:${t}&""`, 'Members', 'tg_id', 'cg')),
      ];
    }
    case 'Moments': {
      const g = L('Moments', 'game_id');
      const t = L('Moments', 'tg_id');
      return [
        arr('↳ game (auto)', g, lookup(`${g}2:${g}`, 'Games', 'game_id', 'title')),
        arr('↳ by (auto)', t, lookup(`${t}2:${t}&""`, 'Members', 'tg_id', 'first_name')),
      ];
    }
    default:
      return [];
  }
}

/** Copies: the member weight is far from the crew weight (the same 20 g the app starts with). Colours that cell only. */
export function memberFar(headers: Pick<Headers, 'Copies'>) {
  const [w, m] = ['weight_g', 'member_last_g'].map((h) => `$${columnLetter(headers.Copies.indexOf(h) + 1)}2`);
  return { formula: `=AND(${w}<>"", ${m}<>"", ABS(${m}-${w})>${DEFAULT_SHEET_TOLERANCE_G})`, background: '#FDE8D6', column: 'member_last_g' };
}

/** Highlight rules (custom formulas on whole data rows): overdue, due today, crew check, Missing / Inactive. */
export function highlightsFor(tab: TabName, headers: Headers): { formula: string; background: string; column?: string }[] {
  const $ = (name: string) => `$${columnLetter(col(headers, tab, name))}2`;
  if (tab === 'Loans') {
    const today = 'TEXT(NOW(), "yyyy-mm-dd")';
    return [
      { formula: `=AND(${$('code')}<>"", ${$('returned_at')}="", ${$('due_on')}<${today})`, background: '#FDE3DF' },
      { formula: `=AND(${$('code')}<>"", ${$('returned_at')}="", ${$('due_on')}=${today})`, background: '#FFF4D2' },
      { formula: `=AND(${$('check_result')}="crew", ${$('resolved_at')}="")`, background: '#FDE8D6' },
    ];
  }
  if (tab === 'Copies') {
    return [
      { formula: `=${$('status')}="Missing"`, background: '#FDE3DF' },
      { formula: `=${$('status')}="Inactive"`, background: '#EBEBE7' },
      ...(headers.Copies.includes('member_last_g') ? [memberFar(headers)] : []),
    ];
  }
  if (tab === 'Moments') return [{ formula: `=${$('status')}="pending"`, background: '#FFF4D2' }];
  return [];
}

/** Data clean-up: one function per column that returns the tidy value (or the same value). */
export const CLEAN: Partial<Record<TabName, Record<string, (v: unknown) => unknown>>> = (() => {
  const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v);
  const upper = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, '').toUpperCase() : v);
  const lower = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : v);
  const status = (v: unknown) => {
    const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
    return s === 'inactive' ? 'Inactive' : s === 'missing' ? 'Missing' : s === '' || s === 'active' ? 'Active' : v;
  };
  const bool = (blank: boolean) => (v: unknown) => {
    if (typeof v === 'boolean') return v;
    const s = String(v ?? '').trim().toLowerCase();
    if (s === '') return blank;
    if (['true', 'yes', 'y', '1', '✓', 'ok'].includes(s)) return true;
    if (['false', 'no', 'n', '0'].includes(s)) return false;
    return v;
  };
  return {
    Games: { game_id: upper, title: text, pitch: text, mood: lower, hook_ok: bool(false), howto_ok: bool(false), active: bool(true) },
    Copies: { code: upper, game_id: upper, shelf: (v) => (v === '' ? '?' : upper(v)), status, status_reason: text, location: text },
    Members: { first_name: text, cg: (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().toUpperCase() : v) },
    Loans: { code: upper, by_crew: bool(false) },
    Crew: { name: text, role: lower, active: bool(true) },
    Settings: { key: text },
  };
})();

export const CONTRACT = TABS;
