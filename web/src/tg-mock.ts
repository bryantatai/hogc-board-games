// DEV ONLY (loaded with ?mock=1 on localhost; never part of the production build).
// A stand-in for Telegram.WebApp: a fake signed-in user, Telegram-like light and dark themes, and Telegram's
// header and bottom MainButton drawn on the page so screens can be tried and screenshotted in a normal browser.
//
// Address options:  ?mock=1  &theme=dark  &tgv=6.0 (pretend Telegram version)  &as=crew  &delay=4000 (slow API)
//                   &scan=<text> (what the scanner "reads")  #tgWebAppStartParam=c_CDN-B (the sticker)
//                   &as=new (first time)  &race=CDN-B (someone takes it first)  &pm=0 (bot can't message yet)
//                   &wa=deny (answer "no" to Telegram's allow-messages popup)
import type { BackButtonLike, BottomButtonLike, BottomButtonParams, HapticImpact, HapticNotice, WebAppLike } from './tg.ts';

export interface MockOptions {
  theme: 'light' | 'dark';
  version: string;
  startParam: string;
  scan: string | null;
  /** allows_write_to_pm in the mock user. */
  pm: boolean;
  /** The answer to requestWriteAccess. */
  writeAccessAnswer: boolean;
}

export const MOCK_USER = { id: 100000001, first_name: 'Jia Hui', username: 'jiahui_test', language_code: 'en', allows_write_to_pm: true };

const THEMES: Record<'light' | 'dark', Record<string, string>> = {
  // Light uses the prototype's colours, so the mock looks like the design.
  light: {
    bg_color: '#ffffff', secondary_bg_color: '#f5f5f3', section_bg_color: '#ffffff', text_color: '#111111',
    hint_color: '#8e8e93', subtitle_text_color: '#6d6d72', link_color: '#2481cc', button_color: '#2481cc',
    button_text_color: '#ffffff', header_bg_color: '#ffffff', bottom_bar_bg_color: '#f5f5f3',
    accent_text_color: '#2481cc', section_header_text_color: '#6d6d72', destructive_text_color: '#e53935',
  },
  // Dark is close to Telegram's night theme.
  dark: {
    bg_color: '#212121', secondary_bg_color: '#181818', section_bg_color: '#2a2a2a', text_color: '#ffffff',
    hint_color: '#aaaaaa', subtitle_text_color: '#aaaaaa', link_color: '#8774e1', button_color: '#8774e1',
    button_text_color: '#ffffff', header_bg_color: '#212121', bottom_bar_bg_color: '#181818',
    accent_text_color: '#8774e1', section_header_text_color: '#8774e1', destructive_text_color: '#ee686f',
  },
};

const HEADER_H = 56;
const BAR_H = 72;

export function mockOptions(search: string, hash: string): MockOptions {
  const q = new URLSearchParams(search);
  const h = new URLSearchParams(hash.replace(/^#/, ''));
  return {
    theme: q.get('theme') === 'dark' ? 'dark' : 'light',
    version: q.get('tgv') ?? '8.0',
    startParam: h.get('tgWebAppStartParam') ?? q.get('startapp') ?? '',
    scan: q.get('scan'),
    pm: q.get('pm') !== '0',
    writeAccessAnswer: q.get('wa') !== 'deny',
  };
}

function versionAtLeast(have: string, want: string): boolean {
  const a = have.split('.').map(Number);
  const b = want.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return true;
}

/** Calls the app made, for Playwright to check (e.g. "setHeaderColor:#111111"). */
declare global {
  interface Window {
    __tgMockCalls?: string[];
  }
}

export function installMockTelegram(opts: MockOptions): WebAppLike {
  const scans = opts.scan?.split(',') ?? [];
  const calls: string[] = (window.__tgMockCalls = []);
  const log = (s: string) => calls.push(s);
  const listeners = new Map<string, Set<() => void>>();
  const emit = (event: string) => listeners.get(event)?.forEach((cb) => cb());
  let scheme: 'light' | 'dark' = opts.theme;
  let headerColor = 'bg_color';
  let bottomBarColor = 'bottom_bar_bg_color';
  const resolve = (c: string) => THEMES[scheme][c] ?? c;

  // ---- chrome: Telegram's header and bottom bar, drawn on the page ----
  const style = document.createElement('style');
  style.textContent = `
    #tgm-head{position:fixed;left:0;right:0;top:0;height:${HEADER_H}px;display:flex;align-items:center;gap:8px;padding:0 10px;z-index:1000;font:600 16px system-ui,sans-serif}
    #tgm-head button{font:inherit;color:inherit;background:none;border:0;padding:8px 6px;cursor:pointer}
    #tgm-head b{flex:1;text-align:center;font-weight:700}
    #tgm-theme{font-size:22px!important;min-width:44px}
    #tgm-bar{position:fixed;left:0;right:0;bottom:0;height:${BAR_H}px;padding:8px 16px 12px;z-index:1000;display:none}
    #tgm-main{width:100%;height:100%;border:0;border-radius:12px;font:700 16px system-ui,sans-serif;display:flex;align-items:center;justify-content:center;gap:10px}
    #tgm-main[aria-disabled="true"]{cursor:not-allowed}
    #tgm-main i{width:18px;height:18px;border-radius:50%;border:3px solid currentColor;border-right-color:transparent;animation:tgmspin .8s linear infinite;display:none}
    #tgm-main.busy i{display:inline-block}
    @keyframes tgmspin{to{transform:rotate(1turn)}}
    body{padding-top:${HEADER_H}px}`;
  document.head.appendChild(style);

  const head = document.createElement('div');
  head.id = 'tgm-head';
  head.innerHTML = `<button id="tgm-back" type="button">✕ Close</button><b>HOGC Board Games</b><button id="tgm-theme" type="button" title="Switch light / dark (mock)">◐</button>`;
  const bar = document.createElement('div');
  bar.id = 'tgm-bar';
  bar.innerHTML = `<button id="tgm-main" type="button"><i></i><span></span></button>`;
  document.body.append(head, bar);
  const backBtn = head.querySelector<HTMLButtonElement>('#tgm-back')!;
  const mainBtn = bar.querySelector<HTMLButtonElement>('#tgm-main')!;
  const mainText = mainBtn.querySelector('span')!;

  const main: Required<BottomButtonParams> & { progress: boolean } = {
    text: 'Continue', color: '', text_color: '', is_active: true, is_visible: false, progress: false,
  };
  const mainHandlers = new Set<() => void>();
  const backHandlers = new Set<() => void>();
  let backVisible = false;

  function paint() {
    const root = document.documentElement.style;
    for (const [k, v] of Object.entries(THEMES[scheme])) root.setProperty(`--tg-theme-${k.replace(/_/g, '-')}`, v);
    root.setProperty('--tg-color-scheme', scheme);
    const stable = window.innerHeight - HEADER_H - (main.is_visible ? BAR_H : 0);
    root.setProperty('--tg-viewport-height', `${stable}px`);
    root.setProperty('--tg-viewport-stable-height', `${stable}px`);
    for (const side of ['top', 'bottom', 'left', 'right']) {
      root.setProperty(`--tg-safe-area-inset-${side}`, '0px');
      root.setProperty(`--tg-content-safe-area-inset-${side}`, '0px');
    }
    const headBg = resolve(headerColor);
    head.style.background = headBg;
    head.style.color = isDark(headBg) ? '#ffffff' : '#000000';
    bar.style.background = resolve(bottomBarColor);
    bar.style.display = main.is_visible ? 'block' : 'none';
    mainBtn.style.background = main.color || THEMES[scheme].button_color!;
    mainBtn.style.color = main.text_color || THEMES[scheme].button_text_color!;
    mainBtn.setAttribute('aria-disabled', String(!main.is_active));
    mainBtn.classList.toggle('busy', main.progress);
    mainText.textContent = main.text;
    backBtn.textContent = backVisible ? '‹ Back' : '✕ Close';
  }

  mainBtn.addEventListener('click', () => {
    if (main.is_active && !main.progress) mainHandlers.forEach((cb) => cb());
  });
  backBtn.addEventListener('click', () => {
    if (backVisible) backHandlers.forEach((cb) => cb());
  });
  head.querySelector('#tgm-theme')!.addEventListener('click', () => {
    scheme = scheme === 'light' ? 'dark' : 'light';
    wa.colorScheme = scheme;
    paint();
    emit('themeChanged');
  });
  window.addEventListener('resize', () => {
    paint();
    emit('viewportChanged');
  });

  const mockUser = { ...MOCK_USER, allows_write_to_pm: opts.pm };
  const user = encodeURIComponent(JSON.stringify(mockUser));
  const authDate = Math.floor(Date.now() / 1000);
  const initData =
    `user=${user}&chat_instance=-1&chat_type=sender&auth_date=${authDate}` +
    (opts.startParam ? `&start_param=${encodeURIComponent(opts.startParam)}` : '') +
    '&hash=mock-not-signed';

  const MainButton: BottomButtonLike = {
    setParams(p) {
      Object.assign(main, Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)));
      log(`MainButton.setParams:${JSON.stringify(p)}`);
      paint();
    },
    onClick: (cb) => mainHandlers.add(cb),
    offClick: (cb) => mainHandlers.delete(cb),
    showProgress() {
      main.progress = true;
      paint();
    },
    hideProgress() {
      main.progress = false;
      paint();
    },
  };
  const BackButton: BackButtonLike = {
    show() {
      backVisible = true;
      paint();
    },
    hide() {
      backVisible = false;
      paint();
    },
    onClick: (cb) => backHandlers.add(cb),
    offClick: (cb) => backHandlers.delete(cb),
  };

  const wa: WebAppLike = {
    initData,
    initDataUnsafe: { start_param: opts.startParam || undefined, user: mockUser },
    version: opts.version,
    platform: 'mock',
    colorScheme: scheme,
    isVersionAtLeast: (v) => versionAtLeast(opts.version, v),
    ready: () => log('ready'),
    expand: () => log('expand'),
    setHeaderColor(c) {
      log(`setHeaderColor:${c}`);
      headerColor = c;
      paint();
    },
    setBackgroundColor(c) {
      log(`setBackgroundColor:${c}`);
      document.documentElement.style.background = resolve(c);
    },
    setBottomBarColor(c) {
      log(`setBottomBarColor:${c}`);
      bottomBarColor = c;
      paint();
    },
    MainButton,
    BackButton,
    HapticFeedback: {
      impactOccurred: (s: HapticImpact) => log(`haptic:impact:${s}`),
      notificationOccurred: (t: HapticNotice) => log(`haptic:notify:${t}`),
      selectionChanged: () => log('haptic:selection'),
    },
    showScanQrPopup(params, callback) {
      log(`showScanQrPopup:${params.text ?? ''}`);
      // Several stickers, one per scan: &scan=SPL-A,AVL-A (the last one repeats).
      const next = scans.length > 1 ? scans.shift()! : (scans[0] ?? null);
      const text = next ?? window.prompt(`Mock scanner: ${params.text ?? ''}`, 'https://bryantatai.github.io/hogc-board-games/c/CDN-B');
      if (text === null) emit('scanQrPopupClosed');
      else if (callback?.(text) !== true) emit('scanQrPopupClosed');
    },
    closeScanQrPopup: () => log('closeScanQrPopup'),
    onEvent(event, cb) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
    },
    offEvent: (event, cb) => listeners.get(event)?.delete(cb),
    openLink: (url) => log(`openLink:${url}`),
    openTelegramLink: (url) => log(`openTelegramLink:${url}`),
    requestWriteAccess(callback) {
      log('requestWriteAccess');
      setTimeout(() => callback?.(opts.writeAccessAnswer), 50);
    },
  };

  paint();
  window.Telegram = { WebApp: wa };
  return wa;
}

function isDark(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1]!, 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 140;
}
