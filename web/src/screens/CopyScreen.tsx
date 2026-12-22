// (a) One copy, opened from its sticker: the prototype's `quick` screen. Borrow is Telegram's MainButton (app.tsx),
// and also a big button near the top of the page: a tester could not find the small-print bottom button (10 Dec 2026).
import type { CopyView } from '../../../shared/api.ts';
import { hasShelf } from '../../../shared/places.ts';
import { Cover } from '../components/Cover.tsx';
import { Icon } from '../components/Shell.tsx';
import { VideoButton } from '../components/VideoButton.tsx';
import { VideoClip } from '../components/VideoClip.tsx';
import { MOODS, T, minutesText, playersText } from '../copy.ts';

function StatusPill({ copy }: { copy: CopyView }) {
  if (copy.status === 'free') {
    return (
      <span class="status in">
        <span class="ck">
          <Icon.check />
        </span>
        {T.available(copy.availableCount, copy.totalCount)}
      </span>
    );
  }
  const text =
    copy.status === 'missing'
      ? T.missing
      : copy.status === 'checking'
        ? T.checking
      : copy.status === 'inactive'
        ? T.inactive
        : copy.mine
          ? T.outWithYou
          : copy.outWithInitials
            ? T.outWith(copy.outWithInitials)
            : T.out;
  return <span class="status out">{text}</span>;
}

export function CopyScreen({
  copy,
  borrow,
  onOpenVideo,
}: {
  copy: CopyView;
  /** The Borrow action while this copy is free: the same as the bottom button. */
  borrow?: { text: string; busy: boolean; onClick: () => void };
  onOpenVideo: (url: string) => void;
}) {
  const mood = MOODS[copy.mood];
  const players = playersText(copy.players);
  const minutes = minutesText(copy.minutes);
  return (
    <div class="pad" data-screen="copy">
      <div class="g-hero">
        <Cover title={copy.title} gameId={copy.gameId} class="cv-big" />
        <div class="ftiles">
          {players && (
            <span class="ft" aria-label={`${players} players`}>
              <span class="fi" aria-hidden="true">👥</span>
              {players}
            </span>
          )}
          {minutes && (
            <span class="ft">
              <span class="fi" aria-hidden="true">⏱</span>
              {minutes}
            </span>
          )}
          {mood && (
            <span class="ft">
              <span class="fi" aria-hidden="true">{mood.emoji}</span>
              {mood.label}
            </span>
          )}
        </div>
      </div>
      <div class="g-head">
        <span class="g-code">{copy.code}</span>
        <h1 class={`g-title${copy.title.length > 11 ? ' long' : ''}`}>{copy.title}</h1>
      </div>
      <div class="row">
        <StatusPill copy={copy} />
      </div>
      {borrow && (
        <button type="button" class="btn borrow-top" disabled={borrow.busy} aria-busy={borrow.busy} onClick={borrow.onClick}>
          {borrow.text}
        </button>
      )}
      <div class="row">
        <span class="chip">
          <span class="pin">
            <Icon.pin />
          </span>
          {copy.location ? (
            <>
              <span class="loc">{copy.location}</span>
              {hasShelf(copy.shelf) && <span class="code">{copy.shelf}</span>}
            </>
          ) : (
            <>
              {T.shelf} <span class="code">{copy.shelf}</span>
            </>
          )}
        </span>
      </div>
      {copy.hook && <VideoClip video={copy.hook} onOpen={onOpenVideo} />}
      {copy.howto && (
        <div class="row">
          <VideoButton video={copy.howto} label={T.howToPlay} onOpen={onOpenVideo} />
        </div>
      )}
    </div>
  );
}
