// Crew dashboard, live: every few seconds it asks the backend for the scale and a "something changed" stamp.
//  - The stamp moves on after any borrow, return or edit: the dashboard reloads then, not on a fixed timer.
//  - Not while someone is typing (it waits until they leave the field), not while the app is in the background
//    (it checks at once when they come back), and a full reload every 5 minutes anyway (backstop).
//  - The scale card shows what's on the plate and lets crew zero the scale from here.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { LiveView } from '../../../shared/api.ts';
import type { Api } from '../api.ts';
import { T } from '../copy.ts';

export const LIVE_MS = 5_000;
/** While a zero is on its way, ask more often so crew see it land. */
const LIVE_FAST_MS = 2_000;
export const BACKSTOP_MS = 5 * 60_000;

const typing = () => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
};

/** Polls crew.live while the dashboard is open and visible; calls reload() when something changed. */
export function useLive(api: Api, reload: () => void, ready: boolean): [LiveView | null, () => void] {
  const [live, setLive] = useState<LiveView | null>(null);
  const seen = useRef<string | null>(null);
  const pending = useRef(false);
  const loadedAt = useRef(Date.now());
  const fast = useRef(false);
  const kick = useRef<() => void>(() => undefined);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  useEffect(() => {
    if (!ready) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    const doReload = () => {
      pending.current = false;
      loadedAt.current = Date.now();
      reloadRef.current();
    };
    const maybeReload = () => {
      if (typing()) pending.current = true;
      else doReload();
    };
    const tick = () => {
      clearTimeout(timer);
      if (stopped || document.visibilityState === 'hidden' || inFlight) return;
      inFlight = true;
      void api.call('crew.live', {}).then((r) => {
        inFlight = false;
        if (stopped) return;
        if (r.kind === 'ok') {
          setLive(r.data);
          fast.current = r.data.zero?.state === 'waiting';
          if (seen.current !== null && r.data.changed !== seen.current) maybeReload();
          else if (Date.now() - loadedAt.current > BACKSTOP_MS) maybeReload();
          seen.current = r.data.changed;
        }
        timer = setTimeout(tick, fast.current ? LIVE_FAST_MS : LIVE_MS);
      });
    };
    kick.current = () => {
      fast.current = true;
      tick();
    };
    const onVisible = () => document.visibilityState === 'visible' && tick();
    // Someone finished typing: catch up on a reload we held back for them.
    const onBlur = () => setTimeout(() => pending.current && !typing() && doReload(), 0);
    document.addEventListener('visibilitychange', onVisible);
    document.addEventListener('focusout', onBlur);
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      document.removeEventListener('focusout', onBlur);
    };
  }, [api, ready]);

  return [live, () => kick.current()];
}

/** The scale at the Helpdesk: what's on it, and a two-tap Zero (the first tap asks "Plate empty?"). */
export function ScaleCard({ api, live, onAsked }: { api: Api; live: LiveView; onAsked: () => void }) {
  const [arm, setArm] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!arm) return;
    const t = setTimeout(() => setArm(false), 4000);
    return () => clearTimeout(t);
  }, [arm]);

  const s = live.scale;
  if (s.seenSecondsAgo === null && !s.inUse) return null; // no scale set up
  const zero = live.zero && live.zero.id === asked ? live.zero : null;
  const label = s.state === 'off' ? T.scaleStateOff : s.state === 'tare' ? T.scaleStateTare : s.state === 'placed' ? T.scaleStatePlaced : T.scaleStateEmpty;
  const tone = s.state === 'off' || s.state === 'tare' ? 'bad' : 'ok';
  const grams = s.state === 'placed' && s.grams !== null ? `${Math.round(s.grams)} g` : s.state === 'empty' ? '0 g' : '–';
  const zeroing = asked !== null && (zero === null || zero.state === 'waiting');

  const onZero = () => {
    setErr('');
    if (!arm) return setArm(true);
    setArm(false);
    void api.call('crew.scaleZero', {}).then((r) => {
      if (r.kind === 'ok') {
        setAsked(r.data.id);
        onAsked();
      } else setErr(r.message || T.unreachableHint);
    });
  };

  // One slim row; a line under it only when there is something to say (a zero, a problem).
  const note =
    err ||
    (zero?.state === 'done'
      ? T.zeroed
      : zero?.state === 'failed'
        ? T.zeroFailed
        : s.state === 'tare'
          ? T.scaleNeedsZero
          : s.state === 'off'
            ? `${T.scaleOffSince(s.seenSecondsAgo)} ${T.scaleOffFix}`
            : s.weakSignal
              ? T.scaleWeak
              : '');
  return (
    <section class={`scard ${tone}`} aria-label={T.scaleTitle}>
      <div class="scard-row">
        <span class="scard-t">⚖️ {T.scaleTitle}</span>
        <span class="scard-w" aria-live="polite">
          {grams}
        </span>
        <span class={`chip scard-st ${tone}`}>
          {tone === 'bad' ? '⚠️ ' : ''}
          {label}
        </span>
        <button type="button" class={`btn2 sm scard-zero${arm || s.state === 'tare' ? ' go' : ''}`} disabled={s.state === 'off' || zeroing} aria-busy={zeroing} onClick={onZero}>
          {zeroing ? T.zeroing : arm ? T.zeroConfirm : T.zeroShort}
        </button>
      </div>
      <p class="scard-msg" role="status">
        {note}
      </p>
      {s.state === 'off' && <p class="scard-msg">{T.scaleOffMore}</p>}
    </section>
  );
}
