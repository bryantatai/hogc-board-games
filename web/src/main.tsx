// Start-up order matters: copy the address first (Telegram's launch data lives in it), then load the mock if asked,
// then render, then tell Telegram the app is ready.
import '@fontsource/anton/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import './styles.css';
import { render } from 'preact';
import { createApi, fetchTransport, type Transport } from './api.ts';
import { App } from './app.tsx';
import { loadApiUrl } from './config.ts';
import { createTg } from './tg.ts';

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
      asCrew: q.get('as') === 'crew',
      asNew: q.get('as') === 'new',
      raceCode: q.get('race') ?? undefined,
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

  render(<App tg={tg} api={api} />, document.getElementById('app')!);
  tg.init();
}

void start();
