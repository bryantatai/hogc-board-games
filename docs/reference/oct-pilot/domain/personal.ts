// src/domain/personal.ts · who is borrowing, and the notes only this person may see (R-08, BR-22, US-ONB-04 AC1,
// US-ONB-05 AC2/AC5, US-ONB-06, US-BOR-08 AC10). Pure.
import type { CopyKey } from '@/copy/t';
import type { SgTimestamp } from '@/lib/sheets/adapter';
import { parseSgTimestamp, startOfSgDay, type SgDate } from '@/lib/clock/sg-time';
import { firstName } from './member';
import { isLate } from './time-rules';

/** Who the bag would be borrowed as. */
export type Identity =
  | { kind: 'remembered'; name: string; cg: string; tcAcceptedAt: SgTimestamp | null }
  | { kind: 'known_new_phone'; first: string }   // R-08: first word only, nothing about their loans
  | { kind: 'new_member'; name: string; cg: string }
  | { kind: 'phone_only' }                        // S2 done for a new number, S3 not yet
  | { kind: 'none' };

export function whoLine(id: Identity): { key: CopyKey; params: Record<string, string> } | null {
  if (id.kind === 'remembered' || id.kind === 'new_member') {
    const cg = id.cg.trim();
    if (!cg || cg === 'None') return { key: 'bag.as_remembered_no_cg', params: { name: id.name } };
    return { key: 'bag.as_remembered', params: { name: id.name, cg } };
  }
  if (id.kind === 'known_new_phone') return { key: 'bag.as_new_phone', params: { first: id.first } };
  return null;
}

export function knownOnNewPhone(name: string): Identity {
  return { kind: 'known_new_phone', first: firstName(name) };
}

/** US-ONB-06: TC_EFFECTIVE_AT set and the remembered borrower agreed before that SG date → tick again. */
export function termsAgainNeeded(tcAcceptedAt: SgTimestamp | null, tcEffectiveAt: SgDate | null): boolean {
  if (!tcEffectiveAt) return false;
  const accepted = tcAcceptedAt ? parseSgTimestamp(tcAcceptedAt) : null;
  return accepted === null || accepted < startOfSgDay(tcEffectiveAt);
}

/** US-BOR-08 AC10: Late or Overdue games of THIS remembered phone (never on the new-phone path, R-08). */
export function stillHave<T extends { dueAt: SgTimestamp }>(loans: readonly T[], nowMs: number): T[] {
  return loans.filter((l) => {
    const due = parseSgTimestamp(l.dueAt);
    return due !== null && isLate(due, nowMs);
  });
}
