// Crew dashboard: today at a glance, crew checks, what's out, recent activity, every game, every member.
// A game opens as its own page (DashGame.tsx). Crew only (the server refuses members). Status always carries an
// icon and a word, never colour alone.
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { Dashboard, History } from '../../../shared/api.ts';
import type { DashCheck, DashGame, DashLoan } from '../../../shared/dashboard.ts';
import { trackPhases, type Api } from '../api.ts';
import { Cover } from '../components/Cover.tsx';
import { Message } from '../components/Shell.tsx';
import { MomentReview } from './MomentScreens.tsx';
import { AddGameForm } from './AddGame.tsx';
import { GameDetail, availability, gameNeeds } from './DashGame.tsx';
import { GuideScreen, HelpScreen, type HelpTab } from './HelpScreens.tsx';
import { ALL_HISTORY, HistoryScreen, type HistoryFilter } from './HistoryScreen.tsx';
import { SettingsScreen } from './SettingsScreen.tsx';
import { ScaleCard, useLive } from './LiveScale.tsx';
import { when } from '../dates.ts';
import { GUIDES, type GuideId } from '../help.ts';
import { T } from '../copy.ts';

type Tab = 'today' | 'games' | 'members';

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
  on,
  onOpen,
}: {
  value: number;
  label: string;
  tone?: 'crit' | 'warn' | 'serious';
  icon?: string;
  /** This tile's filter is on (Overdue, Borrowed today, Returned today): a second tap turns it off. */
  on?: boolean;
  onOpen: () => void;
}) {
  const alert = tone && value > 0;
  return (
    <button type="button" class={`tile${alert ? ` tile-${tone}` : ''}${on ? ' tile-on' : ''}`} aria-pressed={on === undefined ? undefined : on} onClick={onOpen}>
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

/** Opens the borrower's Telegram chat with "Have you returned it?" written; crew tap Send themselves. */
function MessageBorrower({ loan, api, onOpenChat }: { loan: DashLoan; api: Api; onOpenChat: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = async () => {
    setBusy(true);
    setError('');
    const r = await api.call('crew.contact', { loanId: loan.loanId });
    setBusy(false);
    if (r.kind === 'ok') onOpenChat(r.data.url);
    else setError(r.message || T.unreachableHint);
  };
  return (
    <>
      <button type="button" class="btn2 sm" disabled={busy} aria-busy={busy} onClick={() => void open()}>
        {busy ? <Spin /> : <span aria-hidden="true">💬</span>} {busy ? T.openingChat : T.messageThem(loan.name)}
      </button>
      {error && (
        <p class="dsub warn" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function CheckCard({ c, today, api, onDone }: { c: DashCheck; today: string; api: Api; onDone: () => void }) {
  const [photos, setPhotos] = useState<Record<string, Shot> | null>(null);
  const [busy, setBusy] = useState<'' | 'ok' | 'missing'>('');
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<'' | 'ok' | 'missing'>('');
  const [error, setError] = useState('');
  const [newWeight, setNewWeight] = useState(false);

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
    const r = await api.call('crew.resolve', { loanId: c.loanId, outcome, ...(outcome === 'ok' && newWeight ? { newWeight: true } : {}) });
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
          {T.expected}: {c.expectedG ?? '—'} g ± {c.toleranceG}
        </span>
        {!!c.beforeG && <span class="dsub">{T.beforeWas(c.beforeG)}</span>}
        <span class="dsub">
          {triesLine(c.tries)}
        </span>
        {c.sameAsBefore && <span class="dsub">💡 {T.sameAsBefore}</span>}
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
                {T.tryN(t.attempt)} · {T.weighedOn(t.source)} {t.typedG ?? '—'} g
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
        <>
        <p class="check-how">{T.checkHow}</p>
        {!!c.newG && (
          <label class={`vr-ok new-weight${newWeight ? ' on' : ''}`}>
            <input type="checkbox" checked={newWeight} disabled={busy !== ''} onChange={(e) => setNewWeight((e.currentTarget as HTMLInputElement).checked)} />
            {T.saveNewWeight(c.newG)}
          </label>
        )}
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
        </>
      )}
      {error && (
        <p class="form-err" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

/** A page inside the dashboard. Telegram's Back goes to `back`, or to the dashboard itself. */
export type DashSub =
  | { kind: 'game'; gameId: string; back?: DashSub }
  | { kind: 'add' }
  | { kind: 'settings' }
  | { kind: 'history'; filter: HistoryFilter }
  | { kind: 'help'; q: string; tab: HelpTab }
  | { kind: 'guide'; id: GuideId; back: DashSub };

type GameFilter = 'all' | 'shelf' | 'weight' | 'missing' | 'videos' | 'out';

/** "Games Cart · B3", "Helpdesk Cupboard, Games Cart", "Shelf B3" or "No place yet" (the boxes' places, then shelf codes). */
function placeOf(g: DashGame): string {
  const places = [...new Set(g.copies.map((c) => c.location ?? '').filter(Boolean))];
  const shelf = g.shelf && g.shelf !== '?' ? g.shelf : '';
  if (places.length > 0) return shelf ? `${places.join(', ')} · ${shelf}` : places.join(', ');
  return shelf ? T.shelfIs(shelf) : T.noShelfYet;
}

/** One game in the Games list: cover, title, where it is, how many are free, and a chip only when something needs crew. */
function GameRow({ g, onOpen }: { g: DashGame; onOpen: () => void }) {
  const a = availability(g);
  const needs = gameNeeds(g);
  const hasChips = g.missing > 0 || g.checking > 0 || needs.weight;
  return (
    <li>
      <button type="button" class="grow" onClick={onOpen}>
        <Cover title={g.title} gameId={g.gameId} class="th" />
        <span class="dmain">
          <b>{g.title}</b>
          <span class="dsub">{placeOf(g)}</span>
          {hasChips && (
            <span class="grow-chips">
              {g.missing > 0 && <span class="st st-crit sm">🧩 {T.missingN(g.missing)}</span>}
              {g.checking > 0 && <span class="st st-serious sm">🛎️ {T.chipToCheck(g.checking)}</span>}
              {needs.weight && <span class="st st-warn sm">⚖️ {T.chipNotWeighed}</span>}
            </span>
          )}
        </span>
        <span class={`st ${a.free ? 'st-ok' : 'st-none'}`}>{a.text}</span>
        <span class="grow-go" aria-hidden="true">
          ›
        </span>
      </button>
    </li>
  );
}

export function DashboardScreen({
  api,
  userId,
  isIc,
  onOpenVideo,
  onOpenChat,
  sub,
  onSub,
  onReturn,
}: {
  api: Api;
  userId: string;
  /** Helpdesk IC: sees Settings. */
  isIc: boolean;
  onOpenVideo: (url: string) => void;
  /** Opens a Telegram chat link. */
  onOpenChat: (url: string) => void;
  sub: DashSub | null;
  onSub: (sub: DashSub | null) => void;
  /** Crew return an out copy for its borrower. */
  onReturn: (code: string) => void;
}) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [state, setState] = useState<'loading' | 'slow' | 'ok' | 'error' | 'forbidden'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  // Each tab keeps its own search, so a trip to Today and back doesn't lose it.
  const [gameQ, setGameQ] = useState('');
  const [memberQ, setMemberQ] = useState('');
  const [filter, setFilter] = useState<GameFilter>('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const openGame = (gameId: string) => onSub({ kind: 'game', gameId });
  const [recentKind, setRecentKind] = useState<'all' | 'borrowed' | 'returned'>('all');
  const go = (id: string, overdue = false) => {
    setOverdueOnly(overdue);
    requestAnimationFrame(() => jump(id));
  };
  const showRecent = (kind: 'borrowed' | 'returned') => {
    if (recentKind === kind) return setRecentKind('all');
    setRecentKind(kind);
    requestAnimationFrame(() => jump('d-recent'));
  };
  const lastHistory = useRef<{ key: string; data: History } | null>(null);

  const load = useCallback((): Promise<void> => {
    setRefreshing(true);
    setState((s) => (s === 'ok' ? 'ok' : 'loading'));
    return trackPhases(api.call('crew.dashboard', {}), (p) => p === 'slow' && setState((s) => (s === 'loading' ? 'slow' : s))).then((r) => {
      setRefreshing(false);
      if (r.kind === 'ok') {
        setData(r.data);
        setState('ok');
      } else setState(r.kind === 'forbidden' ? 'forbidden' : 'error');
    });
  }, [api]);
  const reload = () => void load();
  useEffect(reload, [load]);
  // Reloads by itself when something changes (see LiveScale.tsx), and keeps the scale card current.
  const [live, kickLive] = useLive(api, reload, data !== null);

  // Help needs nothing from the server, so it opens even when the dashboard can't load.
  if (sub?.kind === 'help')
    return <HelpScreen q={sub.q} tab={sub.tab} onQuery={(q) => onSub({ ...sub, q })} onTab={(tab) => onSub({ ...sub, tab })} onGuide={(id) => onSub({ kind: 'guide', id, back: sub })} />;
  const guide = sub?.kind === 'guide' ? GUIDES.find((g) => g.id === sub.id) : undefined;
  if (guide) return <GuideScreen key={guide.id} guide={guide} />;

  if (sub?.kind === 'settings' && isIc) return <SettingsScreen api={api} onOpenChat={onOpenChat} />;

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

  if (sub?.kind === 'add')
    return (
      <div class="pad dash" data-screen="dash-add">
        <h1 class="h-anton">{T.addGame}</h1>
        <AddGameForm api={api} onOpenLink={onOpenVideo} places={data.places ?? []} onAdded={reload} onClose={() => onSub(null)} />
      </div>
    );
  if (sub?.kind === 'history')
    return (
      <HistoryScreen
        api={api}
        today={data.today}
        filter={sub.filter}
        last={lastHistory}
        onFilter={(filter) => onSub({ kind: 'history', filter })}
        onOpenGame={(gameId) => onSub({ kind: 'game', gameId, back: sub })}
        hasPage={(gameId) => data.games.some((g) => g.gameId === gameId)}
      />
    );
  const opened = sub?.kind === 'game' ? data.games.find((g) => g.gameId === sub.gameId) : undefined;
  if (opened)
    return (
      <GameDetail g={opened} out={data.out} checks={data.checks} api={api} places={data.places ?? []} onOpenVideo={onOpenVideo} onChanged={load} onReturn={onReturn} />
    );

  const { counts, today } = data;
  const q = tab === 'games' ? gameQ : memberQ;
  const needle = q.trim().toLowerCase();
  const found = data.games.filter(
    (g) =>
      !needle ||
      g.title.toLowerCase().includes(needle) ||
      g.gameId.toLowerCase().includes(needle) ||
      g.copies.some((c) => c.code.toLowerCase().includes(needle) || c.shelf.toLowerCase() === needle || (c.location ?? '').toLowerCase().includes(needle)),
  );
  const filters: { key: GameFilter; label: string; icon: string; n: number }[] = [
    { key: 'all', label: T.fAll, icon: '', n: data.games.length },
    { key: 'out', label: T.fOut, icon: '📤', n: data.games.filter((g) => gameNeeds(g).out).length },
    { key: 'missing', label: T.fMissing, icon: '🧩', n: data.games.filter((g) => gameNeeds(g).missing).length },
    { key: 'weight', label: T.fNotWeighed, icon: '⚖️', n: data.games.filter((g) => gameNeeds(g).weight).length },
    { key: 'shelf', label: T.fNoShelf, icon: '📍', n: data.games.filter((g) => gameNeeds(g).shelf).length },
    { key: 'videos', label: T.fVideos, icon: '🎬', n: data.games.filter((g) => gameNeeds(g).videos).length },
  ];
  const games = found.filter((g) => filter === 'all' || gameNeeds(g)[filter]);
  // Recent: all of today, or today's borrows / returns (a return crew must check counts as a return). Older: See all.
  const todays = data.recent.filter((e) => e.at.startsWith(today));
  const recent =
    recentKind === 'all'
      ? todays
      : todays.filter((e) => (recentKind === 'borrowed' ? e.kind === 'borrowed' : e.kind !== 'borrowed'));
  const members = data.members.filter((m) => !needle || m.name.toLowerCase().includes(needle) || m.cg.toLowerCase().includes(needle));

  return (
    <div class="pad dash" data-screen="dashboard">
      <div class="dhead">
        <h1 class="h-anton">{T.dashboard}</h1>
        <span class="dhead-acts">
          <button type="button" class="btn2 sm" onClick={() => onSub({ kind: 'help', q: '', tab: 'guides' })}>
            ❓ {T.help}
          </button>
          {isIc && (
            <button type="button" class="btn2 sm gear" aria-label={T.settings} onClick={() => onSub({ kind: 'settings' })}>
              {'⚙\uFE0E'}
            </button>
          )}
          <button type="button" class="btn2 sm" aria-label={refreshing ? T.refreshing : T.refresh} onClick={reload} disabled={refreshing} aria-busy={refreshing}>
            {refreshing ? <Spin /> : '↻'}
          </button>
        </span>
      </div>
      <div class="seg" role="tablist" aria-label={T.dashboard}>
        {(['today', 'games', 'members'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'today' ? T.tabToday : t === 'games' ? T.tabGames(data.games.length) : T.tabMembers(counts.members)}
          </button>
        ))}
      </div>

      {tab === 'today' && (
        <>
          {live && <ScaleCard api={api} live={live} onAsked={kickLive} />}
          <div class="tiles">
            <Tile value={counts.out} label={T.outNow} onOpen={() => go('d-out')} />
            <Tile value={counts.overdue} label={T.overdue} tone="crit" icon="⚠️" on={overdueOnly} onOpen={() => (overdueOnly ? setOverdueOnly(false) : go('d-out', true))} />
            <Tile value={counts.checks} label={T.crewChecks} tone="serious" icon="🛎️" onOpen={() => go('d-checks')} />
            <Tile value={counts.borrowedToday} label={T.borrowedToday} on={recentKind === 'borrowed'} onOpen={() => showRecent('borrowed')} />
            <Tile value={counts.returnedToday} label={T.returnedToday} on={recentKind === 'returned'} onOpen={() => showRecent('returned')} />
            <Tile value={counts.free} label={T.onShelf(counts.copies)} onOpen={() => setTab('games')} />
          </div>

          {/* Nothing to check: one quiet line instead of a heading and an empty card. */}
          {data.checks.length === 0 ? (
            <p id="d-checks" class="dquiet">
              ✅ {T.noChecks}
            </p>
          ) : (
            <section id="d-checks">
              <h2 class="dh2">
                {T.crewChecks} <span class="cnt">{counts.checks}</span>
              </h2>
              <ul class="dlist">
                {data.checks.map((c) => (
                  <CheckCard key={c.loanId} c={c} today={today} api={api} onDone={reload} />
                ))}
              </ul>
            </section>
          )}

          {data.moments.length > 0 && (
            <section id="d-moments">
              <h2 class="dh2">
                📸 {T.momentsToApprove} <span class="cnt">{data.moments.length}</span>
              </h2>
              <ul class="dlist">
                {data.moments.map((m) => (
                  <MomentReview key={m.id} api={api} m={m} onDone={reload} />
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
                  <li key={l.loanId} class="dcard out-card">
                   <button type="button" class="out-open tap" onClick={() => openGame(l.gameId)}>
                    <Cover title={l.title} gameId={l.gameId} class="th" />
                    <div class="dmain">
                      <b>
                        {l.title} <span class="mono">{l.code}</span>
                      </b>
                      <span class="dsub">
                        {l.name}
                        {l.cg && ` · ${l.cg}`} · {T.since(when(l.borrowedAt, today))}
                      </span>
                      {l.beforeOff && (
                        <span class="grow-chips">
                          <span class="st st-serious sm">⚖️ {T.beforeOff}</span>
                        </span>
                      )}
                    </div>
                    <DueChip loan={l} />
                    <span class="sr">{T.detailsSuffix}</span>
                   </button>
                   {l.onTelegram && <MessageBorrower loan={l} api={api} onOpenChat={onOpenChat} />}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section id="d-recent">
            <h2 class="dh2">
              {T.recent}
              <button type="button" class="linkbtn" onClick={() => onSub({ kind: 'history', filter: ALL_HISTORY })}>
                {T.seeAll}
              </button>
            </h2>
            <div class="fchips" role="group" aria-label={T.filterRecent}>
              {(
                [
                  { key: 'all', label: T.recentAll, n: null },
                  { key: 'borrowed', label: T.recentBorrowed, n: counts.borrowedToday },
                  { key: 'returned', label: T.recentReturned, n: counts.returnedToday },
                ] as const
              ).map((f) => (
                <button key={f.key} type="button" class="chipbtn" aria-pressed={recentKind === f.key} onClick={() => setRecentKind(f.key)}>
                  {f.label}
                  {f.n !== null && <span class="chipbtn-n"> {f.n}</span>}
                </button>
              ))}
            </div>
            {recent.length === 0 ? (
              <p class="dempty">{recentKind === 'borrowed' ? T.noBorrowedToday : recentKind === 'returned' ? T.noReturnedToday : T.noActivityToday}</p>
            ) : (
              <ol class="feed">
                {recent.map((e, i) => (
                  <li key={i}>
                   <button type="button" class="frow tap" onClick={() => openGame(e.gameId)}>
                    <span class="fdot" aria-hidden="true">
                      {e.kind === 'borrowed' ? '📤' : e.kind === 'returned' ? '📥' : '🛎️'}
                    </span>
                    <span class="ftext">
                      <b>{e.name}</b> {e.kind === 'borrowed' ? T.evBorrowed : e.kind === 'returned' ? T.evReturned : T.evFlagged} <b>{e.title}</b>
                    </span>
                    <span class="dwhen">{when(e.at, today)}</span>
                    <span class="sr">{T.detailsSuffix}</span>
                   </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}

      {tab !== 'today' && (
        <div class="searchrow">
          <input
            class="search"
            type="search"
            value={q}
            placeholder={tab === 'games' ? T.searchGames : T.searchMembers}
            aria-label={tab === 'games' ? T.searchGames : T.searchMembers}
            onInput={(e) => (tab === 'games' ? setGameQ : setMemberQ)((e.currentTarget as HTMLInputElement).value)}
          />
          {tab === 'games' && (
            <button type="button" class="btn2 sm" aria-label={T.addGame} onClick={() => onSub({ kind: 'add' })}>
              ➕ {T.addShort}
            </button>
          )}
        </div>
      )}

      {tab === 'games' && (
        <>
          <div class="fchips" role="group" aria-label={T.filterGames}>
            {filters
              .filter((f) => f.key === 'all' || f.n > 0 || f.key === filter)
              .map((f) => (
                <button key={f.key} type="button" class="chipbtn" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                  {f.icon && <span aria-hidden="true">{f.icon} </span>}
                  {f.label} <span class="chipbtn-n">{f.n}</span>
                </button>
              ))}
          </div>
          {games.length === 0 ? (
            <div class="dempty">
              <p>{T.noGamesMatch}</p>
              <button
                type="button"
                class="linkbtn"
                onClick={() => {
                  setGameQ('');
                  setFilter('all');
                }}
              >
                {T.clearSearch}
              </button>
            </div>
          ) : (
            <ul class="glist">
              {games.map((g) => (
                <GameRow key={g.gameId} g={g} onOpen={() => openGame(g.gameId)} />
              ))}
            </ul>
          )}
        </>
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
                    {m.open > 0 && <span class="st sm">📤 {T.outN(m.open)}</span>}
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

/** "Typed: 901 g, 902 g" when every try was weighed the same way; "Scale 100 g, Typed 104 g" when they differ. */
function triesLine(tries: { typedG: number | null; source: 'typed' | 'scale' | 'scale-off' }[]): string {
  if (tries.length === 0) return `${T.typed}: —`;
  const grams = (g: number | null) => `${g ?? '—'} g`;
  const one = tries.every((t) => t.source === tries[0]!.source);
  return one ? `${T.weighedOn(tries[0]!.source)}: ${tries.map((t) => grams(t.typedG)).join(', ')}` : tries.map((t) => `${T.weighedOn(t.source)} ${grams(t.typedG)}`).join(', ');
}
