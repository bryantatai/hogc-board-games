// Step ②: first-time welcome (name from Telegram, CG typed once, "I agree to the rules") and the "Have fun!" screen.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { BorrowResult, CopyView } from '../../../shared/api.ts';
import { CgSuggest } from '../components/CgSuggest.tsx';
import { Cover } from '../components/Cover.tsx';
import { Icon } from '../components/Shell.tsx';
import { VideoButton } from '../components/VideoButton.tsx';
import { dueText, todaySgt } from './BagAndDue.tsx';
import { T } from '../copy.ts';

export interface WelcomeForm {
  cg: string;
  agree: boolean;
  rulesOpen: boolean;
  error: string;
}

export function WelcomeScreen({
  copy,
  firstName,
  form,
  weighBoth,
  onChange,
}: {
  copy: CopyView;
  firstName: string;
  form: WelcomeForm;
  /** Games are weighed before borrowing too (the rules say so). */
  weighBoth: boolean;
  onChange: (next: Partial<WelcomeForm>) => void;
}) {
  return (
    <div class="pad" data-screen="welcome">
      <section class="np">
        <span class="np-wave" aria-hidden="true">👋</span>
        <h1 class="np-h">
          {T.newPlayer.split(' ').map((w, i) => (
            <span key={i}>{w}</span>
          ))}
        </h1>
        <Cover title={copy.title} gameId={copy.gameId} class="np-cv" />
      </section>
      <section class="prof">
        <div class="prow">
          <Icon.smile />
          <span class="sr">{T.yourName}</span>
          <b>{firstName || '—'}</b>
        </div>
        <label class="prow">
          <Icon.people />
          <span class="sr">{T.yourCg}</span>
          <input
            class="cg-in"
            type="text"
            value={form.cg}
            maxLength={20}
            placeholder={T.cgPlaceholder}
            autoComplete="off"
            autoCapitalize="characters"
            enterKeyHint="done"
            aria-invalid={form.error ? 'true' : undefined}
            onInput={(e) => onChange({ cg: (e.currentTarget as HTMLInputElement).value, error: '' })}
            onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
          />
        </label>
        <CgSuggest typed={form.cg} onPick={(cg) => onChange({ cg, error: '' })} />
      </section>
      {form.error && (
        <p class="form-err" role="alert">
          {form.error}
        </p>
      )}
      <div class="agree">
        <input
          type="checkbox"
          id="agree"
          checked={form.agree}
          onChange={(e) => onChange({ agree: (e.currentTarget as HTMLInputElement).checked })}
        />
        <label for="agree">
          <span class="box" aria-hidden="true">
            <Icon.check />
          </span>
          {T.agree}
        </label>
        <button type="button" class="rulesbtn" aria-haspopup="dialog" onClick={() => onChange({ rulesOpen: true })}>
          {T.rules}
        </button>
      </div>
      {form.rulesOpen && <RulesSheet weighBoth={weighBoth} onClose={() => onChange({ rulesOpen: false })} />}
    </div>
  );
}

function RulesSheet({ weighBoth, onClose }: { weighBoth: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div class="overlay">
      <button type="button" class="scrim" tabIndex={-1} aria-label={T.closeRules} onClick={onClose} />
      <div class="bsheet" role="dialog" aria-modal="true" aria-label={T.rules}>
        <span class="grab" aria-hidden="true" />
        <div class="rs-top">
          <button type="button" class="icon-btn" ref={closeRef} aria-label={T.closeRules} onClick={onClose}>
            <Icon.close />
          </button>
        </div>
        <ul class="rlines">
          <li class="rline">
            <span class="ri" aria-hidden="true">🌙</span>
            {T.rule1}
          </li>
          <li class="rline">
            <span class="ri" aria-hidden="true">⚖️</span>
            {weighBoth ? T.rule2Both : T.rule2}
          </li>
          <li class="rline">
            <span class="ri" aria-hidden="true">🔒</span>
            {T.rule3}
          </li>
          <li class="rline">
            <span class="ri" aria-hidden="true">📷</span>
            {T.rule4}
          </li>
        </ul>
      </div>
    </div>
  );
}

/** Fixed pseudo-random confetti (same picture every time, so screenshots are stable). */
function Confetti({ n = 38 }: { n?: number }) {
  const cols = ['#111111', '#F26B1D', '#E2412E', '#FFFFFF', '#3D7DD8', '#7A5AF0'];
  let seed = 7;
  const r = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const bits = Array.from({ length: n }, (_, i) => ({
    c: i % 4 === 0,
    style: {
      '--x': `${(r() * 100).toFixed(1)}%`,
      '--y': `${(r() * 92).toFixed(0)}%`,
      '--d': `-${(r() * 4).toFixed(2)}s`,
      '--t': `${(2.6 + r() * 2).toFixed(2)}s`,
      '--c': cols[i % cols.length],
      '--r': `${Math.round(r() * 360)}deg`,
      '--w': `${7 + Math.round(r() * 7)}px`,
      '--sx': `${Math.round(r() * 70 - 35)}px`,
    },
  }));
  return (
    <div class="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} class={b.c ? 'c' : undefined} style={b.style} />
      ))}
    </div>
  );
}

export function BorrowedScreen({
  results,
  failed,
  reminder,
  explainAsk = false,
  onTurnOnReminders,
  onDone,
  onOpenVideo,
  onMoment,
}: {
  results: BorrowResult[];
  failed: { code: string; title: string; message: string }[];
  reminder: boolean;
  /** Telegram's "Allow messaging" pop-up is about to open: say why, at the top where the pop-up doesn't cover it. */
  explainAsk?: boolean;
  /** Reminders are off: ask Telegram again (resolves true when allowed). */
  onTurnOnReminders?: () => Promise<boolean>;
  onDone: () => void;
  onOpenVideo: (url: string) => void;
  onMoment: () => void;
}) {
  const result = results[0]!;
  const more = results.slice(1);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div class="win" data-screen="borrowed">
      <Confetti />
      {explainAsk && (
        <p class="ask-why" role="status">
          {T.reminderWhy}
        </p>
      )}
      <div class="win-main">
        <div class="hero-cv">
          <span class="burst" aria-hidden="true" />
          <Cover title={result.title} gameId={result.gameId} />
          <span class="okb" aria-hidden="true">
            <Icon.check />
          </span>
        </div>
        <h1 class="win-h" tabIndex={-1} ref={heading}>
          {T.haveFun}
        </h1>
        <span class="due-big">
          <span aria-hidden="true">🌙</span>
          {result.dueOn && result.dueOn !== todaySgt() ? T.dueBy(dueText(result.dueOn)) : T.endOfDay}
        </span>
        {more.length > 0 && <span class="also">{T.alsoBorrowed(more.map((m) => m.title).join(', '))}</span>}
        {failed.length > 0 && (
          <span class="also warn" role="status">
            {T.notBorrowed(failed.map((f) => `${f.title} (${f.message.replace(/\.$/, '')})`).join(', '))}
          </span>
        )}
        {reminder ? (
          <span class="remind">
            <span class="bi">
              <Icon.plane />
            </span>
            {T.reminderOn}
          </span>
        ) : (
          onTurnOnReminders && !explainAsk && <TurnOnReminders onAsk={onTurnOnReminders} />
        )}
        {result.howto && <VideoButton video={result.howto} label={T.howToPlay} onOpen={onOpenVideo} />}
        <button type="button" class="vbtn" onClick={onMoment}>
          <span class="vplay cam" aria-hidden="true">
            📸
          </span>
          {T.shareMoment}
        </button>
      </div>
      <button type="button" class="btn white" onClick={onDone}>
        {T.done}
      </button>
    </div>
  );
}

function TurnOnReminders({ onAsk }: { onAsk: () => Promise<boolean> }) {
  const [state, setState] = useState<'idle' | 'asking' | 'no'>('idle');
  if (state === 'no') return <p class="hint" role="status">{T.reminderBlocked}</p>;
  return (
    <button
      type="button"
      class="remind remind-off"
      disabled={state === 'asking'}
      onClick={() => {
        setState('asking');
        void onAsk().then((ok) => setState(ok ? 'idle' : 'no'));
      }}
    >
      <span class="bi">
        <Icon.plane />
      </span>
      {T.reminderTurnOn}
    </button>
  );
}
