// A small typed wrapper over window.Telegram.WebApp (https://core.telegram.org/bots/webapps).
// Every feature newer than Bot API 6.0 is checked with isVersionAtLeast, so older Telegram apps just skip it.
import { START_PARAM_PATTERN } from '../../shared/constants.ts';

export type HapticImpact = 'light' | 'medium' | 'heavy' | 'rigid' | 'soft';
export type HapticNotice = 'error' | 'success' | 'warning';

export interface BottomButtonParams {
  text?: string;
  color?: string;
  text_color?: string;
  is_active?: boolean;
  is_visible?: boolean;
}

export interface BottomButtonLike {
  setParams(params: BottomButtonParams): unknown;
  onClick(cb: () => void): unknown;
  offClick(cb: () => void): unknown;
  showProgress(leaveActive?: boolean): unknown;
  hideProgress(): unknown;
}

export interface BackButtonLike {
  show(): unknown;
  hide(): unknown;
  onClick(cb: () => void): unknown;
  offClick(cb: () => void): unknown;
}

/** The part of Telegram.WebApp this app uses. */
export interface WebAppLike {
  initData: string;
  initDataUnsafe: { start_param?: string; user?: { id: number; first_name?: string; allows_write_to_pm?: boolean } };
  version: string;
  platform: string;
  colorScheme: 'light' | 'dark';
  isVersionAtLeast(version: string): boolean;
  ready(): void;
  expand(): void;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  setBottomBarColor?(color: string): void;
  MainButton: BottomButtonLike;
  BackButton: BackButtonLike;
  HapticFeedback: {
    impactOccurred(style: HapticImpact): void;
    notificationOccurred(type: HapticNotice): void;
    selectionChanged(): void;
  };
  showScanQrPopup(params: { text?: string }, callback?: (data: string) => boolean | void): void;
  closeScanQrPopup(): void;
  onEvent(event: string, cb: () => void): void;
  offEvent(event: string, cb: () => void): void;
  openLink(url: string): void;
  openTelegramLink(url: string): void;
  /** 6.9+: Telegram's "allow the bot to message you?" popup. */
  requestWriteAccess?(callback?: (granted: boolean) => void): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: WebAppLike };
  }
}

/** Brand colours, from the member prototype (private/design/, local only). */
export const BRAND = { ink: '#111111', yellow: '#FFC72C' } as const;

/** What the app was opened with, captured once at startup before anything can change the address. */
export interface Launch {
  /** Opened inside Telegram with signed initData. */
  inTelegram: boolean;
  initData: string;
  /** "c_CDN-B", or "" when there is none or it isn't a valid start parameter. */
  startParam: string;
  version: string;
  platform: string;
  /** From Telegram, for display only (the server reads the signed initData). */
  firstName: string;
  userId: string;
  /** The bot may already message this person (they started the bot or allowed it before). */
  allowsWriteToPm: boolean;
}

export interface LocationSnapshot {
  hash: string;
  search: string;
}

/** Telegram passes launch data in the address hash (#tgWebAppStartParam=…); a plain link may use ?startapp=… */
export function startParamFromLocation(loc: LocationSnapshot): string {
  const fromHash = new URLSearchParams(loc.hash.replace(/^#/, '')).get('tgWebAppStartParam');
  const query = new URLSearchParams(loc.search);
  return fromHash ?? query.get('tgWebAppStartParam') ?? query.get('startapp') ?? '';
}

export function captureLaunch(wa: WebAppLike | undefined, loc: LocationSnapshot): Launch {
  const initData = wa?.initData ?? '';
  const raw = wa?.initDataUnsafe?.start_param || startParamFromLocation(loc);
  return {
    inTelegram: initData !== '',
    initData,
    startParam: START_PARAM_PATTERN.test(raw) ? raw : '',
    version: wa?.version ?? '',
    platform: wa?.platform ?? 'unknown',
    firstName: wa?.initDataUnsafe?.user?.first_name ?? '',
    userId: wa?.initDataUnsafe?.user?.id ? String(wa.initDataUnsafe.user.id) : '',
    allowsWriteToPm: wa?.initDataUnsafe?.user?.allows_write_to_pm === true,
  };
}

export interface MainButtonOptions {
  text: string;
  /** false → greyed out and not clickable. */
  active?: boolean;
  progress?: boolean;
  onClick?: () => void;
}

export interface Tg {
  launch: Launch;
  isVersionAtLeast(version: string): boolean;
  /** ready(), expand() and the colours. Call once, as soon as the first screen can paint. */
  init(): void;
  colorScheme(): 'light' | 'dark';
  onThemeChanged(cb: () => void): () => void;
  mainButton: { show(opts: MainButtonOptions): void; hide(): void };
  backButton: { show(onBack: () => void): void; hide(): void };
  /** Telegram's QR scanner (6.4+). False when this Telegram version has none. */
  canScan(): boolean;
  /**
   * Opens the scanner. `onText` gets each QR read and returns true to close the scanner (false keeps it open).
   * `onClose` runs when the person closes it (7.7+). Returns false when the scanner isn't available.
   */
  scanQr(hint: string, onText: (text: string) => boolean, onClose?: () => void): boolean;
  haptic: { impact(style?: HapticImpact): void; notify(type: HapticNotice): void; selection(): void };
  openLink(url: string): void;
  /** Asks to let the bot send reminders (6.9+). Returns false when this Telegram can't ask. */
  requestWriteAccess(onAnswer: (granted: boolean) => void): boolean;
}

export function createTg(wa: WebAppLike | undefined, loc: LocationSnapshot): Tg {
  const launch = captureLaunch(wa, loc);
  const atLeast = (v: string) => !!wa && wa.isVersionAtLeast(v);
  let mainHandler: (() => void) | null = null;
  let backHandler: (() => void) | null = null;

  const setMainHandler = (next: (() => void) | null) => {
    if (!wa) return;
    if (mainHandler) wa.MainButton.offClick(mainHandler);
    mainHandler = next;
    if (next) wa.MainButton.onClick(next);
  };

  return {
    launch,
    isVersionAtLeast: atLeast,

    init() {
      if (!wa) return;
      wa.ready();
      wa.expand();
      if (atLeast('6.1')) {
        wa.setBackgroundColor('secondary_bg_color');
        // Any #RRGGBB header colour needs 6.9; before that only the theme keys are allowed.
        wa.setHeaderColor(atLeast('6.9') ? BRAND.ink : 'bg_color');
      }
      if (atLeast('7.10')) wa.setBottomBarColor?.('secondary_bg_color');
    },

    colorScheme: () => wa?.colorScheme ?? 'light',

    onThemeChanged(cb) {
      if (!wa) return () => {};
      wa.onEvent('themeChanged', cb);
      return () => wa.offEvent('themeChanged', cb);
    },

    mainButton: {
      // MainButton exists from 6.0, the oldest version that runs this app.
      show({ text, active = true, progress = false, onClick }) {
        if (!wa) return;
        const dark = wa.colorScheme === 'dark';
        wa.MainButton.setParams({
          text,
          is_visible: true,
          is_active: active,
          color: active ? BRAND.yellow : dark ? '#3A3A3A' : '#EDEDEA',
          text_color: active ? BRAND.ink : dark ? '#9A9A96' : '#5E5E5A',
        });
        if (progress) wa.MainButton.showProgress(false);
        else wa.MainButton.hideProgress();
        setMainHandler(active ? (onClick ?? null) : null);
      },
      hide() {
        if (!wa) return;
        setMainHandler(null);
        wa.MainButton.hideProgress();
        wa.MainButton.setParams({ is_visible: false });
      },
    },

    backButton: {
      show(onBack) {
        if (!wa || !atLeast('6.1')) return;
        if (backHandler) wa.BackButton.offClick(backHandler);
        backHandler = onBack;
        wa.BackButton.onClick(onBack);
        wa.BackButton.show();
      },
      hide() {
        if (!wa || !atLeast('6.1')) return;
        if (backHandler) wa.BackButton.offClick(backHandler);
        backHandler = null;
        wa.BackButton.hide();
      },
    },

    canScan: () => atLeast('6.4'),

    scanQr(hint, onText, onClose) {
      if (!wa || !atLeast('6.4')) return false;
      const closedEvents = atLeast('7.7');
      const closed = () => {
        if (closedEvents) wa.offEvent('scanQrPopupClosed', closed);
        onClose?.();
      };
      if (closedEvents) wa.onEvent('scanQrPopupClosed', closed);
      wa.showScanQrPopup({ text: hint.slice(0, 64) }, (data) => {
        const done = onText(data);
        if (done && closedEvents) wa.offEvent('scanQrPopupClosed', closed);
        return done;
      });
      return true;
    },

    haptic: {
      impact(style = 'light') {
        if (atLeast('6.1')) wa!.HapticFeedback.impactOccurred(style);
      },
      notify(type) {
        if (atLeast('6.1')) wa!.HapticFeedback.notificationOccurred(type);
      },
      selection() {
        if (atLeast('6.1')) wa!.HapticFeedback.selectionChanged();
      },
    },

    requestWriteAccess(onAnswer) {
      if (!wa?.requestWriteAccess || !atLeast('6.9')) return false;
      wa.requestWriteAccess((granted) => onAnswer(granted === true));
      return true;
    },

    openLink(url) {
      if (wa && atLeast('6.1')) {
        if (/^https:\/\/t\.me\//i.test(url)) wa.openTelegramLink(url);
        else wa.openLink(url);
      } else {
        window.open(url, '_blank', 'noopener');
      }
    },
  };
}
