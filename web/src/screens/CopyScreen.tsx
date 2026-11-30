// (a) One copy, opened from its sticker: the prototype's `quick` screen. Borrow is Telegram's MainButton (app.tsx).
import type { CopyView } from '../../../shared/api.ts';
import { Cover } from '../components/Cover.tsx';
import { Icon } from '../components/Shell.tsx';
import { VideoButton } from '../components/VideoButton.tsx';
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

export function CopyScreen({ copy, onOpenVideo }: { copy: CopyView; onOpenVideo: (url: string) => void }) {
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
      <div class="row">
        <span class="chip">
          <span class="pin">
            <Icon.pin />
          </span>
          {T.shelf} <span class="code">{copy.shelf}</span>
        </span>
        {copy.status === 'free' && (
          <span class="chip">
            <span aria-hidden="true">🌙</span> {T.endOfDay}
          </span>
        )}
      </div>
      {(copy.hook || copy.howto) && (
        <div class="row">
          {copy.hook && <VideoButton video={copy.hook} label={T.seeInAction} onOpen={onOpenVideo} />}
          {copy.howto && <VideoButton video={copy.howto} label={T.howToPlay} onOpen={onOpenVideo} />}
        </div>
      )}
    </div>
  );
}
