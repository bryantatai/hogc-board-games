// Start-up order matters: copy the address first (Telegram's launch data lives in it), then load the mock if asked,
// then render, then tell Telegram the app is ready.
import '@fontsource/anton/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import './styles.css';
import { render } from 'preact';
import { createApi, fetchTransport, type Transport } from './api.ts';
import { App, type Preboot } from './app.tsx';
import { loadApiUrl } from './config.ts';
import { createTg } from './tg.ts';

declare global {
  interface Window {
    /** Set by the head script in index.html: the boot call it sent, and for which sticker code ("" = none). */
    __hogcBoot?: Preboot;
  }
}

const snapshot = { hash: location.hash, search: location.search };

// ?mock=1 on localhost in `npm run dev` only. In a production build import.meta.env.DEV is false, so the mock
// code is dropped from the bundle entirely.
const mockMode =
  import.meta.env.DEV &&
  ['localhost', '127.0.0.1'].includes(location.hostname) &&
  new URLSearchParams(snapshot.search).get('mock') === '1';

async function start(): Promise<void> {
  let transport: Transport | null = null;
  if (mockMode) {
    const [{ installMockTelegram, mockOptions }, { createMockTransport }] = await Promise.all([
      import('./tg-mock.ts'),
      import('./mock-api.ts'),
    ]);
    installMockTelegram(mockOptions(snapshot.search, snapshot.hash));
    const q = new URLSearchParams(snapshot.search);
    transport = createMockTransport({
      delayMs: Number(q.get('delay')) || 0,
      asCrew: q.get('as') === 'crew' || q.get('as') === 'ic',
      asIc: q.get('as') === 'ic',
      asNew: q.get('as') === 'new',
      raceCode: q.get('race') ?? undefined,
      scale: (['on', 'heavy', 'far', 'stuck', 'empty', 'off'] as const).find((v) => v === q.get('scale')),
      weighBorrow: q.get('weigh') === '1',
    });
  }

  const tg = createTg(window.Telegram?.WebApp, snapshot);
  const applyScheme = () => {
    document.documentElement.dataset.scheme = tg.colorScheme();
  };
  applyScheme();
  tg.onThemeChanged(applyScheme);

  if (!transport && tg.launch.inTelegram) {
    const url = await loadApiUrl();
    if (url) transport = fetchTransport(url);
  }
  const api = transport ? createApi(transport, tg.launch.initData) : null;

  // The answer to the start-up call index.html already sent (see the head script there), if it sent one.
  const preboot = transport && !mockMode ? (window.__hogcBoot ?? null) : null;
  const root = document.getElementById('app')!;
  root.textContent = ''; // the static brand band from index.html
  render(<App tg={tg} api={api} preboot={preboot} />, root);
  tg.init();
}

void start();
