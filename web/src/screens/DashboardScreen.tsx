// Crew dashboard: today at a glance, crew checks, what's out, recent activity, every game, every member.
// Crew only (the server refuses members). Status always carries an icon and a word, never colour alone.
import { useCallback, useEffect, useState } from 'preact/hooks';
import type { Dashboard } from '../../../shared/api.ts';
import type { DashCheck, DashGame, DashLoan } from '../../../shared/dashboard.ts';
import { trackPhases, type Api } from '../api.ts';
import { Cover } from '../components/Cover.tsx';
import { Message } from '../components/Shell.tsx';
import { MomentReview } from './MomentScreens.tsx';
import { AddGameForm, BoxPhotoButtons } from './AddGame.tsx';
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

const Spin = () => <span class="spin-sm" aria-hidden="true" />;

/** Each photo: its data URL, or still loading, or failed. */
type Shot = { state: 'loading' } | { state: 'ok'; src: string } | { state: 'error' };

function CheckCard({ c, today, api, onDone }: { c: DashCheck; today: string; api: Api; onDone: () => void }) {
  const [photos, setPhotos] = useState<Record<string, Shot> | null>(null);
  const [busy, setBusy] = useState<'' | 'ok' | 'missing'>('');
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<'' | 'ok' | 'missing'>('');
  const [error, setError] = useState('');

  // Placeholders appear at once; each photo fills in as it arrives (all fetched in parallel).
  const loadPhotos = () => {
    if (photos) return setPhotos(null);
    const ids = c.tries.map((t) => t.photoFileId).filter(Boolean);
    setPhotos(Object.fromEntries(ids.map((id) => [id, { state: 'loading' } as Shot])));
    for (const id of ids) {
      void api.call('crew.photo', { fileId: id }).then((r) =>
        setPhotos((p) =>
          p ? { ...p, [id]: r.kind === 'ok' ? { state: 'ok', src: `data:image/jpeg;base64,${r.data.base64}` } : { state: 'error' } } : p,
        ),
      );
    }
  };
  const photosLoading = !!photos && Object.values(photos).some((p) => p.state === 'loading');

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
              {(() => {
                const p = photos[t.photoFileId];
                if (p?.state === 'ok') return <img src={p.src} alt={`${T.tryN(t.attempt)}: ${t.typedG ?? '—'} g`} />;
                if (p?.state === 'loading')
                  return (
                    <span class="noshot loading" role="status" aria-label={T.loadingPhoto}>
                      <Spin />
                    </span>
                  );
                return <span class="noshot">{T.noPhoto}</span>;
              })()}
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
          <button type="button" class="btn2 sm" onClick={loadPhotos} aria-busy={photosLoading}>
            {photosLoading ? <Spin /> : '📷'} {photosLoading ? T.loadingPhotos : photos ? T.hidePhotos : T.viewPhotos}
          </button>
          <button type="button" class="btn2 sm good" disabled={busy !== ''} aria-busy={busy === 'ok'} onClick={() => void resolve('ok')}>
            {busy === 'ok' ? <Spin /> : '✅'} {busy === 'ok' ? T.saving : T.allGood}
          </button>
          <button
            type="button"
            class={`btn2 sm bad${confirm ? ' armed' : ''}`}
            disabled={busy !== ''}
            aria-busy={busy === 'missing'}
            onClick={() => void resolve('missing')}
          >
            {busy === 'missing' ? <Spin /> : '🧩'} {busy === 'missing' ? T.saving : confirm ? T.confirmMissing : T.piecesMissing}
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

/** One copy: shelf code and status (with a reason), saved one at a time. */
function CopyEditor({ c, api, onChanged }: { c: DashGame['copies'][number]; api: Api; onChanged: () => void }) {
  const [shelf, setShelf] = useState(c.shelf === '?' ? '' : c.shelf);
  const [weight, setWeight] = useState(c.weightG ? String(c.weightG) : '');
  const [status, setStatus] = useState(c.status);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'' | 'shelf' | 'status' | 'weight'>('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async (what: 'shelf' | 'status' | 'weight') => {
    setBusy(what);
    setMsg(null);
    const r =
      what === 'shelf'
        ? await api.call('crew.shelf', { code: c.code, shelf })
        : what === 'weight'
          ? await api.call('crew.weight', { code: c.code, weightG: Number(weight) })
          : await api.call('crew.status', { code: c.code, status: status as 'Active' | 'Inactive' | 'Missing', reason });
    setBusy('');
    if (r.kind === 'ok') {
      setMsg({ ok: true, text: T.saved });
      setReason('');
      onChanged();
    } else setMsg({ ok: false, text: r.message || T.unreachableHint });
  };
  const statusChanged = status !== c.status;
  return (
    <div class="ced">
      <b class="mono">{c.code}</b>
      {c.out && <span class="st sm">📤 {T.outNowShort}</span>}
      <label class="ced-f">
        <span>{T.shelfLabel}</span>
        <input
          value={shelf}
          maxLength={6}
          placeholder="?"
          onInput={(e) => setShelf((e.currentTarget as HTMLInputElement).value.toUpperCase())}
          onKeyDown={(e) => e.key === 'Enter' && void save('shelf')}
        />
        <button type="button" class="btn2 sm" disabled={busy !== '' || !shelf || shelf === c.shelf} onClick={() => void save('shelf')}>
          {busy === 'shelf' ? <Spin /> : null} {T.save}
        </button>
      </label>
      <label class="ced-f">
        <span>{T.fWeight}</span>
        <input
          value={weight}
          inputMode="numeric"
          maxLength={5}
          placeholder={c.weightG ? '' : '?'}
          onInput={(e) => setWeight((e.currentTarget as HTMLInputElement).value.replace(/\D/g, ''))}
          onKeyDown={(e) => e.key === 'Enter' && void save('weight')}
        />
        <button type="button" class="btn2 sm" disabled={busy !== '' || !Number(weight) || Number(weight) === c.weightG} onClick={() => void save('weight')}>
          {busy === 'weight' ? <Spin /> : null} {T.save}
        </button>
      </label>
      <label class="ced-f">
        <span>{T.statusLabel}</span>
        <select value={status} onChange={(e) => setStatus((e.currentTarget as HTMLSelectElement).value)}>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
          <option value="Missing">Missing</option>
        </select>
      </label>
      {statusChanged && (
        <label class="ced-f">
          <span>{T.reasonLabel}</span>
          <input value={reason} maxLength={120} placeholder={T.reasonPlaceholder} onInput={(e) => setReason((e.currentTarget as HTMLInputElement).value)} />
          <button type="button" class="btn2 sm" disabled={busy !== ''} onClick={() => void save('status')}>
            {busy === 'status' ? <Spin /> : null} {T.save}
          </button>
        </label>
      )}
      {!statusChanged && c.status !== 'Active' && c.reason && <span class="dsub">{c.reason}</span>}
      {msg && (
        <p class={msg.ok ? 'ced-ok' : 'form-err'} role="status">
          {msg.ok ? '✅ ' : ''}
          {msg.text}
        </p>
      )}
    </div>
  );
}

/** Found it buttons and the video ticks for one game (Games tab). */
function GameActions({ g, api, onOpenVideo, onChanged }: { g: DashGame; api: Api; onOpenVideo: (url: string) => void; onChanged: () => void }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const run = async (key: string, call: () => ReturnType<Api['call']>) => {
    setBusy(key);
    setError('');
    const r = await call();
    setBusy('');
    if (r.kind === 'ok') onChanged();
    else setError(r.message || T.unreachableHint);
  };
  const videos = [
    { which: 'hook' as const, label: T.videoHook, url: g.hookUrl, title: g.hookTitle, ok: g.hookOk },
    { which: 'howto' as const, label: T.videoHowto, url: g.howtoUrl, title: g.howtoTitle, ok: g.howtoOk },
  ].filter((v) => v.url);
  if (g.missingCodes.length === 0 && videos.length === 0) return null;
  return (
    <div class="gacts">
      {g.missingCodes.map((code) => (
        <button
          key={code}
          type="button"
          class="btn2 sm good"
          disabled={busy !== ''}
          onClick={() => void run(code, () => api.call('crew.restore', { code }))}
        >
          {busy === code ? <Spin /> : '🔎'} {busy === code ? T.saving : T.foundIt(code)}
        </button>
      ))}
      {videos.map((v) => (
        <span key={v.which} class="vrow">
          <button type="button" class="linkbtn" title={v.title} onClick={() => onOpenVideo(v.url)}>
            ▶ {v.label}
          </button>
          <label class="vok">
            {busy === v.which ? (
              <Spin />
            ) : (
              <input
                type="checkbox"
                checked={v.ok}
                disabled={busy !== ''}
                onChange={(e) => {
                  const ok = (e.currentTarget as HTMLInputElement).checked;
                  void run(v.which, () => api.call('crew.video', { gameId: g.gameId, which: v.which, ok }));
                }}
              />
            )}
            {T.watchedOk}
          </label>
        </span>
      ))}
      {error && (
        <p class="form-err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function DashboardScreen({ api, userId, onOpenVideo }: { api: Api; userId: string; onOpenVideo: (url: string) => void }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [state, setState] = useState<'loading' | 'slow' | 'ok' | 'error' | 'forbidden'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [q, setQ] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  /** Out now / Recent → the Games tab with that game open (copies, shelf, weights). */
  const openGame = (gameId: string) => {
    setTab('games');
    setQ('');
    setOpen(gameId);
    requestAnimationFrame(() => requestAnimationFrame(() => jump(`g-${gameId}`)));
  };
  const go = (id: string, overdue = false) => {
    setOverdueOnly(overdue);
    requestAnimationFrame(() => jump(id));
  };

  const load = useCallback(() => {
    setRefreshing(true);
    setState((s) => (s === 'ok' ? 'ok' : 'loading'));
    void trackPhases(api.call('crew.dashboard', {}), (p) => p === 'slow' && setState((s) => (s === 'loading' ? 'slow' : s))).then((r) => {
      setRefreshing(false);
      if (r.kind === 'ok') {
        setData(r.data);
        setState('ok');
      } else setState(r.kind === 'forbidden' ? 'forbidden' : 'error');
    });
  }, [api]);
  useEffect(load, [load]);

  if (state === 'forbidden')
    return (
      <Message icon="🔒" title={T.crewOnly} hint={T.crewOnlyHint}>
        {userId && <span class="chip mono">{T.yourTelegramId(userId)}</span>}
      </Message>
    );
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
        <button type="button" class="btn2 sm" onClick={load} disabled={refreshing} aria-busy={refreshing}>
          {refreshing ? <Spin /> : '↻'} {refreshing ? T.refreshing : T.refresh}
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

          {data.moments.length > 0 && (
            <section id="d-moments">
              <h2 class="dh2">
                📸 {T.momentsToApprove} <span class="cnt">{data.moments.length}</span>
              </h2>
              <ul class="dlist">
                {data.moments.map((m) => (
                  <MomentReview key={m.id} api={api} m={m} onDone={load} />
                ))}
              </ul>
            </section>
          )}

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
                  <li key={l.loanId} class="dcard tap" role="button" tabIndex={0} aria-label={T.openGame(l.title)} onClick={() => openGame(l.gameId)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), openGame(l.gameId))}>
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
                  <li key={i} class="tap" role="button" tabIndex={0} aria-label={T.openGame(e.title)} onClick={() => openGame(e.gameId)} onKeyDown={(k) => (k.key === 'Enter' || k.key === ' ') && (k.preventDefault(), openGame(e.gameId))}>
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

      {tab === 'games' && (
        <div class="check-acts">
          <button type="button" class="btn2 sm" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
            {adding ? '✕' : '➕'} {T.addGame}
          </button>
        </div>
      )}
      {tab === 'games' && adding && <AddGameForm api={api} onAdded={load} />}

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
              {games.flatMap((g) => [
                <tr key={g.gameId} id={`g-${g.gameId}`}>
                  <th scope="row">
                    <button type="button" class="gname" aria-expanded={open === g.gameId} onClick={() => setOpen(open === g.gameId ? null : g.gameId)}>
                      {open === g.gameId ? '▾' : '▸'} {g.title}
                    </button>
                    {g.checking > 0 && <span class="st st-serious sm">🛎️ {g.checking}</span>}
                    {g.missing > 0 && <span class="st st-crit sm">🧩 {T.missingN(g.missing)}</span>}
                    <GameActions g={g} api={api} onOpenVideo={onOpenVideo} onChanged={load} />
                  </th>
                  <td class="mono">{g.shelf || '?'}</td>
                  <td class="num">
                    {g.free}/{g.total}
                  </td>
                  <td class="num">{g.out || ''}</td>
                </tr>,
                open === g.gameId ? (
                  <tr key={`${g.gameId}-copies`} class="ced-row">
                    <td colSpan={4}>
                      <BoxPhotoButtons api={api} gameId={g.gameId} onSaved={load} />
                      <span class="dsub">{T.copiesOf(g.copies.length)}</span>
                      {g.copies.map((c) => (
                        <CopyEditor key={`${c.code}-${c.status}-${c.shelf}`} c={c} api={api} onChanged={load} />
                      ))}
                    </td>
                  </tr>
                ) : null,
              ])}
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
