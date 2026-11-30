// The whole app as a few screens in a state variable (no URL routing, so Telegram's launch data in the address
// is never disturbed).
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { BorrowResult, CopyView, JoinPayload, Role, WriteAccess } from '../../shared/api.ts';
import { MSG, cleanCg } from '../../shared/borrow.ts';
import { codeFromScan, codeFromStartParam } from '../../shared/codes.ts';
import { makeRequestId, trackPhases, type Api } from './api.ts';
import { Message, Shell } from './components/Shell.tsx';
import { T } from './copy.ts';
import { useBackButton, useMainButton } from './hooks.ts';
import { BorrowedScreen, WelcomeScreen, type WelcomeForm } from './screens/BorrowScreens.tsx';
import { CopyScreen } from './screens/CopyScreen.tsx';
import { HomeScreen, LoadingScreen, OutsideScreen, ProblemScreen, UnknownScreen, type ProblemKind } from './screens/OtherScreens.tsx';
import type { Launch, MainButtonOptions, Tg } from './tg.ts';

/** How the person got to a screen: straight from a sticker, or from the in-app scanner (then Back goes home). */
type From = 'start' | 'scan';

/** A borrow that was sent: kept so "Check again" re-sends the same request id (the server answers it once). */
interface Pending {
  copy: CopyView;
  join?: JoinPayload;
  requestId: string;
  from: From;
}

export type View =
  | { name: 'outside'; startParam: string }
  | { name: 'home' }
  | { name: 'loading'; code: string; slow: boolean; from: From }
  | { name: 'copy'; copy: CopyView; from: From }
  | { name: 'welcome'; copy: CopyView; from: From }
  | { name: 'borrowed'; result: BorrowResult }
  | { name: 'taken'; message: string; from: From }
  | { name: 'unconfirmed'; pending: Pending; from: From }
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

const EMPTY_FORM: WelcomeForm = { cg: '', agree: false, rulesOpen: false, error: '' };

export function App({ tg, api }: { tg: Tg; api: Api | null }) {
  const [view, setView] = useState<View>(() => firstView(tg.launch, api !== null));
  const [role, setRole] = useState<Role>('member');
  /** null until the session call answers: Borrow then just tries, and the server says if the welcome is needed. */
  const [member, setMember] = useState<boolean | null>(null);
  const [writeAccess, setWriteAccess] = useState<WriteAccess>(tg.launch.allowsWriteToPm ? 'allowed' : 'unknown');
  const [form, setForm] = useState<WelcomeForm>(EMPTY_FORM);
  const [saving, setSaving] = useState<'busy' | 'slow' | null>(null);
  const latest = useRef(0);
  const asked = useRef(false);

  const load = useCallback(
    (code: string, from: From) => {
      if (!api) return;
      const ticket = ++latest.current;
      const current = () => latest.current === ticket;
      setSaving(null);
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

  // Who this is: member or first-timer, crew role, and whether reminders can reach them.
  useEffect(() => {
    if (!api || !tg.launch.inTelegram) return;
    void api.call('session', {}).then((r) => {
      if (r.kind !== 'ok') return;
      setRole(r.data.role);
      setMember(r.data.member);
      if (!tg.launch.allowsWriteToPm) setWriteAccess(r.data.writeAccess);
    });
  }, [api, tg]);

  /** After a borrow: ask once to let the bot send the reminder (SPEC US-BOR-03), and store the answer. */
  const askForReminders = useCallback(
    (current: WriteAccess) => {
      if (!api || current !== 'unknown' || tg.launch.allowsWriteToPm || asked.current) return;
      asked.current = true;
      tg.requestWriteAccess((granted) => {
        setWriteAccess(granted ? 'allowed' : 'denied');
        void api.call('member.writeAccess', { allowed: granted });
      });
    },
    [api, tg],
  );

  const borrow = useCallback(
    (pending: Pending) => {
      if (!api) return;
      const ticket = ++latest.current;
      const current = () => latest.current === ticket;
      const { copy, join, requestId, from } = pending;
      setSaving('busy');
      void trackPhases(api.call('loan.borrow', join ? { code: copy.code, join } : { code: copy.code }, requestId), (phase) => {
        if (!current()) return;
        if (phase === 'slow') setSaving('slow');
        if (phase === 'stuck') {
          setSaving(null);
          setView({ name: 'unconfirmed', pending, from });
        }
      }).then((r) => {
        if (!current()) return;
        setSaving(null);
        if (r.kind === 'ok') {
          tg.haptic.notify('success');
          setMember(true);
          setForm(EMPTY_FORM);
          setWriteAccess(r.data.writeAccess);
          setView({ name: 'borrowed', result: r.data });
          askForReminders(r.data.writeAccess);
        } else if (r.kind === 'conflict') {
          tg.haptic.notify('warning');
          setView({ name: 'taken', message: r.message, from });
        } else if (r.kind === 'forbidden') {
          setMember(false);
          setView({ name: 'welcome', copy, from });
        } else if (r.kind === 'not_found') {
          setView({ name: 'unknown', shown: copy.code, from });
        } else if (r.kind === 'unauthorized') {
          setView({ name: 'problem', kind: 'unauthorized', from });
        } else if (r.kind === 'error' && r.code === 'invalid' && join) {
          tg.haptic.notify('error');
          setForm((f) => ({ ...f, error: r.message || T.cgPlaceholder }));
        } else {
          tg.haptic.notify('error');
          setView({ name: 'unconfirmed', pending, from });
        }
      });
    },
    [api, tg, askForReminders],
  );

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
    setSaving(null);
    setView({ name: 'home' });
  }, []);

  const savingButton = (text: string): MainButtonOptions => ({ text: saving === 'slow' ? T.stillSaving : text, progress: true });

  let main: MainButtonOptions | null = null;
  if (view.name === 'home' && tg.canScan()) main = { text: T.scan, onClick: scan };
  if (view.name === 'copy' && view.copy.status === 'free') {
    const { copy, from } = view;
    main = saving
      ? savingButton(T.borrow)
      : {
          text: T.borrow,
          onClick: () => {
            if (member === false) setView({ name: 'welcome', copy, from });
            else borrow({ copy, requestId: makeRequestId(), from });
          },
        };
  }
  if (view.name === 'welcome' && !form.rulesOpen) {
    const { copy, from } = view;
    const cg = cleanCg(form.cg);
    main = saving
      ? savingButton(T.borrow)
      : {
          text: T.borrow,
          active: form.agree && cg !== null,
          onClick: () => cg && borrow({ copy, join: { cg }, requestId: makeRequestId(), from }),
        };
  }
  if (view.name === 'unconfirmed') {
    const { pending } = view;
    main = saving ? savingButton(T.checkAgain) : { text: T.checkAgain, onClick: () => borrow(pending) };
  }
  if ((view.name === 'unknown' || view.name === 'taken') && tg.canScan()) main = { text: T.scanAnother, onClick: scan };
  if (view.name === 'problem' && view.code && (view.kind === 'unreachable' || view.kind === 'server')) {
    const { code, from } = view;
    main = { text: T.tryAgain, onClick: () => load(code, from) };
  }
  useMainButton(tg, main);

  // Every screen except home leads back home, including a copy opened straight from a sticker.
  let back: (() => void) | null = view.name === 'home' || view.name === 'outside' || saving ? null : goHome;
  if (view.name === 'welcome' && !saving) {
    const { copy, from } = view;
    back = () => setView({ name: 'copy', copy, from });
  }
  if (view.name === 'borrowed') back = null;
  useBackButton(tg, back);

  return (
    <Shell crew={role !== 'member'}>
      {view.name === 'outside' && <OutsideScreen startParam={view.startParam} />}
      {view.name === 'home' && <HomeScreen canScan={tg.canScan()} />}
      {view.name === 'loading' && <LoadingScreen slow={view.slow} />}
      {view.name === 'copy' && <CopyScreen copy={view.copy} />}
      {view.name === 'welcome' && (
        <WelcomeScreen
          copy={view.copy}
          firstName={tg.launch.firstName}
          form={form}
          onChange={(next) => setForm((f) => ({ ...f, ...next }))}
        />
      )}
      {view.name === 'borrowed' && <BorrowedScreen result={view.result} reminder={writeAccess === 'allowed'} onDone={goHome} />}
      {view.name === 'taken' &&
        (view.message === MSG.missing ? (
          <Message icon="🧩" title={T.missing} hint={view.message} />
        ) : (
          <Message icon="🏃" title={T.takenTitle} hint={T.takenHint} />
        ))}
      {view.name === 'unconfirmed' && <Message icon="🤔" title={T.unconfirmedTitle} hint={T.unconfirmedHint} />}
      {view.name === 'unknown' && <UnknownScreen shown={view.shown} />}
      {view.name === 'problem' && <ProblemScreen kind={view.kind} message={view.message} />}
    </Shell>
  );
}
