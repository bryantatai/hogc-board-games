import type { ComponentChildren } from 'preact';
import { T } from '../copy.ts';
import { OfflineBanner } from './OfflineBanner.tsx';

/**
 * The black brand band (logo + name) above every screen, from the prototype's `mhead`. My games and Find draw their
 * own black header instead (band=false). `tabs` is the bottom tab bar.
 */
export function Shell({
  crew = false,
  band = true,
  tabs,
  children,
}: {
  crew?: boolean;
  band?: boolean;
  tabs?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <>
      {band && (
        <header class="mhead">
          <span class="logo" role="img" aria-label="Heart of God Church" />
          <span class="mhead-name">{T.brand}</span>
          {crew && <span class="crew-chip">{T.crew}</span>}
        </header>
      )}
      <OfflineBanner />
      <main class="scroll">{children}</main>
      {tabs}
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
  smile: () => sv('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14.5s1.3 1.8 3.5 1.8 3.5-1.8 3.5-1.8M9 9.5h.01M15 9.5h.01'),
  people: () => sv('M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.4c2.1.8 3.5 2.9 3.5 5.6'),
  close: () => sv('M6 6l12 12M18 6 6 18'),
  bag: () => sv('M5 8h14l-1.2 12H6.2zM9 8V6.5a3 3 0 0 1 6 0V8'),
  camera: () => sv('M4 8h3l1.6-2.4h6.8L17 8h3v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z'),
  image: () => sv('M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01'),
  del: () => sv('M9 5h11v14H9l-6-7zM12.5 9.5l5 5M17.5 9.5l-5 5'),
  scan: () => sv('M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M7 12h10'),
  search: () => sv('M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM16 16l5 5'),
  ret: () => sv('M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11'),
};
