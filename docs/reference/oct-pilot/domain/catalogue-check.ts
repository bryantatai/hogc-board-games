// src/domain/catalogue-check.ts · S11d Catalogue check and S11b "Fix these first" from the core's DataIssues (one
// fresh read, US-IC-06 AC4). Pure. US-IC-06 AC1 (groups: stops borrowing, worth fixing, for information),
// US-IC-05 AC7 (blocking copies left off the sheet), US-NFR-11 AC4, US-BOR-10 AC6.
import type { DataIssue, Game, QrId, TabName } from '@/lib/sheets/adapter';
import { parseZone } from './zones';

const TAB_ORDER: Record<TabName, number> = { Games: 0, Members: 1, Loans: 2, Returns: 3, Health: 4 };

export interface IssueGroups { blocking: DataIssue[]; warning: DataIssue[]; info: DataIssue[] }

const sig = (i: DataIssue) => `${i.tab}|${i.code}|${i.key ?? ''}|${i.sheetRow ?? ''}|${i.detail ?? ''}`;

/** Deduplicated, grouped by severity, each group in tab then row order. */
export function groupIssues(issues: readonly DataIssue[]): IssueGroups {
  const seen = new Set<string>();
  const out: IssueGroups = { blocking: [], warning: [], info: [] };
  for (const i of issues) {
    const k = sig(i);
    if (seen.has(k)) continue;
    seen.add(k);
    out[i.severity].push(i);
  }
  const order = (a: DataIssue, b: DataIssue) => TAB_ORDER[a.tab] - TAB_ORDER[b.tab] || (a.sheetRow ?? 0) - (b.sheetRow ?? 0)
    || a.code.localeCompare(b.code) || (a.key ?? '').localeCompare(b.key ?? '');
  out.blocking.sort(order);
  out.warning.sort(order);
  out.info.sort(order);
  return out;
}

/** The S11a badge: things to fix (blocking + warnings). */
export function problemCount(issues: readonly DataIssue[]): number {
  const g = groupIssues(issues);
  return g.blocking.length + g.warning.length;
}

/** S11b "Fix these first": the chosen copies' Games problems. Blocking ones are left off the sheet (AC7); a zone the
 *  sticker can't show as a tile is listed as a warning but still printed (print-sheet §4.3). */
export function stickerProblems(issues: readonly DataIssue[], chosen: readonly Game[], blocking: ReadonlySet<QrId>)
  : { qrId: QrId; issue: DataIssue | null; leftOff: boolean }[] {
  const out: { qrId: QrId; issue: DataIssue | null; leftOff: boolean }[] = [];
  const ids = new Set(chosen.map((g) => g.qrId));
  for (const i of groupIssues(issues).blocking) {
    if (i.tab === 'Games' && i.key && ids.has(i.key as QrId)) out.push({ qrId: i.key as QrId, issue: i, leftOff: true });
  }
  for (const g of chosen) {
    if (blocking.has(g.qrId) && !out.some((x) => x.qrId === g.qrId)) out.push({ qrId: g.qrId, issue: null, leftOff: true });
    if (!blocking.has(g.qrId) && parseZone(g.zone).kind === 'raw') {
      out.push({ qrId: g.qrId, issue: { tab: 'Games', severity: 'warning', code: 'bad_enum', key: g.qrId, detail: 'zone' }, leftOff: false });
    }
  }
  return out.sort((a, b) => a.qrId.localeCompare(b.qrId));
}
