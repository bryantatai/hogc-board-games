// src/domain/crew-lists.ts · the crew lists from one fresh CrewData read (T-06). Pure.
// US-CRW-02 (Out now), US-CRW-03 (Tonight, closing date = SG date of now − 6 h, DEV-G2-03), US-CRW-04 (Needs check,
// reason from the copy's latest counted Returns row, T-02), US-CRW-05 (Overdue, grouped by person, BR-07),
// US-CRW-06 AC6 (the WhatsApp message), US-CRW-07 (Returns box since 18:00 yesterday), BR-22, BR-25, BR-26,
// US-IC-07 AC2 (retired: never Late or Overdue).
// The phone is used here only to group and to build the wa.me link on Send (S10); lists carry the last 4 digits.
import type { CheckMethod, DropPoint, FlagReason, Game, Loan, LoanContext, Member, Phone, QrId, ReturnRecord, SgTimestamp } from '@/lib/sheets/adapter';
import { parseSgTimestamp, sgDateOf, type SgDate } from '@/lib/clock/sg-time';
import { boxListSince, closingDate, daysOverdue, isLate, isOverdue } from './time-rules';
import { CG_NONE, firstName } from './member';

export interface CrewInput {
  games: readonly Game[];
  members: readonly Pick<Member, 'phone' | 'name' | 'cg'>[];
  loans: readonly Loan[];
  recentReturns: readonly ReturnRecord[];
}

export type Borrower =
  | { kind: 'member'; name: string; cg: string }
  | { kind: 'no_member'; last4: string }  // a phone with no Members row (CRW-02 AC8)
  | { kind: 'removed' };                   // the loan's phone was blanked by an erasure (T-13)

export type RowKind = 'normal' | 'late' | 'overdue' | 'retired' | 'two_loans' | 'removed_member' | 'no_member' | 'not_in_catalogue';

export interface CopyRef { qrId: QrId; title: string | null; copy: string; zone: string | null }

export interface LoanRow extends CopyRef {
  loanId: string; borrower: Borrower; borrowedAt: SgTimestamp; dueAt: SgTimestamp; context: LoanContext;
  status: 'late' | 'overdue' | 'retired' | 'two_loans' | null; row: RowKind;
}

const ms = (t: SgTimestamp | null | undefined) => (t ? parseSgTimestamp(t) ?? 0 : 0);
const last4 = (p: Phone) => p.slice(-4);

function copyRef(qr: QrId, byQr: ReadonlyMap<QrId, Game>): CopyRef {
  const g = byQr.get(qr);
  return g ? { qrId: qr, title: g.title, copy: g.copy, zone: g.zone } : { qrId: qr, title: null, copy: qr.slice(7), zone: null };
}

function borrowerOf(phone: Phone | null, members: ReadonlyMap<string, Pick<Member, 'phone' | 'name' | 'cg'>>): Borrower {
  if (!phone) return { kind: 'removed' };
  const m = members.get(phone);
  if (!m) return { kind: 'no_member', last4: last4(phone) };
  if (!m.name) return { kind: 'removed' };
  // UX-BF-11 (screens.md S9b, S10): "None" (ONB-03, no CG) shows as the name alone, never "Kai · None".
  return { kind: 'member', name: m.name, cg: m.cg && m.cg.trim().toLowerCase() !== CG_NONE.toLowerCase() ? m.cg : '' };
}

function index(d: CrewInput) {
  const byQr = new Map<QrId, Game>();
  for (const g of d.games) if (!byQr.has(g.qrId)) byQr.set(g.qrId, g);
  const members = new Map<string, Pick<Member, 'phone' | 'name' | 'cg'>>();
  for (const m of d.members) if (m.phone && !members.has(m.phone)) members.set(m.phone, m);
  // BR-26: open = no returned_at and not voided. Voided rows never appear (CRW-02 AC11).
  const open = d.loans.filter((l) => l.isOpen && !l.voidedAt && !l.returnedAt);
  const openByQr = new Map<QrId, Loan[]>();
  for (const l of open) openByQr.set(l.qrId, [...(openByQr.get(l.qrId) ?? []), l]);
  return { byQr, members, open, openByQr };
}

function loanRow(l: Loan, nowMs: number, ix: ReturnType<typeof index>): LoanRow {
  const g = ix.byQr.get(l.qrId);
  const two = (ix.openByQr.get(l.qrId)?.length ?? 0) > 1;
  const retired = g?.status === 'retired';
  const due = ms(l.dueAt);
  const status: LoanRow['status'] = two ? 'two_loans' : retired ? 'retired' : isOverdue(due, nowMs, false) ? 'overdue' : isLate(due, nowMs) ? 'late' : null;
  const borrower = borrowerOf(l.phone, ix.members);
  const row: RowKind = !g ? 'not_in_catalogue' : two ? 'two_loans' : borrower.kind === 'removed' ? 'removed_member'
    : borrower.kind === 'no_member' ? 'no_member' : status === 'retired' ? 'retired' : status === 'overdue' ? 'overdue' : status === 'late' ? 'late' : 'normal';
  return { ...copyRef(l.qrId, ix.byQr), loanId: l.loanId, borrower, borrowedAt: l.borrowedAt, dueAt: l.dueAt, context: l.context, status, row };
}

/** One row per open copy: a copy with two open loans shows once (CRW-02 AC9), as its top-most loan. */
function openRows(d: CrewInput, nowMs: number, ix: ReturnType<typeof index>): LoanRow[] {
  const seen = new Set<QrId>();
  const rows: LoanRow[] = [];
  for (const l of ix.open) {
    if (seen.has(l.qrId)) continue;
    seen.add(l.qrId);
    rows.push(loanRow(l, nowMs, ix));
  }
  return rows;
}

const byDue = (a: LoanRow, b: LoanRow) => ms(a.dueAt) - ms(b.dueAt) || ms(a.borrowedAt) - ms(b.borrowedAt) || (a.title ?? '').localeCompare(b.title ?? '');

/** S9b Out now (CRW-02 AC1–AC2): due earliest first; ties to the earlier borrow, then the title. */
export function outNow(d: CrewInput, nowMs: number): LoanRow[] {
  return openRows(d, nowMs, index(d)).sort(byDue);
}

export interface TonightGroup { key: string; borrower: Borrower; loans: LoanRow[] }
export interface Tonight { closingDate: SgDate; count: number; groups: TonightGroup[]; earlier: LoanRow[]; boxCount: number }

/** S9a Tonight (CRW-03 AC1, AC4, AC7, AC9): due on the closing date, grouped by borrower; earlier days apart. */
export function tonight(d: CrewInput, nowMs: number): Tonight {
  const ix = index(d);
  const day = closingDate(nowMs);
  const rows = openRows(d, nowMs, ix).sort(byDue);
  const today = rows.filter((r) => sgDateOf(ms(r.dueAt)) === day);
  const earlier = rows.filter((r) => sgDateOf(ms(r.dueAt)) < day);
  const groups = new Map<string, TonightGroup>();
  for (const r of today) {
    const loan = ix.open.find((l) => l.loanId === r.loanId && l.qrId === r.qrId);
    const key = loan?.phone ?? `removed:${r.loanId}`;
    const g = groups.get(key) ?? { key, borrower: r.borrower, loans: [] };
    g.loans.push(r);
    groups.set(key, g);
  }
  return { closingDate: day, count: today.length, groups: [...groups.values()], earlier, boxCount: returnsBox(d, nowMs).length };
}

export interface CheckRow extends CopyRef {
  reason: FlagReason | 'manual'; weightG: number | null; refWeightG: number | null; checkMethod: CheckMethod | null;
  returnedAt: SgTimestamp | null; drop: DropPoint | null; photoFileId: string | null; fallback: boolean;
}

function latestCounted(returns: readonly ReturnRecord[], qr: QrId): ReturnRecord | null {
  let best: ReturnRecord | null = null;
  for (const r of returns) if (r.qrId === qr && r.counted && !r.voidedAt && (!best || ms(r.returnedAt) > ms(best.returnedAt))) best = r;
  return best;
}

/** S9c Needs check (CRW-04 AC1, AC9): status needs_check and no open loan; reason from the latest counted return. */
export function needsCheck(d: CrewInput): CheckRow[] {
  const ix = index(d);
  const rows: CheckRow[] = [];
  for (const g of ix.byQr.values()) {
    if (g.status !== 'needs_check' || ix.openByQr.has(g.qrId)) continue;
    const r = latestCounted(d.recentReturns, g.qrId);
    const flagged = r && r.checkResult === 'flagged' && r.flagReason && !r.checkedAt;
    rows.push({
      ...copyRef(g.qrId, ix.byQr), reason: flagged ? r.flagReason! : 'manual', weightG: r?.weightG ?? null, refWeightG: g.refWeightG,
      checkMethod: g.checkMethod, returnedAt: r?.returnedAt ?? null, drop: r?.dropPoint ?? null,
      photoFileId: r?.photoFileId ?? null, fallback: !!flagged && r.flagReason === 'photo_failed',
    });
  }
  return rows.sort((a, b) => ms(b.returnedAt) - ms(a.returnedAt) || a.qrId.localeCompare(b.qrId));
}

export interface BoxRow extends CopyRef { returnedAt: SgTimestamp; passed: boolean; photoFileId: string | null }

/** S9d Returns box (CRW-07 AC1, AC3): counted returns to the box from 18:00:00 on yesterday's SG date. */
export function returnsBox(d: CrewInput, nowMs: number): BoxRow[] {
  const byQr = index(d).byQr;
  const since = boxListSince(nowMs);
  return d.recentReturns
    .filter((r) => r.counted && !r.voidedAt && r.dropPoint === 'box' && ms(r.returnedAt) >= since && ms(r.returnedAt) <= nowMs)
    .sort((a, b) => ms(b.returnedAt) - ms(a.returnedAt))
    .map((r) => ({ ...copyRef(r.qrId, byQr), returnedAt: r.returnedAt, passed: r.checkResult !== 'flagged', photoFileId: r.photoFileId }));
}

export interface OverdueGame extends CopyRef { loanId: string; dueAt: SgTimestamp; days: number }
export interface OverduePerson {
  phone: Phone | null; borrower: Borrower; games: OverdueGame[];
  remindCount: number; remindedAt: SgTimestamp | null; earliestDue: SgTimestamp;
}

/** S10 Overdue (CRW-05 AC1–AC4, AC8): open, not retired, now ≥ due + 24 h; by person; not reminded first. */
export function overdue(d: CrewInput, nowMs: number): OverduePerson[] {
  const ix = index(d);
  const people = new Map<string, OverduePerson>();
  for (const l of ix.open) {
    const g = ix.byQr.get(l.qrId);
    const due = ms(l.dueAt);
    if (!isOverdue(due, nowMs, g?.status === 'retired')) continue;
    const key = l.phone ?? `removed:${l.loanId}`;
    const p = people.get(key) ?? { phone: l.phone, borrower: borrowerOf(l.phone, ix.members), games: [], remindCount: 0, remindedAt: null, earliestDue: l.dueAt };
    p.games.push({ ...copyRef(l.qrId, ix.byQr), loanId: l.loanId, dueAt: l.dueAt, days: daysOverdue(due, nowMs) ?? 1 });
    p.remindCount = Math.max(p.remindCount, l.remindCount);
    if (l.remindedAt && (!p.remindedAt || ms(l.remindedAt) > ms(p.remindedAt))) p.remindedAt = l.remindedAt;
    if (due < ms(p.earliestDue)) p.earliestDue = l.dueAt;
    people.set(key, p);
  }
  for (const p of people.values()) p.games.sort((a, b) => ms(a.dueAt) - ms(b.dueAt) || (a.title ?? '').localeCompare(b.title ?? ''));
  return [...people.values()].sort((a, b) => Number(a.remindCount > 0) - Number(b.remindCount > 0) || ms(a.earliestDue) - ms(b.earliestDue));
}

/** RemindRules.include (CRW-06 AC1, AC4): only the overdue, non-retired loans of that person are marked and listed. */
export function remindIncludes(loan: Loan, game: Game | undefined, nowMs: number): boolean {
  return loan.isOpen && !loan.returnedAt && !loan.voidedAt && isOverdue(ms(loan.dueAt), nowMs, game?.status === 'retired');
}

/** CRW-06 AC6: "Hi {first}, …" with `{title} (Copy {copy}), due {date}` joined by "; ". */
export function waText(template: { message: string; item: string; join: string; fallback: string },
  name: string | null, games: readonly { title: string; copy: string; dueDate: string }[]): string {
  const first = name ? firstName(name) : template.fallback;
  const list = games.map((g) => template.item.replace('{title}', g.title).replace('{copy}', g.copy).replace('{due_date}', g.dueDate)).join(template.join);
  return template.message.replace('{first}', first || template.fallback).replace('{game_list}', list);
}

/** wa.me/65<8 digits>?text=… (CRW-06 AC1). */
export function waUrl(phone: Phone, text: string): string {
  return `https://wa.me/65${phone}?text=${encodeURIComponent(text)}`;
}
