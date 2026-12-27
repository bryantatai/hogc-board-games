// (b) unknown sticker · (c) outside Telegram · (d) loading skeleton · home · problems.
import { telegramStartLink } from '../../../shared/constants.ts';
import { codeFromStartParam } from '../../../shared/codes.ts';
import { Icon, Message } from '../components/Shell.tsx';
import { Cover } from '../components/Cover.tsx';
import { MOODS, T, minutesText, playersText } from '../copy.ts';

export function UnknownScreen({ shown }: { shown: string }) {
  return (
    <Message icon="🤔" title={T.unknownTitle} hint={T.unknownHint}>
      {shown && <span class="chip mono">{T.stickerCode(shown)}</span>}
    </Message>
  );
}

export function OutsideScreen({ startParam }: { startParam: string }) {
  const code = codeFromStartParam(startParam);
  return (
    <Message icon="✈️" title={T.outsideTitle} hint={T.outsideHint}>
      {code && <span class="chip mono">{T.stickerCode(code)}</span>}
      <a class="btn" href={telegramStartLink(startParam)}>
        <Icon.plane />
        {T.outsideButton}
      </a>
    </Message>
  );
}

/** What can be shown of a game before the server answers. */
export interface KnownGame {
  gameId: string;
  title: string;
  players: string;
  minutes: string;
  mood: string;
}

/**
 * While a sticker's copy is being looked up. When the game is already known (from the last visit or the built-in
 * catalogue) its cover, name and facts show at once and only the live part (free or out, shelf) is still grey.
 */
export function LoadingScreen({ slow, code, game }: { slow: boolean; code?: string; game?: KnownGame | null }) {
  if (game) {
    const mood = MOODS[game.mood];
    const players = playersText(game.players);
    const minutes = minutesText(game.minutes);
    return (
      <div class="pad" aria-busy="true" data-screen="loading" data-known="1">
        <div class="g-hero">
          <Cover title={game.title} gameId={game.gameId} class="cv-big" />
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
          {code && <span class="g-code">{code}</span>}
          <h1 class={`g-title${game.title.length > 11 ? ' long' : ''}`}>{game.title}</h1>
        </div>
        <div class="row">
          <span class="status out" role="status">
            <span class="spin-sm" aria-hidden="true" /> {slow ? T.stillLoading : T.checkingShelf}
          </span>
        </div>
        <div class="row">
          <span class="sk sk-chip" />
        </div>
      </div>
    );
  }
  return (
    <div class="pad" aria-busy="true" aria-label={T.loading} data-screen="loading">
      <div class="g-hero">
        <span class="sk sk-cover" />
        <div class="ftiles">
          <span class="sk sk-tile" />
          <span class="sk sk-tile" />
          <span class="sk sk-tile" />
        </div>
      </div>
      <span class="sk sk-title" />
      <span class="sk sk-pill" />
      <div class="row">
        <span class="sk sk-chip" />
        <span class="sk sk-chip" />
      </div>
      {slow && (
        <p class="slow" role="status">
          {T.stillLoading}
        </p>
      )}
    </div>
  );
}

/** Opened from a crew invite link. Join is Telegram's main button. */
export function JoinScreen({ state, message }: { state: 'ask' | 'joined' | 'already' | 'bad'; message: string }) {
  if (state === 'bad') return <Message icon="🔗" title={T.badLinkTitle} hint={message} />;
  if (state === 'ask')
    return (
      <Message icon="👋" title={T.joinTitle} hint={T.joinHint}>
        {message && (
          <p class="form-err" role="alert">
            {message}
          </p>
        )}
      </Message>
    );
  return <Message icon="🎉" title={state === 'joined' ? T.joinedTitle : T.alreadyCrewTitle} hint={T.joinedHint} />;
}

export type ProblemKind = 'unauthorized' | 'unreachable' | 'server' | 'setup';

export function ProblemScreen({ kind, message }: { kind: ProblemKind; message?: string }) {
  switch (kind) {
    case 'unauthorized':
      return <Message icon="🔒" title={T.unauthorizedTitle} hint={T.unauthorizedHint} />;
    case 'unreachable':
      return <Message icon="📡" title={T.unreachableTitle} hint={T.unreachableHint} />;
    case 'server':
      return <Message icon="⚠️" title={T.unreachableTitle} hint={message || T.unreachableHint} />;
    case 'setup':
      return <Message icon="🛠️" title={T.setupTitle} hint={T.setupHint} />;
  }
}
