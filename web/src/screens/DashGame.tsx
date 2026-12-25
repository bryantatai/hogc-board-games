// Crew: one game's page, opened from the Games list or a Today row (Telegram's Back returns to where you were).
// Copies first: where each box is, its location, shelf and weight with one Save, and plain buttons to take a box out of use
// or bring it back. Videos and the box photo follow. Status always carries an icon and a word, never colour alone.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { DashCheck, DashGame, DashLoan } from '../../../shared/dashboard.ts';
import type { Api } from '../api.ts';
import { Cover } from '../components/Cover.tsx';
import { BoxPhotoButtons, PlacePicks, StickersButton } from './AddGame.tsx';
import { T } from '../copy.ts';

type Copy = DashGame['copies'][number];

const Spin = () => <span class="spin-sm" aria-hidden="true" />;

const noShelf = (c: Copy) => !c.shelf || c.shelf === '?';
/** Members can't find it: no location ("Games Cart") and no shelf code. A location alone is enough. */
const noPlace = (c: Copy) => noShelf(c) && !c.location;

/** What a game still needs from crew (the Games filters and the row chips read this). */
export function gameNeeds(g: DashGame): { shelf: boolean; weight: boolean; missing: boolean; videos: boolean; out: boolean } {
  return {
    shelf: g.copies.some((c) => c.status !== 'Inactive' && noPlace(c)),
    weight: g.copies.some((c) => c.status === 'Active' && !c.weightG),
    missing: g.missing > 0,
    videos: (!!g.hookUrl && !g.hookOk) || (!!g.howtoUrl && !g.howtoOk),
    out: g.out > 0,
  };
}

/** "2 of 3 free", or why there is none. */
export function availability(g: DashGame): { free: boolean; text: string } {
  if (g.free > 0) return { free: true, text: T.freeOf(g.free, g.total) };
  return { free: false, text: g.total > 0 && g.out === g.total ? T.allOut : T.noneFree };
}

function CopyState({ c, loan, checking }: { c: Copy; loan?: DashLoan; checking: boolean }) {
  if (c.status === 'Missing') return <span class="st st-crit">🧩 {T.stMissing}</span>;
  if (c.status === 'Inactive') return <span class="st">🚫 {T.stNotInUse}</span>;
  if (c.out) return <span class="st st-warn">📤 {loan ? T.outWithName(loan.name, loan.cg) : T.stOut}</span>;
  if (checking) return <span class="st st-serious">🛎️ {T.stChecking}</span>;
  return <span class="st st-ok">✅ {T.stOnShelf}</span>;
}

/** One box: location, shelf and weight share one Save; status changes are their own buttons and ask why. */
function CopyCard({
  c,
  loan,
  checking,
  api,
  places,
  onChanged,
  onReturn,
}: {
  c: Copy;
  loan?: DashLoan;
  checking: boolean;
  api: Api;
  /** Places to tap (Settings `locations` and places already used). */
  places: string[];
  onChanged: () => Promise<void>;
  onReturn: (code: string) => void;
}) {
  // A draft is what the crew person typed; null means "show what the Sheet has".
  const [shelf, setShelf] = useState<string | null>(null);
  const [loc, setLoc] = useState<string | null>(null);
  const [weight, setWeight] = useState<string | null>(null);
  const [busy, setBusy] = useState<'' | 'save' | 'status'>('');
  const [ask, setAsk] = useState<'' | 'Missing' | 'Inactive'>('');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const curShelf = noShelf(c) ? '' : c.shelf;
  const shelfV = shelf ?? curShelf;
  const weightV = weight ?? (c.weightG ? String(c.weightG) : '');
  const shelfDirty = shelfV.trim() !== '' && shelfV.trim() !== curShelf;
  // `?? ''`: a backend from before the location column sends none (the web app can go live first).
  const curLoc = c.location ?? '';
  const locV = loc ?? curLoc;
  // Location may be cleared (blank = not set); spaces count the way the server cleans them.
  const locDirty = locV.replace(/\s+/g, ' ').trim() !== curLoc;
  const weightDirty = Number(weightV) > 0 && Number(weightV) !== c.weightG;
  const dirty = shelfDirty || locDirty || weightDirty;

  const save = async () => {
    if (!dirty || busy) return;
    setBusy('save');
    setMsg(null);
    const errors: string[] = [];
    if (shelfDirty) {
      const r = await api.call('crew.shelf', { code: c.code, shelf: shelfV });
      if (r.kind !== 'ok') errors.push(`${T.shelfLabel}: ${r.message || T.unreachableHint}`);
    }
    if (locDirty) {
      const r = await api.call('crew.location', { code: c.code, location: locV });
      if (r.kind !== 'ok') errors.push(`${T.locationLabel}: ${r.message || T.unreachableHint}`);
    }
    if (weightDirty) {
      const r = await api.call('crew.weight', { code: c.code, weightG: Number(weightV) });
      if (r.kind !== 'ok') errors.push(`${T.fWeight}: ${r.message || T.unreachableHint}`);
    }
    await onChanged();
    setBusy('');
    if (errors.length > 0) return setMsg({ ok: false, text: errors.join(' ') });
    setShelf(null);
    setLoc(null);
    setWeight(null);
    setMsg({ ok: true, text: T.saved });
  };

  const change = async (to: 'Active' | 'Inactive' | 'Missing' | 'found', why = '') => {
    setBusy('status');
    setMsg(null);
    const r = to === 'found' ? await api.call('crew.restore', { code: c.code }) : await api.call('crew.status', { code: c.code, status: to, reason: why });
    if (r.kind === 'ok') {
      await onChanged();
      setAsk('');
      setReason('');
      setMsg({ ok: true, text: T.saved });
    } else setMsg({ ok: false, text: r.message || T.unreachableHint });
    setBusy('');
  };

  const edit = (set: (v: string) => void, v: string) => {
    setMsg(null);
    set(v);
  };
  const reasons = ask === 'Missing' ? T.reasonsMissing : T.reasonsNotInUse;

  return (
    <li class="cc" data-copy={c.code}>
      <div class="cc-head">
        <h3 class="cc-code">{c.code}</h3>
        <CopyState c={c} loan={loan} checking={checking} />
      </div>
      {c.status !== 'Active' && c.reason && <p class="cc-note">{c.reason}</p>}
      {c.status === 'Active' && !c.weightG && <p class="cc-note warn">⚖️ {T.notWeighedHint}</p>}

      {!!c.memberG && c.memberG !== c.weightG && <p class="cc-note">⚖️ {T.memberWeighed(c.memberG)}</p>}

      <div class="cc-fields">
        <label class={`cf cf-wide${locDirty ? ' edited' : ''}`}>
          <span>{T.locationLabel}</span>
          <input
            value={locV}
            maxLength={40}
            placeholder={T.locationPlaceholder}
            autocomplete="off"
            onInput={(e) => edit(setLoc, (e.currentTarget as HTMLInputElement).value)}
            onKeyDown={(e) => e.key === 'Enter' && void save()}
          />
        </label>
        <PlacePicks places={places} value={locV} onPick={(p) => edit(setLoc, p)} />
        <label class={`cf${shelfDirty ? ' edited' : ''}`}>
          <span>{T.shelfLabel}</span>
          <input
            value={shelfV}
            maxLength={6}
            placeholder={T.shelfPlaceholder}
            autocapitalize="characters"
            autocomplete="off"
            onInput={(e) => edit(setShelf, (e.currentTarget as HTMLInputElement).value.toUpperCase())}
            onKeyDown={(e) => e.key === 'Enter' && void save()}
          />
        </label>
        <label class={`cf${weightDirty ? ' edited' : ''}`}>
          <span>{T.fWeight}</span>
          <input
            value={weightV}
            inputMode="numeric"
            maxLength={5}
            placeholder={T.weightPlaceholder}
            autocomplete="off"
            onInput={(e) => edit(setWeight, (e.currentTarget as HTMLInputElement).value.replace(/\D/g, ''))}
            onKeyDown={(e) => e.key === 'Enter' && void save()}
          />
        </label>
        <button
          type="button"
          class="btn2 sm cc-scale"
          disabled={busy !== ''}
          onClick={() => {
            // Weigh this box on the connected scale: fills the weight in; Save still writes it.
            setMsg(null);
            void api.call('crew.scale', {}).then((r) => {
              if (r.kind === 'ok' && r.data.state === 'placed' && r.data.grams !== null && r.data.grams > 0) edit(setWeight, String(Math.round(r.data.grams)));
              else if (r.kind !== 'ok') setMsg({ ok: false, text: r.message || T.unreachableHint });
              else setMsg({ ok: false, text: r.data.state === 'off' ? T.scaleIsOff : r.data.state === 'tare' ? T.scaleNeedsZero : T.scaleIsEmpty });
            });
          }}
        >
          ⚖️ {T.readScale}
        </button>
        <button type="button" class={`btn2 sm cc-save${dirty ? ' go' : ''}`} disabled={!dirty || busy !== ''} aria-busy={busy === 'save'} onClick={() => void save()}>
          {busy === 'save' ? <Spin /> : null} {busy === 'save' ? T.saving : T.save}
        </button>
      </div>

      {ask ? (
        <div class="cc-ask">
          <label class="cf">
            <span>{ask === 'Missing' ? T.whyMissing : T.whyNotInUse}</span>
            <input value={reason} maxLength={120} placeholder={T.reasonPlaceholder} onInput={(e) => setReason((e.currentTarget as HTMLInputElement).value)} />
          </label>
          <div class="cc-chips">
            {reasons.map((r) => (
              <button key={r} type="button" class="chipbtn" aria-pressed={reason === r} onClick={() => setReason(r)}>
                {r}
              </button>
            ))}
          </div>
          <div class="cc-acts">
            <button type="button" class="btn2 sm" disabled={busy !== ''} onClick={() => setAsk('')}>
              {T.cancel}
            </button>
            <button type="button" class="btn2 sm bad" disabled={busy !== '' || reason.trim() === ''} aria-busy={busy === 'status'} onClick={() => void change(ask, reason)}>
              {busy === 'status' ? <Spin /> : ask === 'Missing' ? '🧩' : '🚫'} {busy === 'status' ? T.saving : ask === 'Missing' ? T.markMissing : T.takeOutOfUse}
            </button>
          </div>
        </div>
      ) : c.out ? (
        <>
          <p class="cc-note">{T.outStatusHint}</p>
          <div class="cc-acts">
            {/* Crew return it for the member: the same weigh-and-photo return as scanning the sticker. */}
            <button type="button" class="btn2 sm go" disabled={busy !== ''} onClick={() => onReturn(c.code)}>
              ↩️ {loan ? T.returnFor(loan.name) : T.returnForThem}
            </button>
          </div>
        </>
      ) : (
        <div class="cc-acts">
          {c.status === 'Active' && (
            <>
              <button type="button" class="btn2 sm" disabled={busy !== ''} onClick={() => setAsk('Missing')}>
                🧩 {T.markMissing}
              </button>
              <button type="button" class="btn2 sm" disabled={busy !== ''} onClick={() => setAsk('Inactive')}>
                🚫 {T.takeOutOfUse}
              </button>
            </>
          )}
          {c.status === 'Missing' && (
            <button type="button" class="btn2 sm good" disabled={busy !== ''} aria-busy={busy === 'status'} onClick={() => void change('found')}>
              {busy === 'status' ? <Spin /> : '🔎'} {busy === 'status' ? T.saving : T.foundBack}
            </button>
          )}
          {c.status === 'Inactive' && (
            <button type="button" class="btn2 sm good" disabled={busy !== ''} aria-busy={busy === 'status'} onClick={() => void change('Active')}>
              {busy === 'status' ? <Spin /> : '✅'} {busy === 'status' ? T.saving : T.backInUse}
            </button>
          )}
        </div>
      )}

      <p class={msg?.ok === false ? 'form-err' : 'ced-ok'} role={msg?.ok === false ? 'alert' : 'status'}>
        {msg && (msg.ok ? `✅ ${msg.text}` : msg.text)}
      </p>
    </li>
  );
}

function VideoRow({
  g,
  which,
  api,
  onOpenVideo,
  onChanged,
}: {
  g: DashGame;
  which: 'hook' | 'howto';
  api: Api;
  onOpenVideo: (url: string) => void;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const v = which === 'hook' ? { label: T.videoHook, url: g.hookUrl, title: g.hookTitle, ok: g.hookOk } : { label: T.videoHowto, url: g.howtoUrl, title: g.howtoTitle, ok: g.howtoOk };
  if (!v.url) return null;
  const tick = async (ok: boolean) => {
    setBusy(true);
    setError('');
    const r = await api.call('crew.video', { gameId: g.gameId, which, ok });
    if (r.kind === 'ok') await onChanged();
    else setError(r.message || T.unreachableHint);
    setBusy(false);
  };
  return (
    <li class="vr">
      <div class="dmain">
        <b>{v.label}</b>
        {v.title && <span class="dsub">{v.title}</span>}
      </div>
      <div class="vr-acts">
        <button type="button" class="btn2 sm" onClick={() => onOpenVideo(v.url)}>
          ▶ {T.watch}
        </button>
        <label class={`vr-ok${v.ok ? ' on' : ''}`}>
          {busy ? (
            <Spin />
          ) : (
            <input type="checkbox" checked={v.ok} aria-label={`${v.label}: ${T.watchedOk}`} onChange={(e) => void tick((e.currentTarget as HTMLInputElement).checked)} />
          )}
          {T.watchedOk}
        </label>
      </div>
      {error && (
        <p class="form-err" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

export function GameDetail({
  g,
  out,
  checks,
  api,
  places,
  onOpenVideo,
  onChanged,
  onReturn,
}: {
  g: DashGame;
  out: DashLoan[];
  checks: DashCheck[];
  api: Api;
  places: string[];
  onOpenVideo: (url: string) => void;
  onChanged: () => Promise<void>;
  /** Return an out copy for its borrower (opens the return steps). */
  onReturn: (code: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const a = availability(g);
  const facts = [a.text, g.out > 0 && T.outN(g.out), g.checking > 0 && T.checkingN(g.checking), g.missing > 0 && T.missingN(g.missing)].filter(Boolean);
  const hasVideos = !!g.hookUrl || !!g.howtoUrl;
  return (
    <div class="pad dash gd" data-screen="dash-game">
      <div class="gd-head">
        <Cover title={g.title} gameId={g.gameId} class="th" />
        <div class="dmain">
          <h1 class="h-anton" tabIndex={-1} ref={heading}>
            {g.title}
          </h1>
          <span class="dsub">{facts.join(' · ')}</span>
        </div>
      </div>

      <section>
        <h2 class="dh2">
          {T.copiesTitle} <span class="cnt">{g.copies.length}</span>
        </h2>
        <ul class="dlist">
          {g.copies.map((c) => (
            <CopyCard key={c.code} c={c} loan={out.find((l) => l.code === c.code)} checking={checks.some((k) => k.code === c.code)} api={api} places={places} onChanged={onChanged} onReturn={onReturn} />
          ))}
        </ul>
        {g.copies.length > 0 && <StickersButton title={g.title} codes={g.copies.map((c) => c.code)} onOpenLink={onOpenVideo} />}
      </section>

      {hasVideos && (
        <section>
          <h2 class="dh2">{T.videosTitle}</h2>
          <ul class="dlist vlist">
            <VideoRow g={g} which="hook" api={api} onOpenVideo={onOpenVideo} onChanged={onChanged} />
            <VideoRow g={g} which="howto" api={api} onOpenVideo={onOpenVideo} onChanged={onChanged} />
          </ul>
        </section>
      )}

      <section>
        <h2 class="dh2">{T.boxPhoto}</h2>
        <BoxPhotoButtons api={api} gameId={g.gameId} onSaved={() => void onChanged()} />
      </section>
    </div>
  );
}
