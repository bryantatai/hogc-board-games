// Borrowing history (Dashboard → Recent → See all): every loan, newest first, a page at a time, filtered by day,
// person and game. The server filters, so it stays quick however long the history gets.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { History, HistoryQuery } from '../../../shared/api.ts';
import type { HistoryRow } from '../../../shared/history.ts';
import type { Api } from '../api.ts';
import { Cover } from '../components/Cover.tsx';
import { T } from '../copy.ts';
import { dayAndTime } from '../dates.ts';

type Range = 'any' | 'today' | 'week' | 'month' | 'pick';

/** What is being looked at. It lives in the page's address (DashSub), so Back from a game comes back to it. */
export interface HistoryFilter {
  range: Range;
  /** Used when range is "pick". */
  from: string;
  to: string;
  who: string;
  gameId: string;
  page: number;
}
export const ALL_HISTORY: HistoryFilter = { range: 'any', from: '', to: '', who: '', gameId: '', page: 1 };

/** "2026-11-30" minus n days. */
function daysBefore(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
}

export function toQuery(f: HistoryFilter, today: string): HistoryQuery {
  const days = { any: {}, today: { from: today }, week: { from: daysBefore(today, 6) }, month: { from: daysBefore(today, 29) }, pick: { ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}) } }[f.range];
  return { page: f.page, ...days, ...(f.who.trim() ? { who: f.who.trim() } : {}), ...(f.gameId ? { gameId: f.gameId } : {}) };
}

const STATES: Record<HistoryRow['state'], { tone: string; icon: string; label: string }> = {
  out: { tone: 'st-warn', icon: '📤', label: T.stOut },
  overdue: { tone: 'st-crit', icon: '⚠️', label: T.overdue },
  checking: { tone: 'st-serious', icon: '🛎️', label: T.stChecking },
  returned: { tone: 'st-ok', icon: '✅', label: T.recentReturned },
  missing: { tone: 'st-crit', icon: '🧩', label: T.piecesMissing },
};

function Row({ r, today, onOpen }: { r: HistoryRow; today: string; onOpen: (() => void) | undefined }) {
  const s = STATES[r.state];
  const inside = (
    <>
      <Cover title={r.title} gameId={r.gameId} class="th" />
      <span class="dmain">
        <b>
          {r.title} <span class="mono">{r.code}</span>
        </b>
        <span class="dsub">
          {r.name}
          {r.cg && ` · ${r.cg}`}
        </span>
        <span class="dsub">
          {dayAndTime(r.borrowedAt, today) || '—'}
          {r.returnedAt && ` → ${dayAndTime(r.returnedAt, today)}`}
          {r.returnedBy && ` · ${T.returnedBy(r.returnedBy)}`}
        </span>
        <span class={`st ${s.tone} sm`}>
          <span aria-hidden="true">{s.icon}</span> {s.label}
        </span>
      </span>
    </>
  );
  // A hidden game has no page on the dashboard.
  return (
    <li>
      {onOpen ? (
        <button type="button" class="dcard tap" onClick={onOpen}>
          {inside}
          <span class="sr">{T.detailsSuffix}</span>
        </button>
      ) : (
        <div class="dcard">{inside}</div>
      )}
    </li>
  );
}

export function HistoryScreen({
  api,
  today,
  filter,
  last,
  onFilter,
  onOpenGame,
  hasPage,
}: {
  api: Api;
  today: string;
  filter: HistoryFilter;
  /** The last answer, kept by the dashboard: shown at once when Back returns here, then refreshed. */
  last: { current: { key: string; data: History } | null };
  onFilter: (f: HistoryFilter) => void;
  onOpenGame: (gameId: string) => void;
  hasPage: (gameId: string) => boolean;
}) {
  const query = toQuery(filter, today);
  const key = JSON.stringify(query);
  const [data, setData] = useState<History | null>(last.current?.key === key ? last.current.data : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [again, setAgain] = useState(0);

  useEffect(() => {
    let stale = false;
    setBusy(true);
    setError('');
    void api.call('crew.history', JSON.parse(key) as HistoryQuery).then((r) => {
      if (stale) return; // a newer filter is on its way
      setBusy(false);
      if (r.kind === 'ok') {
        last.current = { key, data: r.data };
        setData(r.data);
      } else setError(r.message || T.unreachableHint);
    });
    return () => {
      stale = true;
    };
  }, [api, key, again]);

  // Typing a name waits for a pause before asking the server.
  const [who, setWho] = useState(filter.who);
  const now = useRef({ filter, onFilter });
  now.current = { filter, onFilter };
  useEffect(() => {
    if (who === now.current.filter.who) return;
    const t = setTimeout(() => now.current.onFilter({ ...now.current.filter, who, page: 1 }), 500);
    return () => clearTimeout(t);
  }, [who]);

  const change = (f: Partial<HistoryFilter>) => onFilter({ ...filter, who, page: 1, ...f });
  const filtered = filter.range !== 'any' || who.trim() !== '' || filter.gameId !== '';
  const ranges: [Range, string][] = [['any', T.anyTime], ['today', T.tabToday], ['week', T.last7], ['month', T.last30], ['pick', T.pickDates]];
  const day = (which: 'from' | 'to', label: string) => (
    <label class="cf">
      <span>{label}</span>
      <input type="date" value={filter[which]} max={today} onInput={(e) => change({ [which]: (e.currentTarget as HTMLInputElement).value })} />
    </label>
  );

  return (
    <div class="pad dash" data-screen="history">
      <h1 class="h-anton">{T.history}</h1>
      <div class="hf">
        <div class="fchips" role="group" aria-label={T.whenBorrowed}>
          {ranges.map(([r, label]) => (
            <button key={r} type="button" class="chipbtn" aria-pressed={filter.range === r} onClick={() => change({ range: r })}>
              {label}
            </button>
          ))}
        </div>
        {filter.range === 'pick' && (
          <div class="hf-row">
            {day('from', T.fromDay)}
            {day('to', T.toDay)}
          </div>
        )}
        <div class="hf-row">
          <label class="cf">
            <span>{T.whoLabel}</span>
            <input type="text" enterkeyhint="search" autocomplete="off" value={who} maxLength={60} placeholder={T.whoPlaceholder} onInput={(e) => setWho((e.currentTarget as HTMLInputElement).value)} />
          </label>
          <label class="cf">
            <span>{T.gameLabel}</span>
            <select value={filter.gameId} onChange={(e) => change({ gameId: (e.currentTarget as HTMLSelectElement).value })}>
              <option value="">{T.anyGame}</option>
              {(data?.games ?? []).map((g) => (
                <option key={g.gameId} value={g.gameId}>
                  {g.title}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div class="hcount">
        <span role="status">{busy ? T.loading : data && !error ? T.nLoans(data.total) : ''}</span>
        {filtered && (
          <button
            type="button"
            class="linkbtn"
            onClick={() => {
              setWho('');
              onFilter(ALL_HISTORY);
            }}
          >
            {T.clearFilters}
          </button>
        )}
      </div>

      {error ? (
        <div class="dempty" role="alert">
          <p>{error}</p>
          <button type="button" class="linkbtn" onClick={() => setAgain((n) => n + 1)}>
            {T.tryAgain}
          </button>
        </div>
      ) : !data ? (
        <div class="dlist" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} class="sk sk-tileb" />
          ))}
        </div>
      ) : (
        <div class={busy ? 'hlist wait' : 'hlist'} aria-busy={busy}>
          {data.rows.length === 0 ? (
            <p class="dempty">{filtered ? T.noHistoryMatch : T.noHistory}</p>
          ) : (
            <ul class="dlist">
              {data.rows.map((r) => (
                <Row key={r.loanId} r={r} today={today} onOpen={hasPage(r.gameId) ? () => onOpenGame(r.gameId) : undefined} />
              ))}
            </ul>
          )}
          {data.pages > 1 && (
            <nav class="pager" aria-label={T.pages}>
              <button type="button" class="btn2 sm" disabled={busy || data.page <= 1} onClick={() => onFilter({ ...filter, page: data.page - 1 })}>
                ‹ {T.newer}
              </button>
              <span>{T.pageOf(data.page, data.pages)}</span>
              <button type="button" class="btn2 sm" disabled={busy || data.page >= data.pages} onClick={() => onFilter({ ...filter, page: data.page + 1 })}>
                {T.older} ›
              </button>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
