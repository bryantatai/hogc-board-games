import { describe, expect, it, vi } from 'vitest';
import { captureLaunch, createTg, startParamFromLocation, type WebAppLike } from './tg.ts';

function fakeWebApp(version: string, over: Partial<WebAppLike> = {}) {
  const calls: string[] = [];
  const events = new Map<string, () => void>();
  const rec = (name: string) => (...args: unknown[]) => {
    calls.push(args.length ? `${name}:${args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(',')}` : name);
  };
  let scanCallback: ((data: string) => boolean | void) | undefined;
  const wa: WebAppLike = {
    initData: 'user=%7B%22id%22%3A1%7D&hash=x',
    initDataUnsafe: { start_param: 'c_CDN-B' },
    version,
    platform: 'ios',
    colorScheme: 'light',
    isVersionAtLeast: (v) => {
      const [a, b] = [version.split('.').map(Number), v.split('.').map(Number)];
      return (a[0]! - b[0]! || a[1]! - b[1]!) >= 0;
    },
    ready: rec('ready'),
    expand: rec('expand'),
    setHeaderColor: rec('setHeaderColor'),
    setBackgroundColor: rec('setBackgroundColor'),
    setBottomBarColor: rec('setBottomBarColor'),
    MainButton: {
      setParams: rec('MainButton.setParams'),
      onClick: rec('MainButton.onClick'),
      offClick: rec('MainButton.offClick'),
      showProgress: rec('MainButton.showProgress'),
      hideProgress: rec('MainButton.hideProgress'),
    },
    BackButton: { show: rec('BackButton.show'), hide: rec('BackButton.hide'), onClick: rec('BackButton.onClick'), offClick: rec('BackButton.offClick') },
    HapticFeedback: { impactOccurred: rec('impact'), notificationOccurred: rec('notify'), selectionChanged: rec('selection') },
    showScanQrPopup: (p, cb) => {
      calls.push(`showScanQrPopup:${p.text}`);
      scanCallback = cb;
    },
    closeScanQrPopup: rec('closeScanQrPopup'),
    onEvent: (e, cb) => {
      calls.push(`onEvent:${e}`);
      events.set(e, cb);
    },
    offEvent: (e) => {
      calls.push(`offEvent:${e}`);
      events.delete(e);
    },
    openLink: rec('openLink'),
    openTelegramLink: rec('openTelegramLink'),
    ...over,
  };
  return { wa, calls, events, scan: (data: string) => scanCallback?.(data) };
}

const loc = { hash: '', search: '' };

describe('launch capture', () => {
  it('takes initData and start_param from Telegram', () => {
    const { wa } = fakeWebApp('8.0');
    expect(captureLaunch(wa, loc)).toMatchObject({ inTelegram: true, startParam: 'c_CDN-B', version: '8.0' });
  });

  it('falls back to the address: #tgWebAppStartParam or ?startapp', () => {
    expect(startParamFromLocation({ hash: '#tgWebAppData=x&tgWebAppStartParam=c_ABC-A', search: '' })).toBe('c_ABC-A');
    expect(startParamFromLocation({ hash: '', search: '?startapp=c_ABC-B' })).toBe('c_ABC-B');
    expect(captureLaunch(undefined, { hash: '', search: '?startapp=c_ABC-B' })).toMatchObject({ inTelegram: false, startParam: 'c_ABC-B' });
  });

  it('drops a start parameter Telegram would never send', () => {
    expect(captureLaunch(undefined, { hash: '', search: '?startapp=<script>' }).startParam).toBe('');
  });

  it('is not "in Telegram" without initData (e.g. a plain browser with the Telegram script)', () => {
    const { wa } = fakeWebApp('6.0', { initData: '' });
    expect(captureLaunch(wa, loc).inTelegram).toBe(false);
  });
});

describe('init and version gates', () => {
  it('8.0: ready, expand, brand header, theme background and bottom bar', () => {
    const { wa, calls } = fakeWebApp('8.0');
    createTg(wa, loc).init();
    expect(calls).toEqual(['ready', 'expand', 'setBackgroundColor:secondary_bg_color', 'setHeaderColor:#111111', 'setBottomBarColor:secondary_bg_color']);
  });

  it('6.1–6.8: header only accepts theme keys; no bottom bar colour before 7.10', () => {
    const { wa, calls } = fakeWebApp('6.4');
    createTg(wa, loc).init();
    expect(calls).toEqual(['ready', 'expand', 'setBackgroundColor:secondary_bg_color', 'setHeaderColor:bg_color']);
  });

  it('6.0: no colours, back button, haptics or scanner', () => {
    const { wa, calls } = fakeWebApp('6.0');
    const tg = createTg(wa, loc);
    tg.init();
    tg.backButton.show(() => {});
    tg.haptic.impact();
    tg.haptic.notify('success');
    expect(tg.canScan()).toBe(false);
    expect(tg.scanQr('x', () => true)).toBe(false);
    expect(calls).toEqual(['ready', 'expand']);
  });

  it('does nothing at all outside Telegram', () => {
    const tg = createTg(undefined, loc);
    expect(() => {
      tg.init();
      tg.mainButton.show({ text: 'x' });
      tg.mainButton.hide();
      tg.backButton.show(() => {});
      tg.haptic.impact();
    }).not.toThrow();
  });
});

describe('MainButton', () => {
  it('shows an active yellow button with one click handler at a time', () => {
    const { wa, calls } = fakeWebApp('8.0');
    const tg = createTg(wa, loc);
    const first = vi.fn();
    tg.mainButton.show({ text: 'Scan', onClick: first });
    tg.mainButton.show({ text: 'Scan again', onClick: vi.fn() });
    expect(calls).toContain('MainButton.setParams:{"text":"Scan","is_visible":true,"is_active":true,"color":"#FFC72C","text_color":"#111111"}');
    expect(calls.filter((c) => c.startsWith('MainButton.offClick'))).toHaveLength(1);
  });

  it('a disabled button gets no handler and grey colours', () => {
    const { wa, calls } = fakeWebApp('8.0');
    createTg(wa, loc).mainButton.show({ text: 'Borrow (step 2)', active: false, onClick: vi.fn() });
    expect(calls).toContain('MainButton.setParams:{"text":"Borrow (step 2)","is_visible":true,"is_active":false,"color":"#EDEDEA","text_color":"#5E5E5A"}');
    expect(calls.some((c) => c.startsWith('MainButton.onClick'))).toBe(false);
  });
});

describe('scanner', () => {
  it('returns true from the callback to close, and listens for the close event on 7.7+', () => {
    const { wa, calls, events, scan } = fakeWebApp('7.7');
    const tg = createTg(wa, loc);
    const onClose = vi.fn();
    expect(tg.scanQr('Scan the QR sticker on the box', (t) => t === 'good', onClose)).toBe(true);
    expect(calls).toContain('onEvent:scanQrPopupClosed');
    expect(scan('bad')).toBe(false);
    expect(scan('good')).toBe(true);
    expect(events.has('scanQrPopupClosed')).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('calls onClose when the person closes the scanner', () => {
    const { wa, events } = fakeWebApp('8.0');
    const onClose = vi.fn();
    createTg(wa, loc).scanQr('x', () => false, onClose);
    events.get('scanQrPopupClosed')!();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('6.4–7.6: scanner without the close event', () => {
    const { wa, calls } = fakeWebApp('6.4');
    expect(createTg(wa, loc).scanQr('x', () => true)).toBe(true);
    expect(calls.some((c) => c.startsWith('onEvent'))).toBe(false);
  });
});
