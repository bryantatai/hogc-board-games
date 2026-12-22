// My games (home), Find (search, moods, cover grid) and Where is it (shelf), with the bottom tab bar
// (SPEC 0a: My games · [Scan] · Find). Ported from the member prototype's home / find / results / spot screens.
import type { BrowseGame, MyLoan } from '../../../shared/api.ts';
import { maxPlayers, minMinutes, type Feature } from '../../../shared/browse.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Cover } from '../components/Cover.tsx';
import { Icon } from '../components/Shell.tsx';
import { ScanPicture } from '../components/ScanPicture.tsx';
import { VideoButton } from '../components/VideoButton.tsx';
import { VideoClip } from '../components/VideoClip.tsx';
import { dayLabel } from '../../../shared/messages.ts';
import { hasShelf } from '../../../shared/places.ts';
import { todaySgt } from './BagAndDue.tsx';
import { MOODS, T, minutesText, playersText } from '../copy.ts';

export const MOOD_ORDER = ['fast', 'party', 'brainy', 'liars', 'talk', 'mystery'] as const;

export function TabBar({
  active,
  badge,
  canScan,
  onMine,
  onScan,
  onFind,
}: {
  active: 'mine' | 'find' | null;
  badge: number;
  canScan: boolean;
  onMine: () => void;
  onScan: () => void;
  onFind: () => void;
}) {
  return (
    <nav class="tabbar" aria-label={T.tabsLabel}>
      <button type="button" class="tab" aria-current={active === 'mine' ? 'page' : undefined} onClick={onMine}>
        <span class="ti">
          <Icon.bag />
          {badge > 0 && <span class="badge">{badge}</span>}
        </span>
        <span class="tl">{T.myGames}</span>
      </button>
      {canScan && (
        <button type="button" class="tab-scan" aria-label={T.scan} onClick={onScan}>
          <Icon.scan />
        </button>
      )}
      <button type="button" class="tab" aria-current={active === 'find' ? 'page' : undefined} onClick={onFind}>
        <span class="ti">
          <Icon.search />
        </span>
        <span class="tl">{T.find}</span>
      </button>
    </nav>
  );
}

function DueChip({ overdueDays, dueOn }: { overdueDays: number; dueOn?: string }) {
  if (overdueDays === 0 && dueOn && dueOn > todaySgt()) {
    return (
      <span class="st st-warn">
        <span aria-hidden="true">📅</span>
        {T.dueBy(dayLabel(dueOn))}
      </span>
    );
  }
  return overdueDays > 0 ? (
    <span class="st st-crit">
      <span aria-hidden="true">⚠️</span>
      {T.overdueDays(overdueDays)}
    </span>
  ) : (
    <span class="st st-warn">
      <span aria-hidden="true">🌙</span>
      {T.endOfDay}
    </span>
  );
}

export function MyGamesScreen({
  mine,
  popular,
  loading,
  canScan,
  onReturn,
  onDashboard,
  onOpenVideo,
  onMoment,
  onOpenGame,
}: {
  mine: MyLoan[];
  popular: BrowseGame[];
  loading: boolean;
  canScan: boolean;
  onReturn: (loan: MyLoan) => void;
  onDashboard?: () => void;
  onOpenVideo: (url: string) => void;
  onMoment: (loan: MyLoan) => void;
  /** Tap the cover or name: the game's page (where it lives, videos). */
  onOpenGame?: (gameId: string) => void;
}) {
  const fan = popular.slice(0, 2);
  return (
    <div class="home" data-screen="home">
      <section class="hero">
        <span class="logo" role="img" aria-label="Heart of God Church" />
        <h1 class="hero-h">
          <span>{T.libraryLine1}</span>{' '}
          <span>{T.libraryLine2}</span>
        </h1>
        <div class="hero-fan" aria-hidden="true">
          {fan.map((g) => (
            <Cover key={g.gameId} title={g.title} gameId={g.gameId} />
          ))}
        </div>
      </section>
      <div class="pad home-body">
        {mine.map((l) => (
          <article key={l.loanId} class="mycard">
            <button type="button" class="my-top" onClick={() => onOpenGame?.(l.gameId)} disabled={!onOpenGame}>
              <Cover title={l.title} gameId={l.gameId} class="my-cv" />
              <div class="my-info">
                <b>
                  {l.title} <span class="mono">{l.code}</span>
                </b>
                {l.checking ? (
                  <span class="st st-serious">
                    <span aria-hidden="true">🛎️</span>
                    {T.crewChecking}
                  </span>
                ) : (
                  <DueChip overdueDays={l.overdueDays} dueOn={l.dueOn} />
                )}
              </div>
              {onOpenGame && (
                <span class="my-go" aria-hidden="true">
                  ›
                </span>
              )}
              {onOpenGame && <span class="sr">{T.detailsSuffix}</span>}
            </button>
            {l.checking ? (
              <p class="hint left">{T.crewCheckingHint}</p>
            ) : (
              <>
                <div class="my-acts">
                  {l.howto && <VideoButton video={l.howto} label={T.howToPlay} onOpen={onOpenVideo} />}
                  <button type="button" class="vbtn" onClick={() => onMoment(l)}>
                    <span class="vplay cam" aria-hidden="true">
                      📸
                    </span>
                    {T.shareMoment}
                  </button>
                </div>
                <button type="button" class="btn" onClick={() => onReturn(l)}>
                  <Icon.ret />
                  {T.returnTitle}
                </button>
              </>
            )}
          </article>
        ))}
        {/* Shown at once (not after the server answers): scanning is the next step either way. */}
        {mine.length === 0 && (
          <div class="verdict home-empty">
            <ScanPicture />
            <h2>{T.homeTitle}</h2>
            <p class="hint">{canScan ? T.homeHintCamera : T.homeHintNoScanner}</p>
            {loading && (
              <p class="checking" role="status">
                <span class="spin-sm" aria-hidden="true" /> {T.checkingGames}
              </p>
            )}
          </div>
        )}
        {onDashboard && (
          <button type="button" class="btn2" onClick={onDashboard}>
            📊 {T.crewDashboard}
          </button>
        )}
      </div>
    </div>
  );
}

export function Availability({ g }: { g: BrowseGame }) {
  return g.free > 0 ? (
    <span class="status in sm">
      <span class="ck">
        <Icon.check />
      </span>
      {T.available(g.free, g.total)}
    </span>
  ) : (
    <span class="status out sm">⏳ {T.out}</span>
  );
}

function GameCard({ g, onOpen }: { g: BrowseGame; onOpen: (g: BrowseGame) => void }) {
  const mood = MOODS[g.mood];
  const players = playersText(g.players);
  const minutes = minutesText(g.minutes);
  return (
    <li>
      <button type="button" class="gcard" onClick={() => onOpen(g)} aria-label={`${g.title}, ${g.free > 0 ? T.available(g.free, g.total) : T.out}`}>
        <span class="gc-cv">
          <Cover title={g.title} gameId={g.gameId} />
          <Availability g={g} />
        </span>
        <span class="gc-meta">
          {players && <span>👥 {players}</span>}
          {minutes && <span>⏱ {minutes}</span>}
          {mood && (
            <span class="gc-mood" aria-hidden="true">
              {mood.emoji}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

function FeatureCard({ g, badge, onOpen }: { g: BrowseGame; badge: string; onOpen: (g: BrowseGame) => void }) {
  const players = playersText(g.players);
  const minutes = minutesText(g.minutes);
  const mood = MOODS[g.mood];
  return (
    <li class={`feat m-${g.mood || 'none'}`}>
      <button type="button" class="feat-b" onClick={() => onOpen(g)}>
        <span class="feat-badge">{badge}</span>
        <span class="feat-cv">
          <Cover title={g.title} gameId={g.gameId} />
        </span>
        <span class="feat-t">{g.title}</span>
        {g.pitch && <span class="feat-p">{g.pitch}</span>}
        <span class="feat-meta">
          {players && <span>👥 {players}</span>}
          {minutes && <span>⏱ {minutes}</span>}
          {mood && (
            <span>
              {mood.emoji} {mood.label}
            </span>
          )}
        </span>
        <Availability g={g} />
      </button>
    </li>
  );
}

function badgeFor(f: Feature, g: BrowseGame): string {
  switch (f.kind) {
    case 'pick':
      return `⭐ ${T.crewPick}`;
    case 'top':
      return `🔥 ${T.mostBorrowed(f.rank ?? 1)}`;
    case 'gem':
      return `💎 ${T.hiddenGem}`;
    case 'new':
      return `🆕 ${T.newArrival}`;
    case 'quick':
      return `⚡ ${T.quickOne}`;
    case 'mood':
      return `${MOODS[g.mood]?.emoji ?? '🎲'} ${T.somethingDifferent}`;
  }
}

export const AUTO_MS = 5000;
const IDLE_AFTER_TOUCH_MS = 8000;

/** Featured: rolls to the next card every few seconds; touching it pauses; still when the phone asks for less motion. */
function FeaturedCarousel({ items, onOpen }: { items: { f: Feature; g: BrowseGame }[]; onOpen: (g: BrowseGame) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);
  const pausedUntil = useRef(0);
  const cards = () => [...(list.current?.children ?? [])] as HTMLElement[];
  const goTo = (i: number, smooth = true) => {
    const ul = list.current;
    const all = cards();
    if (!ul || !all[i] || !all[0]) return;
    ul.scrollTo({ left: all[i]!.offsetLeft - all[0].offsetLeft, behavior: smooth ? 'smooth' : 'auto' });
  };
  const onScroll = () => {
    const ul = list.current;
    const all = cards();
    if (!ul || !all[0]) return;
    let best = 0;
    all.forEach((c, i) => {
      if (Math.abs(c.offsetLeft - all[0]!.offsetLeft - ul.scrollLeft) < Math.abs(all[best]!.offsetLeft - all[0]!.offsetLeft - ul.scrollLeft)) best = i;
    });
    setActive(best);
  };
  const pause = () => (pausedUntil.current = Date.now() + IDLE_AFTER_TOUCH_MS);
  useEffect(() => {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (calm || items.length < 2) return;
    const t = setInterval(() => {
      if (document.hidden || Date.now() < pausedUntil.current) return;
      setActive((a) => {
        const next = (a + 1) % items.length;
        goTo(next);
        return next;
      });
    }, AUTO_MS);
    return () => clearInterval(t);
  }, [items.length]);
  return (
    <>
      <ul class="feats" ref={list} onScroll={onScroll} onPointerDown={pause} onTouchStart={pause} onFocusCapture={pause}>
        {items.map(({ f, g }) => (
          <FeatureCard key={g.gameId} g={g} badge={badgeFor(f, g)} onOpen={onOpen} />
        ))}
      </ul>
      <div class="dots" role="group" aria-label={T.featured}>
        {items.map(({ g }, i) => (
          <button
            key={g.gameId}
            type="button"
            class={`dot${i === active ? ' on' : ''}`}
            aria-label={T.showCard(i + 1, g.title)}
            aria-current={i === active ? 'true' : undefined}
            onClick={() => {
              pause();
              setActive(i);
              goTo(i);
            }}
          />
        ))}
      </div>
    </>
  );
}

function Shelf({ title, games, onOpen }: { title: string; games: BrowseGame[]; onOpen: (g: BrowseGame) => void }) {
  if (games.length === 0) return null;
  return (
    <section class="shelfrow" aria-label={title}>
      <h2 class="row-h">{title}</h2>
      <ul class="hscroll">
        {games.map((g) => (
          <li key={g.gameId}>
            <button type="button" class="mini" onClick={() => onOpen(g)} aria-label={`${g.title}, ${g.free > 0 ? T.available(g.free, g.total) : T.out}`}>
              <Cover title={g.title} gameId={g.gameId} />
              <span class={`mini-dot${g.free > 0 ? ' in' : ''}`} aria-hidden="true" />
              <span class="mini-t">{g.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FindScreen({
  games,
  featured,
  loading,
  q,
  mood,
  onQuery,
  onMood,
  onOpen,
}: {
  games: BrowseGame[];
  featured: Feature[];
  loading: boolean;
  q: string;
  mood: string | null;
  onQuery: (q: string) => void;
  onMood: (m: string | null) => void;
  onOpen: (g: BrowseGame) => void;
}) {
  const needle = q.trim().toLowerCase();
  const shown = games.filter((g) => (!mood || g.mood === mood) && (!needle || g.title.toLowerCase().includes(needle)));
  const count = (m: string) => games.filter((g) => g.mood === m).length;
  const picked = mood ? MOODS[mood] : null;
  const browsing = !mood && !needle;
  const feats = featured
    .map((f) => ({ f, g: games.find((x) => x.gameId === f.gameId) }))
    .filter((x): x is { f: Feature; g: BrowseGame } => !!x.g);
  const quick = games.filter((g) => minMinutes(g.minutes) <= 15).slice(0, 10);
  const big = games.filter((g) => maxPlayers(g.players) >= 6).slice(0, 10);
  return (
    <div class="find" data-screen="find">
      <div class="find-bar">
        <span class="logo" role="img" aria-label="Heart of God Church" />
        <label class="searchpill">
          <Icon.search />
          <input
            type="search"
            value={q}
            placeholder={T.searchPlaceholder}
            aria-label={T.searchGames}
            onInput={(e) => onQuery((e.currentTarget as HTMLInputElement).value)}
          />
        </label>
      </div>
      <div class="pad">
        {browsing && feats.length > 0 && (
          <section aria-label={T.featured}>
            <h2 class="row-h feat-h">
              ✨ {T.featuredToday} <span class="pop">{T.swipeHint} →</span>
            </h2>
            <FeaturedCarousel items={feats} onOpen={onOpen} />
          </section>
        )}
        {browsing && (
          <ul class="moods" aria-label={T.moods}>
            {MOOD_ORDER.map((m) => (
              <li key={m}>
                <button type="button" class={`mood m-${m}`} onClick={() => onMood(m)}>
                  <span class="mi" aria-hidden="true">
                    {MOODS[m]!.emoji}
                  </span>
                  <span class="mn">{count(m)}</span>
                  <b>{MOODS[m]!.label}</b>
                </button>
              </li>
            ))}
          </ul>
        )}
        {browsing && <Shelf title={`⚡ ${T.quickGames}`} games={quick} onOpen={onOpen} />}
        {browsing && <Shelf title={`👥 ${T.bigGroups}`} games={big} onOpen={onOpen} />}
        <div class="find-head">
          {picked ? (
            <h2 class="h-anton">
              <span aria-hidden="true">{picked.emoji}</span> {picked.label} <span class="cnt">{shown.length}</span>
            </h2>
          ) : (
            <h2 class="find-count">🎲 {needle ? T.results(shown.length) : T.allGames(games.length)}</h2>
          )}
          <span class="pop">🔥 {T.popularFirst}</span>
        </div>
        {loading && games.length === 0 ? (
          <ul class="ggrid">
            {[0, 1, 2, 3].map((i) => (
              <li key={i}>
                <span class="sk sk-gcard" />
              </li>
            ))}
          </ul>
        ) : shown.length === 0 ? (
          <p class="dempty">{T.noResults}</p>
        ) : (
          <ul class="ggrid">
            {shown.map((g) => (
              <GameCard key={g.gameId} g={g} onOpen={onOpen} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function SpotScreen({ g, onOpenVideo }: { g: BrowseGame; onOpenVideo: (url: string) => void }) {
  const players = playersText(g.players);
  const minutes = minutesText(g.minutes);
  return (
    <div class="pad" data-screen="spot">
      <div class="spot-top">
        <Cover title={g.title} gameId={g.gameId} class="spot-cv" />
        <div class="spot-info">
          <h1 class={`g-title${g.title.length > 11 ? ' long' : ''}`}>{g.title}</h1>
          <Availability g={g} />
          <span class="spot-facts">
            {players && <span>👥 {players}</span>}
            {minutes && <span>⏱ {minutes}</span>}
          </span>
        </div>
      </div>
      {g.pitch && <p class="spot-pitch">“{g.pitch}”</p>}
      <section class="shelfcard" aria-label={T.whereIsIt}>
        <span class="sc-pin">
          <Icon.pin />
        </span>
        {/* The place ("Games Cart") takes the word "Shelf"'s spot; the shelf code shows only when there is one. */}
        <span class={`sc-l${g.location ? ' sc-place' : ''}`}>{g.location || T.shelf}</span>
        {(hasShelf(g.shelf) || !g.location) && <b class="sc-code">{hasShelf(g.shelf) ? g.shelf : '?'}</b>}
      </section>
      {!hasShelf(g.shelf) && !g.location && <p class="hint left">{T.shelfUnknown}</p>}
      {g.hook && <VideoClip video={g.hook} onOpen={onOpenVideo} />}
      {g.howto && (
        <div class="row">
          <VideoButton video={g.howto} label={T.howToPlay} onOpen={onOpenVideo} />
        </div>
      )}
    </div>
  );
}
