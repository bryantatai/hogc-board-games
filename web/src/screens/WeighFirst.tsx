// Weighing a game before borrowing it (Settings borrow_weigh). The same look as the return steps, without the photo:
// connected scale → Weigh now; kitchen scale → the number pad. No weight is ever shown to the member.
import type { CopyView } from '../../../shared/api.ts';
import type { Weighed } from '../before.ts';
import { Cover } from '../components/Cover.tsx';
import { T } from '../copy.ts';
import { Pics } from './ReturnScreens.tsx';

/** "✅ Weighed" or "⚖️ Not weighed", under a game in the bag and on its page. */
export function WeighedMark({ w }: { w: Weighed | undefined }) {
  if (!w) return null;
  return <small class={`weighed${w.skipped ? ' none' : ''}`}>{w.skipped ? `⚖️ ${T.notWeighed}` : `✅ ${T.weighedOk}`}</small>;
}

export function WeighFirst({
  copy,
  scale,
  scaleOff,
  swap,
  weighing,
  note,
  crew,
  onWeigh,
  onType,
  onSkip,
}: {
  copy: CopyView;
  /** Weigh with the connected scale. */
  scale: boolean;
  /** Weigh now just found the scale off: offer the number pad, or going on without a weight. */
  scaleOff: boolean;
  /** Another game was weighed just before this one. */
  swap: boolean;
  weighing: boolean;
  note: string;
  /** Crew lending it: they may always skip. */
  crew: boolean;
  onWeigh: () => void;
  onType: () => void;
  onSkip: () => void;
}) {
  return (
    <div class="pad" data-screen="weigh-first">
      <h1 class="h-anton">{T.weighFirst}</h1>
      <div class="loan-flat">
        <Cover title={copy.title} gameId={copy.gameId} class="th" />
        <b>
          {copy.title} <span class="mono">{copy.code}</span>
        </b>
      </div>
      <ol class="steps" aria-label={T.weighFirst}>
        <li class="step now" aria-current="step">
          <span class="n">1</span>
          <Pics.box />
          <b>{swap ? T.swapStep1 : T.scaleStep1}</b>
        </li>
        <li class="step">
          <span class="n">2</span>
          <Pics.type />
          <b>{scale ? T.scaleStep2 : T.step2}</b>
        </li>
      </ol>
      {note ? (
        <p class="form-err" role="alert">
          {note}
        </p>
      ) : scaleOff ? (
        <p class="form-err" role="alert">
          {T.scaleOffBorrow}
        </p>
      ) : (
        <p class="hint left">{T.weighFirstWhy}</p>
      )}
      <div class="photo-btns">
        <button type="button" class={`btn${weighing ? ' busy' : ''}`} aria-busy={weighing} disabled={weighing} onClick={onWeigh}>
          {weighing ? T.weighing : scale ? T.weighNow : T.weighedIt}
        </button>
        {scale && scaleOff && (
          <button type="button" class="btn2" disabled={weighing} onClick={onType}>
            {T.typeInstead}
          </button>
        )}
        {crew ? (
          <button type="button" class="btn2" disabled={weighing} onClick={onSkip}>
            {T.skipWeighing}
          </button>
        ) : (
          (!scale || scaleOff) && (
            <button type="button" class="btn2" disabled={weighing} onClick={onSkip}>
              {T.noScaleHere}
            </button>
          )
        )}
      </div>
    </div>
  );
}
