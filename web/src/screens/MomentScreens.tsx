// Moments: share a photo + caption from a game night; approved ones show on the game's page.
import { useEffect, useState } from 'preact/hooks';
import type { MomentView } from '../../../shared/api.ts';
import type { Api } from '../api.ts';
import { T } from '../copy.ts';
import type { Shrunk } from '../photo.ts';
import { CameraButton, PhotoButton } from './ReturnScreens.tsx';

export interface MomentForm {
  photo: Shrunk | null;
  caption: string;
  consent: boolean;
  error: string;
}

export function MomentPost({
  title,
  form,
  onChange,
}: {
  title: string;
  form: MomentForm;
  onChange: (next: Partial<MomentForm>) => void;
}) {
  return (
    <div class="pad" data-screen="moment">
      <h1 class="h-anton">📸 {T.shareMoment}</h1>
      <p class="hint left">{T.momentIntro(title)}</p>
      {form.photo ? (
        <img class="shot" src={form.photo.dataUrl} alt={T.yourMomentPhoto} />
      ) : (
        <div class="moment-empty" aria-hidden="true">
          📷
        </div>
      )}
      <div class="photo-btns">
        <CameraButton label={form.photo ? T.retake : T.takePhoto} className={form.photo ? 'btn2' : 'btn'} onPicked={(photo) => onChange({ photo, error: '' })} />
        <PhotoButton label={T.fromGallery} className="btn2" camera={false} onPicked={(photo) => onChange({ photo, error: '' })} />
      </div>
      <label class="prof prow">
        <span class="sr">{T.caption}</span>
        <input
          class="cg-in cap-in"
          value={form.caption}
          maxLength={80}
          placeholder={T.captionPlaceholder(title)}
          onInput={(e) => onChange({ caption: (e.currentTarget as HTMLInputElement).value, error: '' })}
        />
      </label>
      <div class="agree">
        <input type="checkbox" id="mconsent" checked={form.consent} onChange={(e) => onChange({ consent: (e.currentTarget as HTMLInputElement).checked })} />
        <label for="mconsent">
          <span class="box" aria-hidden="true">
            ✓
          </span>
          {T.momentConsent}
        </label>
      </div>
      <p class="hint left">{T.momentReviewed}</p>
      {form.error && (
        <p class="form-err" role="alert">
          {form.error}
        </p>
      )}
    </div>
  );
}

/** A moment's photo, fetched when shown. */
function MomentPhoto({ api, id, alt }: { api: Api; id: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void api.call('moment.photo', { id }).then((r) => {
      if (!live) return;
      if (r.kind === 'ok') setSrc(`data:image/jpeg;base64,${r.data.base64}`);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [api, id]);
  if (src) return <img src={src} alt={alt} />;
  return (
    <span class={`noshot${failed ? '' : ' loading'}`} role="status" aria-label={T.loadingPhoto}>
      {failed ? '—' : <span class="spin-sm" aria-hidden="true" />}
    </span>
  );
}

/** Approved moments for a game, as a swipeable strip (nothing when there are none yet). */
export function MomentsStrip({ api, gameId, title }: { api: Api; gameId: string; title: string }) {
  const [moments, setMoments] = useState<MomentView[]>([]);
  useEffect(() => {
    let live = true;
    void api.call('moment.list', { gameId }).then((r) => live && r.kind === 'ok' && setMoments(r.data.moments));
    return () => {
      live = false;
    };
  }, [api, gameId]);
  if (moments.length === 0) return null;
  return (
    <section class="moments" aria-label={T.momentsAt(title)}>
      <h2 class="row-h">📸 {T.momentsAt(title)}</h2>
      <ul class="hscroll">
        {moments.map((m) => (
          <li key={m.id} class="mcard">
            <MomentPhoto api={api} id={m.id} alt={m.caption} />
            <span class="mcap">{m.caption}</span>
            <span class="mby">{m.by}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Crew review: photo, caption, who; Approve or Hide. */
export function MomentReview({
  api,
  m,
  onDone,
}: {
  api: Api;
  m: { id: string; caption: string; title: string; code: string; name: string };
  onDone: () => void;
}) {
  const [busy, setBusy] = useState<'' | 'approve' | 'hide'>('');
  const [done, setDone] = useState('');
  const decide = async (decision: 'approve' | 'hide') => {
    setBusy(decision);
    const r = await api.call('crew.moment', { id: m.id, decision });
    setBusy('');
    if (r.kind === 'ok') {
      setDone(decision === 'approve' ? `✅ ${T.momentApproved}` : `🙈 ${T.momentHidden}`);
      setTimeout(onDone, 900);
    }
  };
  return (
    <li class="dcard check mreview">
      <div class="mreview-row">
        <span class="mreview-ph">
          <MomentPhoto api={api} id={m.id} alt={m.caption} />
        </span>
        <div class="dmain">
          <b>
            {m.title} <span class="mono">{m.code}</span>
          </b>
          <span class="dsub">“{m.caption}”</span>
          <span class="dsub">{m.name}</span>
        </div>
      </div>
      {done ? (
        <p class="resolved" role="status">
          {done}
        </p>
      ) : (
        <div class="check-acts">
          <button type="button" class="btn2 sm good" disabled={busy !== ''} onClick={() => void decide('approve')}>
            {busy === 'approve' ? <span class="spin-sm" aria-hidden="true" /> : '✅'} {busy === 'approve' ? T.saving : T.approve}
          </button>
          <button type="button" class="btn2 sm bad" disabled={busy !== ''} onClick={() => void decide('hide')}>
            {busy === 'hide' ? <span class="spin-sm" aria-hidden="true" /> : '🙈'} {busy === 'hide' ? T.saving : T.hide}
          </button>
        </div>
      )}
    </li>
  );
}
