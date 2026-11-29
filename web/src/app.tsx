// The whole app as a few screens in a state variable (no URL routing, so Telegram's launch data in the address
// is never disturbed).
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { CopyView, Role } from '../../shared/api.ts';
import { codeFromScan, codeFromStartParam } from '../../shared/codes.ts';
import { trackPhases, type Api } from './api.ts';
import { Shell } from './components/Shell.tsx';
import { T } from './copy.ts';
import { useBackButton, useMainButton } from './hooks.ts';
import { CopyScreen } from './screens/CopyScreen.tsx';
import { HomeScreen, LoadingScreen, OutsideScreen, ProblemScreen, UnknownScreen, type ProblemKind } from './screens/OtherScreens.tsx';
import type { Launch, MainButtonOptions, Tg } from './tg.ts';

/** How the person got to a screen: straight from a sticker, or from the in-app scanner (then Back goes home). */
type From = 'start' | 'scan';

export type View =
  | { name: 'outside'; startParam: string }
  | { name: 'home' }
  | { name: 'loading'; code: string; slow: boolean; from: From }
  | { name: 'copy'; copy: CopyView; from: From }
  | { name: 'unknown'; shown: string; from: From }
  | { name: 'problem'; kind: ProblemKind; message?: string; code?: string; from: From };

export function firstView(launch: Launch, hasApi: boolean): View {
  if (!launch.inTelegram) return { name: 'outside', startParam: launch.startParam };
  if (!hasApi) return { name: 'problem', kind: 'setup', from: 'start' };
  if (!launch.startParam) return { name: 'home' };
  const code = codeFromStartParam(launch.startParam);
  if (!code) return { name: 'unknown', shown: launch.startParam.replace(/^c_/, '').slice(0, 20), from: 'start' };
  return { name: 'loading', code, slow: false, from: 'start' };
}

export function App({ tg, api }: { tg: Tg; api: Api | null }) {
  const [view, setView] = useState<View>(() => firstView(tg.launch, api !== null));
  const [role, setRole] = useState<Role>('member');
  const latest = useRef(0);

  const load = useCallback(
    (code: string, from: From) => {
      if (!api) return;
      const ticket = ++latest.current;
      const current = () => latest.current === ticket;
      setView({ name: 'loading', code, slow: false, from });
      void trackPhases(api.call('copy.get', { code }), (phase) => {
        if (!current()) return;
        if (phase === 'slow') setView((v) => (v.name === 'loading' ? { ...v, slow: true } : v));
        if (phase === 'stuck') setView({ name: 'problem', kind: 'unreachable', code, from });
      }).then((r) => {
        if (!current()) return;
        if (r.kind === 'ok') setView({ name: 'copy', copy: r.data, from });
        else if (r.kind === 'not_found') {
          tg.haptic.notify('warning');
          setView({ name: 'unknown', shown: code, from });
        } else if (r.kind === 'unauthorized') setView({ name: 'problem', kind: 'unauthorized', from });
        else if (r.kind === 'error' && r.code === 'error') setView({ name: 'problem', kind: 'server', message: r.message, code, from });
        else {
          tg.haptic.notify('error');
          setView({ name: 'problem', kind: 'unreachable', code, from });
        }
      });
    },
    [api, tg],
  );

  // First screen: a sticker start parameter loads that copy. Runs once, on start.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (view.name === 'loading') load(view.code, view.from);
  }, [view, load]);

  // Role (member / crew / IC) from the Crew tab.
  useEffect(() => {
    if (!api || !tg.launch.inTelegram) return;
    void api.call('session', {}).then((r) => {
      if (r.kind === 'ok') setRole(r.data.role);
    });
  }, [api, tg]);

  const scan = useCallback(() => {
    tg.scanQr(T.scanHint, (text) => {
      const code = codeFromScan(text);
      if (!code) {
        tg.haptic.notify('error');
        return false; // not one of our stickers: keep the scanner open
      }
      tg.haptic.impact('light');
      load(code, 'scan');
      return true;
    });
  }, [tg, load]);

  const goHome = useCallback(() => {
    latest.current++; // ignore any answer still on its way
    setView({ name: 'home' });
  }, []);

  let main: MainButtonOptions | null = null;
  if (view.name === 'home' && tg.canScan()) main = { text: T.scan, onClick: scan };
  if (view.name === 'copy' && view.copy.status === 'free') main = { text: T.borrowStep2, active: false };
  if (view.name === 'unknown' && tg.canScan()) main = { text: T.scanAnother, onClick: scan };
  if (view.name === 'problem' && view.code && (view.kind === 'unreachable' || view.kind === 'server')) {
    const { code, from } = view;
    main = { text: T.tryAgain, onClick: () => load(code, from) };
  }
  useMainButton(tg, main);
  useBackButton(tg, 'from' in view && view.from === 'scan' ? goHome : null);

  return (
    <Shell crew={role !== 'member'}>
      {view.name === 'outside' && <OutsideScreen startParam={view.startParam} />}
      {view.name === 'home' && <HomeScreen canScan={tg.canScan()} />}
      {view.name === 'loading' && <LoadingScreen slow={view.slow} />}
      {view.name === 'copy' && <CopyScreen copy={view.copy} />}
      {view.name === 'unknown' && <UnknownScreen shown={view.shown} />}
      {view.name === 'problem' && <ProblemScreen kind={view.kind} message={view.message} />}
    </Shell>
  );
}
