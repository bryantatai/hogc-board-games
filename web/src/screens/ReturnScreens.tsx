// Step ③: return. Three picture steps → number pad in grams → the camera → verdict.
// With the connected scale (session.scaleReturns): three picture steps → "Weigh now" (the backend takes the weight;
// no number is ever shown) → the camera → verdict.
// The weight is typed before the photo (PO, 10 Dec 2026): the photo then proves the number just typed.
// "Take photo" opens a camera inside the app (getUserMedia): Telegram on Android sends <input capture> to the photo
// picker, so the file input alone never reaches the camera there.
// A return photo must be taken now, with the in-app camera: no gallery and no file picker, so an old photo of a
// full box can't be reused (PO, 10 Dec 2026). Moments and crew box photos may still come from the gallery.
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { CopyView, ReturnResult } from '../../../shared/api.ts';
import { hasShelf } from '../../../shared/places.ts';
import { Cover } from '../components/Cover.tsx';
import { Icon } from '../components/Shell.tsx';
import { T } from '../copy.ts';
import { shrinkPhoto, type Shrunk } from '../photo.ts';

export const MAX_DIGITS = 5;

/** The typed grams as a number, or null while it isn't a usable reading. */
export function typedGrams(typed: string): number | null {
  if (!/^[1-9]\d{0,4}$/.test(typed)) return null;
  return Number(typed);
}

/** One key press on the pad → the new typed text. */
export function pressKey(typed: string, key: string): string {
  if (key === 'del') return typed.slice(0, -1);
  if (!/^\d$/.test(key) || typed.length >= MAX_DIGITS) return typed;
  if (typed === '' && key === '0') return typed;
  return typed + key;
}

/** A live back-camera viewfinder with a shutter, full screen over the app. */
function CameraOverlay({ onShot, onFail, onClose }: { onShot: (p: Shrunk) => void; onFail: () => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const shutter = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    shutter.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        const v = video.current!;
        v.srcObject = s;
        void v.play().then(() => setReady(true), onFail);
      })
      .catch(onFail);
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onFail]);

  const shoot = () => {
    const v = video.current;
    if (!v || !v.videoWidth || busy) return;
    setBusy(true);
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    c.toBlob(
      (blob) => {
        if (!blob) return onFail();
        shrinkPhoto(blob).then(onShot, onFail);
      },
      'image/jpeg',
      0.92,
    );
  };

  return (
    <div class="cam" role="dialog" aria-modal="true" aria-label={T.takePhoto}>
      <video ref={video} class="cam-v" playsInline muted autoPlay />
      <div class="cam-frame" aria-hidden="true" />
      <p class="cam-hint">{ready ? T.camHint : T.camStarting}</p>
      <div class="cam-ctl">
        <button type="button" class="icon-btn dark" aria-label={T.close} onClick={onClose}>
          <Icon.close />
        </button>
        <button type="button" class="shutter" ref={shutter} aria-label={T.shutter} disabled={!ready || busy} onClick={shoot} />
        <span class="cam-sp" />
      </div>
    </div>
  );
}

const canUseCamera = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/**
 * Take photo: in-app camera when the browser has one; otherwise (or if it fails) the file picker.
 * `cameraOnly` (returns): never the file picker. If the camera can't start, say how to allow it and offer to try again.
 */
export function CameraButton({
  label,
  className,
  cameraOnly = false,
  autoOpen = false,
  onPicked,
}: {
  label: string;
  className: string;
  cameraOnly?: boolean;
  /** Open the viewfinder straight away (the person just tapped "Take photo" on the screen before). */
  autoOpen?: boolean;
  onPicked: (p: Shrunk) => void;
}) {
  const [open, setOpen] = useState(autoOpen && canUseCamera());
  const [failed, setFailed] = useState(!canUseCamera());
  const fail = useCallback(() => {
    setOpen(false);
    setFailed(true);
  }, []);
  if (failed && cameraOnly) {
    return (
      <>
        <p class="form-err" role="status">
          {T.cameraNeeded}
        </p>
        {canUseCamera() && (
          <button
            type="button"
            class={className}
            onClick={() => {
              setFailed(false);
              setOpen(true);
            }}
          >
            <Icon.camera />
            {T.tryCamera}
          </button>
        )}
      </>
    );
  }
  if (failed) {
    return (
      <>
        <p class="form-err" role="status">
          {T.cameraBlocked}
        </p>
        <PhotoButton label={label} className={className} camera onPicked={onPicked} />
      </>
    );
  }
  return (
    <>
      <button type="button" class={className} onClick={() => setOpen(true)}>
        <Icon.camera />
        {label}
      </button>
      {open && (
        <CameraOverlay
          onShot={(p) => {
            setOpen(false);
            onPicked(p);
          }}
          onFail={fail}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function PhotoButton({
  label,
  className,
  camera,
  onPicked,
}: {
  label: string;
  className: string;
  /** true: ask for the back camera; false: the photo library. Some Android Telegram clients show a picker either way. */
  camera: boolean;
  onPicked: (p: Shrunk) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return (
    <>
      <label class={`${className}${busy ? ' busy' : ''}`} aria-busy={busy}>
        <input
          type="file"
          accept="image/*"
          capture={camera ? 'environment' : undefined}
          class="sr"
          disabled={busy}
          onChange={(e) => {
            const input = e.currentTarget as HTMLInputElement;
            const file = input.files?.[0];
            input.value = '';
            if (!file) return;
            setBusy(true);
            setError(false);
            shrinkPhoto(file)
              .then(onPicked)
              .catch(() => setError(true))
              .finally(() => setBusy(false));
          }}
        />
        {camera ? <Icon.camera /> : <Icon.image />}
        {busy ? T.preparingPhoto : label}
      </label>
      {error && (
        <p class="form-err" role="alert">
          {T.photoFailed}
        </p>
      )}
    </>
  );
}

export const Pics = {
  box: () => (
    <svg class="pic" viewBox="0 0 80 80" aria-hidden="true">
      <path d="M40 4v9m-4-4 4 4 4-4" stroke="#111" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round" />
      <rect x="20" y="17" width="40" height="8" rx="2" fill="#A93220" />
      <rect x="22" y="23" width="36" height="25" rx="2" fill="#D9412B" />
      {[0, 1, 2].flatMap((c) =>
        [0, 1].map((r) => <rect key={`${c}${r}`} x={26 + c * 10} y={27 + r * 9} width="7" height="6" rx="1" fill="#FFF4E0" opacity={(r + c) % 2 ? 0.5 : 1} />),
      )}
      <rect x="9" y="48" width="62" height="5" rx="2.5" fill="#D6D6D2" />
      <rect x="13" y="53" width="54" height="21" rx="6" fill="#fff" stroke="#111" stroke-width="2" />
      <rect x="27" y="57" width="26" height="12" rx="2.5" fill="#1D2420" />
    </svg>
  ),
  snap: () => (
    <svg class="pic" viewBox="0 0 80 80" aria-hidden="true">
      <rect x="20" y="6" width="40" height="68" rx="8" fill="#111" />
      <rect x="24" y="13" width="32" height="54" rx="3" fill="#EDEAE2" />
      <rect x="27" y="44" width="26" height="13" rx="3" fill="#fff" stroke="#111" stroke-width="1.5" />
      <rect x="32" y="47" width="16" height="7" rx="1.5" fill="#1D2420" />
      <rect x="31" y="33" width="18" height="11" rx="1.5" fill="#D9412B" />
      <path d="M28 30v-4h4M52 30v-4h-4M28 60v4h4M52 60v4h-4" stroke="#FFC72C" stroke-width="2.4" fill="none" stroke-linecap="round" />
      <path d="M66 6l2.2 5.4 5.4 2.2-5.4 2.2L66 21l-2.2-5.2-5.4-2.2 5.4-2.2z" fill="#F26B1D" />
    </svg>
  ),
  type: () => (
    <svg class="pic" viewBox="0 0 80 80" aria-hidden="true">
      <rect x="17" y="6" width="46" height="68" rx="9" fill="#111" />
      <rect x="22" y="12" width="36" height="13" rx="3" fill="#FFC72C" />
      <rect x="40" y="15" width="2.2" height="7" rx="1" fill="#111" />
      {[0, 1, 2, 3].flatMap((r) =>
        [0, 1, 2].map((c) => (r === 3 && c !== 1 ? null : <rect key={`${r}${c}`} x={23 + c * 12} y={30 + r * 10.5} width="10" height="8" rx="2" fill="#fff" />)),
      )}
    </svg>
  ),
};

/**
 * The three picture steps. Kitchen scale: the only button says the weighing is done; the number pad comes next.
 * Connected scale: the button is Weigh now; the camera comes next.
 */
export function ReturnIntro({
  copy,
  forThem,
  onWeighed,
  scale = false,
  weighing = false,
  note = '',
  onSkip,
}: {
  copy: CopyView;
  forThem: boolean;
  onWeighed: () => void;
  /** Weigh with the connected scale. */
  scale?: boolean;
  /** Weigh now was tapped and the backend is taking the weight. */
  weighing?: boolean;
  /** Why the last Weigh now didn't work (e.g. the plate was empty). */
  note?: string;
  /** Crew returning someone else's game: they may count the pieces instead of weighing. */
  onSkip?: () => void;
}) {
  const [ask, setAsk] = useState(false);
  return (
    <div class="pad" data-screen="return">
      <h1 class="h-anton">{forThem ? T.returnForThem : T.returnTitle}</h1>
      <div class="loan-flat">
        <Cover title={copy.title} gameId={copy.gameId} class="th" />
        <b>
          {copy.title} <span class="mono">{copy.code}</span>
        </b>
        {forThem && copy.outWithInitials && <span class="chip">{T.outWith(copy.outWithInitials)}</span>}
      </div>
      {/*
        Plain instructions, not buttons (no cards, no shadows). Step 1 is "now" and the button is about the weighing,
        so nobody starts with the photo (tester, 10 Dec).
      */}
      {!(ask && onSkip) && (
        <ol class="steps" aria-label={T.threeSteps}>
          <li class="step now" aria-current="step">
            <span class="n">1</span>
            <Pics.box />
            <b>{scale ? T.scaleStep1 : T.step1}</b>
          </li>
          <li class="step">
            <span class="n">2</span>
            <Pics.type />
            <b>{scale ? T.scaleStep2 : T.step2}</b>
          </li>
          <li class="step">
            <span class="n">3</span>
            <Pics.snap />
            <b>{scale ? T.scaleStep3 : T.step3}</b>
          </li>
        </ol>
      )}
      {note && (
        <p class="form-err" role="alert">
          {note}
        </p>
      )}
      {ask && onSkip ? (
        <div class="skip-ask" role="group" aria-label={T.skipWeighing}>
          <p role="status">🧩 {T.skipAsk}</p>
          <button type="button" class={`btn${weighing ? ' busy' : ''}`} aria-busy={weighing} disabled={weighing} onClick={onSkip}>
            {weighing ? T.saving : T.skipYes}
          </button>
          <button type="button" class="btn2" disabled={weighing} onClick={() => setAsk(false)}>
            {T.cancel}
          </button>
        </div>
      ) : (
        <div class="photo-btns">
          {scale ? (
            <button type="button" class={`btn${weighing ? ' busy' : ''}`} aria-busy={weighing} disabled={weighing} onClick={onWeighed}>
              {weighing ? T.weighing : T.weighNow}
            </button>
          ) : (
            <button type="button" class="btn" onClick={onWeighed}>
              {T.weighedIt}
            </button>
          )}
          {onSkip && (
            <button type="button" class="btn2" disabled={weighing} onClick={() => setAsk(true)}>
              {T.skipWeighing}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * After the weight is typed (or Weigh now): the camera (it opens by itself; this screen shows if it is closed or
 * refused). `typed` is null with the connected scale: there is no number to show.
 */
export function PhotoTake({ typed, scaleOff = false, onPicked }: { typed: string | null; scaleOff?: boolean; onPicked: (p: Shrunk) => void }) {
  return (
    <div class="pad" data-screen="snap">
      <h1 class="h-anton">{T.snapTitle}</h1>
      <p class="hint left">{typed === null ? T.snapHintScale : T.snapHint(typed)}</p>
      {scaleOff && (
        <p class="hint left" role="status">
          {T.scaleOff}
        </p>
      )}
      <div class="photo-btns">
        <CameraButton label={T.takePhoto} className="btn" cameraOnly autoOpen onPicked={onPicked} />
      </div>
    </div>
  );
}

/** The photo just taken: retake it, or use it (MainButton), which sends the return. */
export function PhotoCheck({
  photo,
  typed,
  checking,
  onRetake,
}: {
  photo: Shrunk;
  /** null with the connected scale. */
  typed: string | null;
  checking: boolean;
  onRetake: (p: Shrunk) => void;
}) {
  return (
    <div class="pad" data-screen="photo">
      <h1 class="h-anton">{typed === null ? T.checkPhotoScale : T.checkPhoto}</h1>
      <p class="hint left">{typed === null ? T.checkPhotoHintScale : T.checkPhotoHint(typed)}</p>
      <img class="shot" src={photo.dataUrl} alt={T.yourPhoto} />
      {checking ? (
        <div class="wdisp checking" role="status">
          <span class="spin" aria-hidden="true" />
          <span class="ck-t">{T.checkingWeight}</span>
        </div>
      ) : (
        <div class="photo-btns">
          <CameraButton label={T.retake} className="btn2" cameraOnly onPicked={onRetake} />
        </div>
      )}
    </div>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

/** Number pad in grams. "Take photo" is Telegram's MainButton. A hardware keyboard works too. */
export function WeightPad({ typed, note = '', onKey }: { typed: string; /** Why it could not be saved. */ note?: string; onKey: (k: string) => void }) {
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) keyRef.current(e.key);
      else if (e.key === 'Backspace') keyRef.current('del');
    };
    document.addEventListener('keydown', onDown);
    return () => document.removeEventListener('keydown', onDown);
  }, []);
  return (
    <div class="pad" data-screen="weight">
      <div class="wtop">
        <h1>{T.typeNumber}</h1>
      </div>
      <div class="wdisp" aria-live="polite" aria-label={typed ? T.grams(typed) : T.noNumberYet}>
        <span class={`d${typed ? '' : ' ph'}`}>{typed || '0'}</span>
        <span class="u">g</span>
      </div>
      {note && (
        <p class="form-err" role="alert">
          {note}
        </p>
      )}
      <div class="pad-keys" role="group" aria-label={T.numberPad}>
        {KEYS.map((k, i) =>
          k === '' ? (
            <span key={i} class="key blank" aria-hidden="true" />
          ) : (
            <button key={i} type="button" class="key" aria-label={k === 'del' ? T.deleteKey : undefined} onClick={() => onKey(k)}>
              {k === 'del' ? <Icon.del /> : k}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

export function ReturnedScreen({ result, onDone }: { result: ReturnResult; onDone: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div class="win" data-screen="returned">
      <div class="win-main">
        <div class="hero-cv">
          <span class="burst" aria-hidden="true" />
          <Cover title={result.title} gameId={result.gameId} />
          <span class="okb" aria-hidden="true">
            <Icon.check />
          </span>
        </div>
        <h1 class="win-h" tabIndex={-1} ref={heading}>
          {T.thanks}
        </h1>
        <div class="shelfput">
          <Icon.pin />
          {/* "Put it back at Games Cart" (+ its shelf code if it has one), else the old "Put it back on shelf B3". */}
          <span class={result.location && !hasShelf(result.shelf) ? 'wide' : undefined}>{result.location ? T.putBackAt(result.location) : T.putBack}</span>
          {(hasShelf(result.shelf) || !result.location) && <b>{result.shelf || '?'}</b>}
        </div>
      </div>
      <button type="button" class="btn white" onClick={onDone}>
        {T.done}
      </button>
    </div>
  );
}

export function InfoRow({ icon, text }: { icon: string; text: string }) {
  return (
    <div class="irow">
      <span class="ii" aria-hidden="true">
        {icon}
      </span>
      {text}
    </div>
  );
}
