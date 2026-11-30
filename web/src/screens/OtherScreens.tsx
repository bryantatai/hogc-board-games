// (b) unknown sticker · (c) outside Telegram · (d) loading skeleton · home · problems.
import { telegramStartLink } from '../../../shared/constants.ts';
import { codeFromStartParam } from '../../../shared/codes.ts';
import { ScanPicture } from '../components/ScanPicture.tsx';
import { Icon, Message } from '../components/Shell.tsx';
import { T } from '../copy.ts';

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

export function LoadingScreen({ slow }: { slow: boolean }) {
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

export function HomeScreen({ canScan, onDashboard }: { canScan: boolean; onDashboard?: () => void }) {
  return (
    <div class="verdict" data-screen="home">
      <ScanPicture />
      <h1>{T.homeTitle}</h1>
      <p class="hint">{canScan ? T.homeHintCamera : T.homeHintNoScanner}</p>
      {onDashboard && (
        <button type="button" class="btn2" onClick={onDashboard}>
          📊 {T.crewDashboard}
        </button>
      )}
    </div>
  );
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
