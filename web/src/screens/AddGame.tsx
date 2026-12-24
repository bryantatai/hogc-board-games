// Crew: add a game (codes are made by the server), then show its QR stickers to screenshot or print.
// Also the box photo uploader used in a game's panel.
import { useEffect, useState } from 'preact/hooks';
import { stickerUrl } from '../../../shared/codes.ts';
import type { Api } from '../api.ts';
import { MOODS, T } from '../copy.ts';
import { stickersPageUrl } from '../sticker-link.ts';
import { CameraButton, PhotoButton } from './ReturnScreens.tsx';

const Spin = () => <span class="spin-sm" aria-hidden="true" />;

/** A QR sticker drawn in the page (the QR library loads only when crew open this). */
function Sticker({ code, title }: { code: string; title: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let live = true;
    void import('qrcode').then((q) =>
      q.default.toString(stickerUrl(code), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then((s) => live && setSvg(s)),
    );
    return () => {
      live = false;
    };
  }, [code]);
  return (
    <figure class="sticker">
      {/* The SVG comes from the QR library for our own sticker URL (no user text inside it). */}
      <span class="sticker-qr" role="img" aria-label={T.stickerFor(code)} dangerouslySetInnerHTML={{ __html: svg }} />
      <figcaption>
        <b>{title}</b>
        <span class="mono">{code}</span>
      </figcaption>
    </figure>
  );
}

/** One tap fills the location; tapping the chosen place again clears it. Anything else can still be typed. */
export function PlacePicks({ places, value, onPick }: { places: string[]; value: string; onPick: (place: string) => void }) {
  if (places.length === 0) return null;
  const now = value.replace(/\s+/g, ' ').trim().toLowerCase();
  return (
    <div class="cc-chips cc-places">
      {places.map((p) => {
        const on = now === p.toLowerCase();
        return (
          <button key={p} type="button" class="chipbtn" aria-pressed={on} onClick={() => onPick(on ? '' : p)}>
            📍 {p}
          </button>
        );
      })}
    </div>
  );
}

/** Opens the page with this game's stickers as an A4 PDF, in the phone's or computer's own browser. */
export function StickersButton({ title, codes, onOpenLink }: { title: string; codes: string[]; onOpenLink: (url: string) => void }) {
  return (
    <button type="button" class="btn2 sm go stk-dl" onClick={() => onOpenLink(stickersPageUrl(title, codes))}>
      ⬇️ {T.downloadStickers}
    </button>
  );
}

interface CopyDraft {
  shelf: string;
  weight: string;
}

export function AddGameForm({
  api,
  places,
  onOpenLink,
  onAdded,
  onClose,
}: {
  api: Api;
  places: string[];
  onOpenLink: (url: string) => void;
  onAdded: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [players, setPlayers] = useState('');
  const [minutes, setMinutes] = useState('');
  const [mood, setMood] = useState('');
  const [pitch, setPitch] = useState('');
  // One location for the new game's boxes (they usually sit together); each box can be changed later on its page.
  const [location, setLocation] = useState('');
  const [copies, setCopies] = useState<CopyDraft[]>([{ shelf: '', weight: '' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ title: string; codes: string[] } | null>(null);

  const ready = title.trim() !== '' && copies.every((c) => Number(c.weight) > 0);
  const save = async () => {
    setBusy(true);
    setError('');
    const r = await api.call('crew.addGame', {
      title, players, minutes, mood, pitch, copies: copies.map((c) => ({ shelf: c.shelf, weightG: Number(c.weight), location })),
    });
    setBusy(false);
    if (r.kind === 'ok') {
      setDone({ title: title.trim(), codes: r.data.codes });
      onAdded();
    } else setError(r.message || T.unreachableHint);
  };

  if (done) {
    return (
      <section class="addgame">
        <h2 class="dh2">✅ {T.gameAdded(done.title)}</h2>
        <p class="hint left">{T.printHint}</p>
        <div class="stickers">
          {done.codes.map((c) => (
            <Sticker key={c} code={c} title={done.title} />
          ))}
        </div>
        <StickersButton title={done.title} codes={done.codes} onOpenLink={onOpenLink} />
        <div class="check-acts">
          <button
            type="button"
            class="btn2 sm"
            onClick={() => {
              setTitle('');
              setPlayers('');
              setMinutes('');
              setMood('');
              setPitch('');
              setCopies([{ shelf: '', weight: '' }]);
              // The next game is probably kept in the same place: the location stays filled in.
              setDone(null);
            }}
          >
            ➕ {T.addAnotherGame}
          </button>
          <button type="button" class="btn2 sm good" onClick={onClose}>
            ✅ {T.done}
          </button>
        </div>
      </section>
    );
  }

  const setCopy = (i: number, patch: Partial<CopyDraft>) => setCopies((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <section class="addgame" aria-label={T.addGame}>
      <label class="af">
        <span>{T.fTitle}</span>
        <input value={title} maxLength={60} onInput={(e) => setTitle((e.currentTarget as HTMLInputElement).value)} />
      </label>
      <div class="af-row">
        <label class="af">
          <span>{T.fPlayers}</span>
          <input value={players} maxLength={12} placeholder="2-8" onInput={(e) => setPlayers((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <label class="af">
          <span>{T.fMinutes}</span>
          <input value={minutes} maxLength={12} placeholder="15" onInput={(e) => setMinutes((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <label class="af">
          <span>{T.fMood}</span>
          <select value={mood} onChange={(e) => setMood((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">—</option>
            {Object.entries(MOODS).map(([k, m]) => (
              <option key={k} value={k}>
                {m.emoji} {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label class="af">
        <span>{T.fPitch}</span>
        <input value={pitch} maxLength={200} placeholder={T.fPitchHint} onInput={(e) => setPitch((e.currentTarget as HTMLInputElement).value)} />
      </label>
      <label class="af">
        <span>{T.locationLabel}</span>
        <input value={location} maxLength={40} placeholder={T.locationPlaceholder} onInput={(e) => setLocation((e.currentTarget as HTMLInputElement).value)} />
      </label>
      <PlacePicks places={places} value={location} onPick={setLocation} />
      {copies.map((c, i) => (
        <div class="af-row" key={i}>
          <span class="af-copy">{T.copyN(i + 1)}</span>
          <label class="af">
            <span>{T.shelfLabel}</span>
            <input value={c.shelf} maxLength={6} placeholder="B3" onInput={(e) => setCopy(i, { shelf: (e.currentTarget as HTMLInputElement).value.toUpperCase() })} />
          </label>
          <label class="af">
            <span>{T.fWeight}</span>
            <input value={c.weight} inputMode="numeric" maxLength={5} placeholder="500" onInput={(e) => setCopy(i, { weight: (e.currentTarget as HTMLInputElement).value.replace(/\D/g, '') })} />
          </label>
        </div>
      ))}
      <div class="check-acts">
        {copies.length < 10 && (
          <button type="button" class="btn2 sm" onClick={() => setCopies((cs) => [...cs, { shelf: cs.at(-1)?.shelf ?? '', weight: '' }])}>
            + {T.addCopy}
          </button>
        )}
        {copies.length > 1 && (
          <button type="button" class="btn2 sm" onClick={() => setCopies((cs) => cs.slice(0, -1))}>
            − {T.removeCopy}
          </button>
        )}
        <button type="button" class="btn2 sm good" disabled={!ready || busy} onClick={() => void save()}>
          {busy ? <Spin /> : '✅'} {busy ? T.saving : T.save}
        </button>
      </div>
      {!ready && <p class="hint left">{T.addGameNeeds}</p>}
      {error && (
        <p class="form-err" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Take or choose a photo of the box; it replaces the publisher cover for everyone. */
export function BoxPhotoButtons({ api, gameId, onSaved }: { api: Api; gameId: string; onSaved: () => void }) {
  const [state, setState] = useState<'' | 'saving' | 'saved' | string>('');
  const upload = async (base64: string) => {
    setState('saving');
    const r = await api.call('crew.boxPhoto', { gameId, photo: base64 });
    if (r.kind === 'ok') {
      setState('saved');
      onSaved();
    } else setState(r.message || T.unreachableHint);
  };
  return (
    <div class="boxph">
      <span class="dsub">{T.boxPhotoHint}</span>
      <CameraButton label={T.takePhoto} className="btn2 sm" onPicked={(p) => void upload(p.base64)} />
      <PhotoButton label={T.gallery} className="btn2 sm" camera={false} onPicked={(p) => void upload(p.base64)} />
      {state === 'saving' && (
        <span class="dsub" role="status">
          <Spin /> {T.saving}
        </span>
      )}
      {state === 'saved' && <span class="ced-ok">✅ {T.saved}</span>}
      {state !== '' && state !== 'saving' && state !== 'saved' && (
        <p class="form-err" role="alert">
          {state}
        </p>
      )}
    </div>
  );
}
