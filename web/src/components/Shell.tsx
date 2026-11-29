import type { ComponentChildren } from 'preact';
import { T } from '../copy.ts';

/** The black brand band (logo + name) above every screen, from the prototype's `mhead`. */
export function Shell({ crew = false, children }: { crew?: boolean; children: ComponentChildren }) {
  return (
    <>
      <header class="mhead">
        <span class="logo" role="img" aria-label="Heart of God Church" />
        <span class="mhead-name">{T.brand}</span>
        {crew && <span class="crew-chip">{T.crew}</span>}
      </header>
      <main class="scroll">{children}</main>
    </>
  );
}

/** A big round emoji, a headline and one line of help: unknown sticker, outside Telegram, problems, home. */
export function Message({
  icon,
  title,
  hint,
  children,
}: {
  icon: ComponentChildren;
  title: string;
  hint?: string;
  children?: ComponentChildren;
}) {
  return (
    <div class="verdict">
      <div class="vbig" aria-hidden="true">
        {icon}
      </div>
      <h1>{title}</h1>
      {hint && <p class="hint">{hint}</p>}
      {children}
    </div>
  );
}

const sv = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export const Icon = {
  check: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M5 12.5 9.5 17 19 7.5" />
    </svg>
  ),
  pin: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21.5s7-7.2 7-12.5a7 7 0 0 0-14 0c0 5.3 7 12.5 7 12.5z" fill="currentColor" />
      <circle cx="12" cy="9" r="2.6" fill="#fff" />
    </svg>
  ),
  plane: () => sv('M21 4 3 11.2l6.2 2.2L19 7l-7.8 7.6.6 5.4 3.1-3.6 4.1 3.1z'),
};
