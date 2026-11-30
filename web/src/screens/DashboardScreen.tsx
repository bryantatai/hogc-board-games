// Crew dashboard: today at a glance, crew checks, what's out, recent activity, every game, every member.
// Crew only (the server refuses members). Status always carries an icon and a word, never colour alone.
import { useCallback, useEffect, useState } from 'preact/hooks';
import type { Dashboard } from '../../../shared/api.ts';
import type { DashCheck, DashLoan } from '../../../shared/dashboard.ts';
import { trackPhases, type Api } from '../api.ts';
import { Cover } from '../components/Cover.tsx';
import { Message } from '../components/Shell.tsx';
import { T } from '../copy.ts';

type Tab = 'today' | 'games' | 'members';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-30T21:05:00+08:00" → "21:05" today, else "29 Nov 21:05". */
export function when(iso: string, today: string): string {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(iso)) return iso;
  const time = iso.slice(11, 16);
  if (iso.startsWith(today)) return time;
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${time}`;
}

function DueChip({ loan }: { loan: DashLoan }) {
  if (loan.overdueDays > 0) {
    return (
      <span class="st st-crit">
        <span aria-hidden="true">⚠️</span>
        {T.overdueDays(loan.overdueDays)}
      </span>
    );
  }
  return (
    <span class="st st-warn">
      <span aria-hidden="true">🌙</span>
      {T.dueToday}
    </span>
  );
}

function Tile({
  value,
  label,
  tone,
  icon,
  onOpen,
}: {
  value: number;
  label: string;
  tone?: 'crit' | 'warn' | 'serious';
  icon?: string;
  onOpen: () => void;
}) {
  const alert = tone && value > 0;
  return (
    <button type="button" class={`tile${alert ? ` tile-${tone}` : ''}`} onClick={onOpen}>
      <b>{value}</b>
      <span>
        {alert && icon && <span aria-hidden="true">{icon} </span>}
        {label}
      </span>
      <span class="tile-go" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

/** Scrolls a section of the dashboard into view (instant when the person prefers less motion). */
function jump(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
}

function CheckCard({ c, today, api, onDone }: { c: DashCheck; today: string; api: Api; onDone: () => void }) {
  const [photos, setPhotos] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState<'' | 'photos' | 'ok' | 'missing'>('');
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<'' | 'ok' | 'missing'>('');
  const [error, setError] = useState('');

  const loadPhotos = async () => {
    if (photos) return setPhotos(null);
    setBusy('photos');
    const got: Record<string, string> = {};
    for (const t of c.tries) {
      if (!t.photoFileId) continue;
      const r = await api.call('crew.photo', { fileId: t.photoFileId });
      if (r.kind === 'ok') got[t.photoFileId] = `data:image/jpeg;base64,${r.data.base64}`;
    }
    setBusy('');
    setPhotos(got);
  };

  const resolve = async (outcome: 'ok' | 'missing') => {
    if (outcome === 'missing' && !confirm) return setConfirm(true);
    setBusy(outcome);
    setError('');
    const r = await api.call('crew.resolve', { loanId: c.loanId, outcome });
    setBusy('');
    if (r.kind === 'ok') {
      setDone(outcome);
      setTimeout(onDone, 900);
    } else setError(r.message || T.unreachableHint);
  };

  return (
    <li class="dcard check">
      <div class="check-row">
      <Cover title={c.title} gameId={c.gameId} class="th" />
      <div class="dmain">
        <b>
          {c.title} <span class="mono">{c.code}</span>
        </b>
        <span class="dsub">
          {c.name}
          {c.cg && ` · ${c.cg}`}
          {c.returnedBy && ` · ${T.returnedBy(c.returnedBy)}`}
        </span>
        <span class="dsub">
          {T.expected}: {c.expectedG ?? '—'} g ± {c.toleranceG} · {T.typed}: {c.tries.map((t) => `${t.typedG ?? '—'} g`).join(', ') || '—'}
        </span>
      </div>
      <span class="dwhen">{when(c.flaggedAt, today)}</span>
      </div>
      {photos && (
        <div class="shots">
          {c.tries.map((t) => (
            <figure key={t.attempt}>
              {photos[t.photoFileId] ? <img src={photos[t.photoFileId]} alt={`${T.tryN(t.attempt)}: ${t.typedG ?? '—'} g`} /> : <span class="noshot">—</span>}
              <figcaption>
                {T.tryN(t.attempt)} · {T.typed} {t.typedG ?? '—'} g
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {done ? (
        <p class={`resolved ${done}`} role="status">
          {done === 'ok' ? `✅ ${T.resolvedOk}` : `🧩 ${T.resolvedMissing}`}
        </p>
      ) : (
        <div class="check-acts">
          <button type="button" class="btn2 sm" onClick={() => void loadPhotos()} aria-busy={busy === 'photos'}>
            📷 {photos ? T.hidePhotos : T.viewPhotos}
          </button>
          <button type="button" class="btn2 sm good" disabled={busy !== ''} onClick={() => void resolve('ok')}>
            ✅ {T.allGood}
          </button>
          <button type="button" class={`btn2 sm bad${confirm ? ' armed' : ''}`} disabled={busy !== ''} onClick={() => void resolve('missing')}>
            🧩 {confirm ? T.confirmMissing : T.piecesMissing}
          </button>
        </div>
      )}
      {error && (
        <p class="form-err" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

export function DashboardScreen({ api }: { api: Api }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [state, setState] = useState<'loading' | 'slow' | 'ok' | 'error' | 'forbidden'>('loading');
  const [tab, setTab] = useState<Tab>('today');
  const [q, setQ] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const go = (id: string, overdue = false) => {
    setOverdueOnly(overdue);
    requestAnimationFrame(() => jump(id));
  };

  const load = useCallback(() => {
    setState((s) => (s === 'ok' ? 'ok' : 'loading'));
    void trackPhases(api.call('crew.dashboard', {}), (p) => p === 'slow' && setState((s) => (s === 'loading' ? 'slow' : s))).then((r) => {
      if (r.kind === 'ok') {
        setData(r.data);
        setState('ok');
      } else setState(r.kind === 'forbidden' ? 'forbidden' : 'error');
    });
  }, [api]);
  useEffect(load, [load]);

  if (state === 'forbidden') return <Message icon="🔒" title={T.crewOnly} hint={T.crewOnlyHint} />;
  if (!data) {
    if (state === 'error') return <Message icon="📡" title={T.unreachableTitle} hint={T.unreachableHint} />;
    return (
      <div class="pad" aria-busy="true" data-screen="dashboard">
        <div class="tiles">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} class="sk sk-tileb" />
          ))}
        </div>
        {state === 'slow' && <p class="slow">{T.stillLoading}</p>}
      </div>
    );
  }

  const { counts, today } = data;
  const needle = q.trim().toLowerCase();
  const games = data.games.filter((g) => !needle || g.title.toLowerCase().includes(needle) || g.gameId.toLowerCase().includes(needle));
  const members = data.members.filter((m) => !needle || m.name.toLowerCase().includes(needle) || m.cg.toLowerCase().includes(needle));

  return (
    <div class="pad dash" data-screen="dashboard">
      <div class="dhead">
        <h1 class="h-anton">{T.dashboard}</h1>
        <button type="button" class="btn2 sm" onClick={load} aria-busy={state === 'loading'}>
          ↻ {T.refresh}
        </button>
      </div>
      <div class="seg" role="tablist" aria-label={T.dashboard}>
        {(['today', 'games', 'members'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => {
              setTab(t);
              setQ('');
            }}
          >
            {t === 'today' ? T.tabToday : t === 'games' ? T.tabGames(data.games.length) : T.tabMembers(counts.members)}
          </button>
        ))}
      </div>

      {tab === 'today' && (
        <>
          <div class="tiles">
            <Tile value={counts.out} label={T.outNow} onOpen={() => go('d-out')} />
            <Tile value={counts.overdue} label={T.overdue} tone="crit" icon="⚠️" onOpen={() => go('d-out', true)} />
            <Tile value={counts.checks} label={T.crewChecks} tone="serious" icon="🛎️" onOpen={() => go('d-checks')} />
            <Tile value={counts.borrowedToday} label={T.borrowedToday} onOpen={() => go('d-recent')} />
            <Tile value={counts.returnedToday} label={T.returnedToday} onOpen={() => go('d-recent')} />
            <Tile value={counts.free} label={T.onShelf(counts.copies)} onOpen={() => setTab('games')} />
          </div>

          <section id="d-checks">
            <h2 class="dh2">
              {T.crewChecks} <span class="cnt">{counts.checks}</span>
            </h2>
            {data.checks.length === 0 ? (
              <p class="dempty">✅ {T.noChecks}</p>
            ) : (
              <ul class="dlist">
                {data.checks.map((c) => (
                  <CheckCard key={c.loanId} c={c} today={today} api={api} onDone={load} />
                ))}
              </ul>
            )}
          </section>

          <section id="d-out">
            <h2 class="dh2">
              {overdueOnly ? T.overdue : T.outNow} <span class="cnt">{overdueOnly ? counts.overdue : counts.out}</span>
              {overdueOnly && (
                <button type="button" class="linkbtn" onClick={() => setOverdueOnly(false)}>
                  {T.showAll}
                </button>
              )}
            </h2>
            {data.out.length === 0 ? (
              <p class="dempty">📦 {T.nothingOut}</p>
            ) : (
              <ul class="dlist">
                {data.out.filter((l) => !overdueOnly || l.overdueDays > 0).map((l) => (
                  <li key={l.loanId} class="dcard">
                    <Cover title={l.title} gameId={l.gameId} class="th" />
                    <div class="dmain">
                      <b>
                        {l.title} <span class="mono">{l.code}</span>
                      </b>
                      <span class="dsub">
                        {l.name}
                        {l.cg && ` · ${l.cg}`} · {T.since(when(l.borrowedAt, today))}
                      </span>
                    </div>
                    <DueChip loan={l} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section id="d-recent">
            <h2 class="dh2">{T.recent}</h2>
            {data.recent.length === 0 ? (
              <p class="dempty">{T.noActivity}</p>
            ) : (
              <ol class="feed">
                {data.recent.map((e, i) => (
                  <li key={i}>
                    <span class="fdot" aria-hidden="true">
                      {e.kind === 'borrowed' ? '📤' : e.kind === 'returned' ? '📥' : '🛎️'}
                    </span>
                    <span class="ftext">
                      <b>{e.name}</b> {e.kind === 'borrowed' ? T.evBorrowed : e.kind === 'returned' ? T.evReturned : T.evFlagged} <b>{e.title}</b>
                    </span>
                    <span class="dwhen">{when(e.at, today)}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}

      {tab !== 'today' && (
        <input
          class="search"
          type="search"
          value={q}
          placeholder={tab === 'games' ? T.searchGames : T.searchMembers}
          aria-label={tab === 'games' ? T.searchGames : T.searchMembers}
          onInput={(e) => setQ((e.currentTarget as HTMLInputElement).value)}
        />
      )}

      {tab === 'games' && (
        <div class="dtable-wrap">
          <table class="dtable">
            <thead>
              <tr>
                <th scope="col">{T.colGame}</th>
                <th scope="col">{T.colShelf}</th>
                <th scope="col" class="num">
                  {T.colFree}
                </th>
                <th scope="col" class="num">
                  {T.colOut}
                </th>
              </tr>
            </thead>
            <tbody>
              {games.map((g) => (
                <tr key={g.gameId}>
                  <th scope="row">
                    {g.title}
                    {g.checking > 0 && <span class="st st-serious sm">🛎️ {g.checking}</span>}
                    {g.missing > 0 && <span class="st st-crit sm">🧩 {T.missingN(g.missing)}</span>}
                  </th>
                  <td class="mono">{g.shelf || '?'}</td>
                  <td class="num">
                    {g.free}/{g.total}
                  </td>
                  <td class="num">{g.out || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'members' && (
        <div class="dtable-wrap">
          <table class="dtable">
            <thead>
              <tr>
                <th scope="col">{T.colName}</th>
                <th scope="col">{T.colCg}</th>
                <th scope="col" class="num">
                  {T.colLoans}
                </th>
                <th scope="col">{T.colJoined}</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m, i) => (
                <tr key={i}>
                  <th scope="row">
                    {m.name}
                    {m.open > 0 && <span class="st sm">📤 {m.open}</span>}
                  </th>
                  <td>{m.cg}</td>
                  <td class="num">{m.loans}</td>
                  <td>{when(m.joinedAt, today).replace(/ \d\d:\d\d$/, '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
