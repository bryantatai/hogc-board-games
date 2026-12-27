// The whole app as a few screens in a state variable (no URL routing, so Telegram's launch data in the address
// is never disturbed).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Browse, BrowseGame, BorrowResult, CopyView, JoinPayload, MyLoan, ReturnResult, Role, WriteAccess } from '../../shared/api.ts';
import { MOST_AT_ONCE, MSG, cleanCg } from '../../shared/borrow.ts';
import { RMSG } from '../../shared/returns.ts';
import { codeFromScan, codeFromStartParam } from '../../shared/codes.ts';
import { basics } from 'virtual:hogc-covers';
import type { BootData } from '../../shared/api.ts';
import { makeRequestId, toResult, trackPhases, type Api, type ApiResult } from './api.ts';
import { bagOnly, isWeighed, weightsFor, type Before } from './before.ts';
import { readCachedBrowse, readCachedSession, writeCachedBrowse, writeCachedSession } from './browse-cache.ts';
import { Message, Shell } from './components/Shell.tsx';
import { CoverContext } from './components/Cover.tsx';
import { T } from './copy.ts';
import { useBackButton, useMainButton } from './hooks.ts';
import { BorrowedScreen, WelcomeScreen, type WelcomeForm } from './screens/BorrowScreens.tsx';
import { CopyScreen } from './screens/CopyScreen.tsx';
import { DashboardScreen, type DashSub } from './screens/DashboardScreen.tsx';
import { MomentPost, MomentsStrip, type MomentForm } from './screens/MomentScreens.tsx';
import { BagStrip, DueSheet, todaySgt } from './screens/BagAndDue.tsx';
import { FindScreen, MyGamesScreen, SpotScreen, TabBar } from './screens/BrowseScreens.tsx';
import { InfoRow, PhotoCheck, PhotoTake, ReturnIntro, ReturnedScreen, WeightPad, pressKey, typedGrams } from './screens/ReturnScreens.tsx';
import { WeighFirst, WeighedMark } from './screens/WeighFirst.tsx';
import type { Shrunk } from './photo.ts';
import { CgSuggest } from './components/CgSuggest.tsx';
import { inviteFromStartParam } from '../../shared/team.ts';
import { JoinScreen, LoadingScreen, OutsideScreen, ProblemScreen, UnknownScreen, type KnownGame, type ProblemKind } from './screens/OtherScreens.tsx';
import type { Launch, MainButtonOptions, Tg } from './tg.ts';

/** How the person got to a screen: straight from a sticker, or from the in-app scanner (then Back goes home). */
type From = 'start' | 'scan';

/** A borrow that was sent: kept so "Check again" re-sends the same request id (the server answers it once). */
interface Pending {
  /** The games to borrow together (one or more). */
  copies: CopyView[];
  join?: JoinPayload;
  requestId: string;
  from: From;
  dueOn: string;
  weights: Before;
}

/** How long the line about Telegram's pop-up shows before the pop-up opens: long enough to read it. */
const EXPLAIN_MS = 2500;

/** A return in progress: which copy, whose loan, the typed grams (or the Weigh now id) and then the photo. */
interface Ret {
  copy: CopyView;
  from: From;
  forThem: boolean;
  photo: Shrunk | null;
  typed: string;
  /** Connected scale: the id Weigh now gave back (null until weighed). */
  weighId: string | null;
  /** Connected scale: Weigh now found the scale off, so crew will check the photo. */
  scaleOff: boolean;
  /** Connected scale: why the last Weigh now didn't work. */
  note: string;
  /** Started from the crew dashboard: the page to go back to (Back, and Done once it is returned). */
  dash?: DashSub;
}

const newRet = (copy: CopyView, from: From, forThem: boolean): Ret => ({ copy, from, forThem, photo: null, typed: '', weighId: null, scaleOff: false, note: '' });

/** Weighing a copy before borrowing it, and what the person tapped to get here. */
interface Weigh {
  name: 'before';
  copy: CopyView;
  from: From;
  next: 'borrow' | 'add' | 'lend';
  /** The number pad is showing (kitchen scale, or the connected scale is off). */
  pad: boolean;
  typed: string;
  /** Weigh now found the scale off. */
  scaleOff: boolean;
  note: string;
}

export type View =
  | { name: 'outside'; startParam: string }
  | { name: 'home' }
  | { name: 'find'; q: string; mood: string | null }
  | { name: 'spot'; game: BrowseGame; q: string; mood: string | null; fromHome?: boolean }
  | { name: 'loading'; code: string; slow: boolean; from: From }
  | { name: 'copy'; copy: CopyView; from: From }
  | { name: 'welcome'; copy: CopyView; from: From }
  | { name: 'borrowed'; results: BorrowResult[]; failed: { code: string; title: string; message: string }[] }
  | { name: 'taken'; message: string; from: From }
  | Weigh
  | { name: 'unconfirmed'; retry: () => void; from: From }
  | { name: 'return'; ret: Ret }
  | { name: 'photo'; ret: Ret }
  | { name: 'weight'; ret: Ret }
  | { name: 'returned'; result: ReturnResult; dash?: DashSub }
  | { name: 'retry'; ret: Ret; triesLeft: number }
  | { name: 'crewcheck'; dash?: boolean }
  | { name: 'dashboard'; sub?: DashSub | null }
  | { name: 'moment'; code: string; title: string; form: MomentForm; requestId: string }
  | { name: 'momentDone'; title: string }
  | { name: 'lend'; copy: CopyView; from: From; person: string; cg: string; error: string; requestId: string }
  | { name: 'lent'; person: string; title: string }
  | { name: 'note'; icon: string; title: string; hint: string; from: From; again?: () => void }
  | { name: 'unknown'; shown: string; from: From }
  | { name: 'join'; invite: string; requestId: string; state: 'ask' | 'joined' | 'already' | 'bad'; message: string }
  | { name: 'problem'; kind: ProblemKind; message?: string; code?: string; from: From };

export function firstView(launch: Launch, hasApi: boolean): View {
  if (!launch.inTelegram) return { name: 'outside', startParam: launch.startParam };
  if (!hasApi) return { name: 'problem', kind: 'setup', from: 'start' };
  if (!launch.startParam) return { name: 'home' };
  const invite = inviteFromStartParam(launch.startParam);
  if (invite) return { name: 'join', invite, requestId: makeRequestId(), state: 'ask', message: '' };
  const code = codeFromStartParam(launch.startParam);
  if (!code) return { name: 'unknown', shown: launch.startParam.replace(/^c_/, '').slice(0, 20), from: 'start' };
  return { name: 'loading', code, slow: false, from: 'start' };
}

/** Which dashboard page is showing, for its scroll position. */
const dashKey = (sub: DashSub) => `dashboard|${sub.kind}${sub.kind === 'history' ? `|${sub.filter.page}` : sub.kind === 'guide' ? `|${sub.id}` : ''}`;

const EMPTY_FORM: WelcomeForm = { cg: '', agree: false, rulesOpen: false, error: '' };

/**
 * The start-up call that index.html sent before this code had loaded: for which sticker code ("" = none), and the
 * server's JSON reply (null when it couldn't be fetched; the app then asks again itself).
 */
export interface Preboot {
  code: string;
  reply: Promise<unknown>;
}

/** The game behind a sticker code, if this phone already knows it: the last visit's list, else the built-in one. */
export function knownGame(code: string, browse: Browse | null): KnownGame | null {
  const gameId = code.split('-')[0] ?? '';
  const seen = browse?.games.find((g) => g.gameId === gameId);
  if (seen) return seen;
  const built = basics[gameId];
  return built ? { gameId, ...built } : null;
}

/** My games right after a borrow, before the server's fresh list arrives: the new loans are in, the shelf counts down. */
export function withBorrowed(b: Browse, results: BorrowResult[]): Browse {
  const fresh = results.filter((r) => !b.mine.some((l) => l.code === r.code));
  if (fresh.length === 0) return b;
  const taken = new Map<string, number>();
  for (const r of fresh) taken.set(r.gameId, (taken.get(r.gameId) ?? 0) + 1);
  return {
    ...b,
    mine: [...b.mine, ...fresh.map((r): MyLoan => ({ loanId: r.loanId, code: r.code, title: r.title, gameId: r.gameId, dueOn: r.dueOn, overdueDays: 0, ...(r.howto ? { howto: r.howto } : {}) }))],
    games: b.games.map((g) => (taken.has(g.gameId) ? { ...g, free: Math.max(0, g.free - taken.get(g.gameId)!) } : g)),
  };
}

/** My games right after a return that passed the check: that loan is gone and the copy is back on the shelf. */
export function withReturned(b: Browse, code: string, gameId: string): Browse {
  if (!b.mine.some((l) => l.code === code)) return b;
  return {
    ...b,
    mine: b.mine.filter((l) => l.code !== code),
    games: b.games.map((g) => (g.gameId === gameId ? { ...g, free: Math.min(g.total, g.free + 1) } : g)),
  };
}

export function App({ tg, api, preboot = null }: { tg: Tg; api: Api | null; preboot?: Preboot | null }) {
  const [view, setView] = useState<View>(() => firstView(tg.launch, api !== null));
  // Who this was last time on this phone (crew chip, member or not) shows at once; the server's answer replaces it.
  const lastSession = useMemo(() => readCachedSession(tg.launch.userId), [tg]);
  const [role, setRole] = useState<Role>(lastSession?.role ?? 'member');
  /** Returns use the connected scale (Weigh now) instead of a typed weight. */
  const [scaleReturns, setScaleReturns] = useState(lastSession?.scaleReturns === true);
  /** Each game is weighed before it is borrowed. */
  const [weighBorrow, setWeighBorrow] = useState(lastSession?.weighBorrow === true);
  /** Games in one Borrow. */
  const [maxBag, setMaxBag] = useState(lastSession?.maxGames ?? MOST_AT_ONCE);
  /** The weighings of the copy on screen and the games in the bag. */
  const [before, setBefore] = useState<Before>({});
  /** null until the session call answers: Borrow then just tries, and the server says if the welcome is needed. */
  const [member, setMember] = useState<boolean | null>(lastSession?.member ? true : null);
  const [writeAccess, setWriteAccess] = useState<WriteAccess>(tg.launch.allowsWriteToPm ? 'allowed' : 'unknown');
  const [form, setForm] = useState<WelcomeForm>(EMPTY_FORM);
  const [saving, setSaving] = useState<'busy' | 'slow' | null>(null);
  // Several games at once, and the return day (default: tonight).
  const [bag, setBag] = useState<CopyView[]>([]);
  const bagRef = useRef(bag);
  bagRef.current = bag;
  const [dueOn, setDueOn] = useState(todaySgt);
  /** Borrow was tapped: the return-day popup is open for these games. */
  const [askDue, setAskDue] = useState<Omit<Pending, 'dueOn' | 'weights'> | null>(null);
  const openDue = (p: Omit<Pending, 'dueOn' | 'weights'>) => {
    setDueOn(todaySgt());
    setAskDue(p);
  };
  const latest = useRef(0);
  // My games and Find show the last visit's data at once (this phone, this person), then refresh.
  const [browse, setBrowseState] = useState<Browse | null>(() => readCachedBrowse(tg.launch.userId));
  const [browseLoading, setBrowseLoading] = useState(false);
  const browseRef = useRef(browse);
  browseRef.current = browse;
  const setBrowse = useCallback(
    (b: Browse) => {
      setBrowseState(b);
      writeCachedBrowse(tg.launch.userId, b);
    },
    [tg],
  );

  /** Catalogue + my loans for My games and Find. Refreshed whenever the person comes back to them. */
  const loadBrowse = useCallback(() => {
    if (!api || !tg.launch.inTelegram) return;
    setBrowseLoading(true);
    void api.call('browse', {}).then((r) => {
      setBrowseLoading(false);
      if (r.kind === 'ok') setBrowse(r.data);
    });
  }, [api, tg, setBrowse]);

  /** What a copy lookup leads to: Return (my copy), the copy, unknown sticker, or a problem. */
  const showCopy = useCallback(
    (r: ApiResult<CopyView>, code: string, from: From) => {
        if (r.kind === 'ok' && r.data.status === 'out' && r.data.mine) {
          // My own copy: scanning it means I am bringing it back (SPEC 0a.2).
          setView({ name: 'return', ret: newRet(r.data, from, false) });
        } else if (r.kind === 'ok') setView({ name: 'copy', copy: r.data, from });
        else if (r.kind === 'not_found') {
          tg.haptic.notify('warning');
          setView({ name: 'unknown', shown: code, from });
        } else if (r.kind === 'unauthorized') setView({ name: 'problem', kind: 'unauthorized', from });
        else if (r.kind === 'error' && r.code === 'error') setView({ name: 'problem', kind: 'server', message: r.message, code, from });
        else {
          tg.haptic.notify('error');
          setView({ name: 'problem', kind: 'unreachable', code, from });
        }
    },
    [tg],
  );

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
      }).then((r) => current() && showCopy(r, code, from));
    },
    [api, showCopy],
  );

  /** Crew dashboard → Return for a member: straight to the return steps for that copy (no sticker scan needed). */
  const returnFromDash = useCallback(
    (code: string, dash: DashSub | null) => {
      if (!api) return;
      const ticket = ++latest.current;
      const current = () => latest.current === ticket;
      setSaving(null);
      setView({ name: 'loading', code, slow: false, from: 'scan' });
      void trackPhases(api.call('copy.get', { code }), (phase) => {
        if (!current()) return;
        if (phase === 'slow') setView((v) => (v.name === 'loading' ? { ...v, slow: true } : v));
        if (phase === 'stuck') setView({ name: 'problem', kind: 'unreachable', code, from: 'scan' });
      }).then((r) => {
        if (!current()) return;
        if (r.kind === 'ok' && r.data.status === 'out') setView({ name: 'return', ret: { ...newRet(r.data, 'scan', !r.data.mine), ...(dash ? { dash } : {}) } });
        else if (r.kind === 'ok') setView({ name: 'note', icon: '✅', title: T.alreadyBackTitle, hint: T.alreadyBackHint, from: 'scan' });
        else showCopy(r, code, 'scan');
      });
    },
    [api, showCopy],
  );

  // Start-up: ONE call for who this is, My games / Find, and the sticker's copy (each Apps Script call costs ~2 s).
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !api || !tg.launch.inTelegram) return;
    started.current = true;
    const start = view.name === 'loading' ? { code: view.code, from: view.from } : null;
    const ticket = ++latest.current;
    const current = () => latest.current === ticket;
    setBrowseLoading(true);
    // index.html may have sent this very call already, before this code had even downloaded: use its answer.
    const sent = preboot && preboot.code === (start?.code ?? '') ? preboot.reply : null;
    const ask = () => api.call('boot', start ? { code: start.code } : {});
    const boot: Promise<ApiResult<BootData>> = sent ? sent.then((json) => (json === null ? ask() : toResult<BootData>(json))) : ask();
    void trackPhases(boot, (phase) => {
      if (!start || !current()) return;
      if (phase === 'slow') setView((v) => (v.name === 'loading' ? { ...v, slow: true } : v));
      if (phase === 'stuck') setView({ name: 'problem', kind: 'unreachable', code: start.code, from: start.from });
    }).then((r) => {
      setBrowseLoading(false);
      if (r.kind !== 'ok') {
        // Fall back to the single calls (they show the right problem screen).
        if (start && current()) load(start.code, start.from);
        loadBrowse();
        void api.call('session', {}).then((s) => {
          if (s.kind !== 'ok') return;
          setRole(s.data.role);
          setScaleReturns(s.data.scaleReturns === true);
          setWeighBorrow(s.data.weighBorrow === true);
          setMaxBag(s.data.maxGames ?? MOST_AT_ONCE);
          setMember(s.data.member);
          writeCachedSession(tg.launch.userId, s.data);
          if (!tg.launch.allowsWriteToPm) setWriteAccess(s.data.writeAccess);
        });
        return;
      }
      const { session, browse: b, copy } = r.data;
      setRole(session.role);
      setScaleReturns(session.scaleReturns === true);
      setWeighBorrow(session.weighBorrow === true);
      setMaxBag(session.maxGames ?? MOST_AT_ONCE);
      setMember(session.member);
      writeCachedSession(tg.launch.userId, session);
      if (!tg.launch.allowsWriteToPm) setWriteAccess(session.writeAccess);
      setBrowse(b);
      if (start && current()) {
        showCopy(copy ? { kind: 'ok', data: copy } : { kind: 'not_found', message: '' }, start.code, start.from);
      }
    });
  }, [api, tg, view, load, loadBrowse, showCopy, setBrowse, preboot]);

  // After the first borrow Telegram's "Allow messaging" pop-up opens once (SPEC US-BOR-03). Its text is Telegram's and
  // says nothing about why, so the Have fun! screen first shows one line explaining it, and the pop-up follows
  // (a tester did not know why it appeared, 10 Dec 2026).
  const [explainAsk, setExplainAsk] = useState(false);
  const asked = useRef(false);
  const onBorrowed = view.name === 'borrowed';
  useEffect(() => {
    if (!explainAsk || !onBorrowed || !api) return;
    const timer = setTimeout(() => {
      asked.current = true;
      const shown = tg.requestWriteAccess((granted) => {
        setExplainAsk(false);
        setWriteAccess(granted ? 'allowed' : 'denied');
        void api.call('member.writeAccess', { allowed: granted });
      });
      if (!shown) setExplainAsk(false);
    }, EXPLAIN_MS);
    return () => clearTimeout(timer);
  }, [explainAsk, onBorrowed, api, tg]);

  const borrow = useCallback(
    (pending: Pending) => {
      if (!api) return;
      const ticket = ++latest.current;
      const current = () => latest.current === ticket;
      const { copies, join, requestId, from } = pending;
      const copy = copies[copies.length - 1]!;
      const payload = { codes: copies.map((c) => c.code), ...weightsFor(copies, pending.weights), ...(pending.dueOn !== todaySgt() ? { dueOn: pending.dueOn } : {}), ...(join ? { join } : {}) };
      setSaving('busy');
      void trackPhases(api.call('loan.borrowMany', payload, requestId), (phase) => {
        if (!current()) return;
        if (phase === 'slow') setSaving('slow');
        if (phase === 'stuck') {
          setSaving(null);
          setView({ name: 'unconfirmed', retry: () => borrowRef.current(pending), from });
        }
      }).then((r) => {
        if (!current()) return;
        setSaving(null);
        const titleOf = (code: string) => copies.find((c) => c.code === code)?.title ?? code;
        // Someone else has it now: its weighing means nothing any more.
        if (r.kind === 'ok' && r.data.failed.length > 0) setBefore((b) => Object.fromEntries(Object.entries(b).filter(([code]) => !r.data.failed.some((f) => f.code === code))));
        if (r.kind === 'ok' && r.data.borrowed.length === 0) {
          // Nothing could be borrowed (e.g. the one game was just taken): same screen as before.
          tg.haptic.notify('warning');
          setView({ name: 'taken', message: r.data.failed[0]?.message ?? '', from });
        } else if (r.kind === 'ok') {
          const first = r.data.borrowed[0]!;
          tg.haptic.notify(r.data.failed.length ? 'warning' : 'success');
          setMember(true);
          setForm(EMPTY_FORM);
          setBag([]);
          setBefore({});
          setDueOn(todaySgt());
          setWriteAccess(first.writeAccess);
          // My games is right the moment they go back to it; the server's list follows.
          if (browseRef.current) setBrowse(withBorrowed(browseRef.current, r.data.borrowed));
          setView({ name: 'borrowed', results: r.data.borrowed, failed: r.data.failed.map((f) => ({ ...f, title: titleOf(f.code) })) });
          if (first.writeAccess === 'unknown' && !tg.launch.allowsWriteToPm && !asked.current) setExplainAsk(true);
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
          setView({ name: 'unconfirmed', retry: () => borrowRef.current(pending), from });
        }
      });
    },
    [api, tg, setBrowse],
  );
  const borrowRef = useRef(borrow);
  borrowRef.current = borrow;

  /** Weigh now: the backend takes the weight on the connected scale; only an id comes back. */
  const weigh = useCallback(
    (ret: Ret) => {
      if (!api || saving) return;
      const ticket = ++latest.current;
      setSaving('busy');
      void api.call('loan.weigh', { code: ret.copy.code }).then((r) => {
        if (latest.current !== ticket) return;
        setSaving(null);
        if (r.kind === 'ok') {
          tg.haptic.notify(r.data.scale === 'ok' ? 'success' : 'warning');
          setView({ name: 'photo', ret: { ...ret, weighId: r.data.weighId, scaleOff: r.data.scale === 'offline', note: '', photo: null } });
        } else if (r.kind === 'conflict') {
          setView({ name: 'note', icon: '✅', title: T.alreadyBackTitle, hint: T.alreadyBackHint, from: ret.from });
        } else if (r.kind === 'not_found') {
          setView({ name: 'unknown', shown: ret.copy.code, from: ret.from });
        } else if (r.kind === 'unauthorized') {
          setView({ name: 'problem', kind: 'unauthorized', from: ret.from });
        } else {
          tg.haptic.notify('error');
          const note = r.kind === 'error' && r.code === 'invalid' ? r.message : T.weighFailed;
          setView({ name: 'return', ret: { ...ret, note } });
        }
      });
    },
    [api, tg, saving],
  );

  const submitReturn = useCallback(
    (ret: Ret, requestId: string) => {
      const grams = typedGrams(ret.typed);
      if (!api || !ret.photo || (ret.weighId === null && grams === null)) return;
      const ticket = ++latest.current;
      const current = () => latest.current === ticket;
      const { from } = ret;
      const again = () => submitRef.current(ret, requestId);
      setSaving('busy');
      const payload =
        ret.weighId !== null
          ? { code: ret.copy.code, weighId: ret.weighId, photo: ret.photo.base64 }
          : { code: ret.copy.code, typedG: grams!, photo: ret.photo.base64 };
      void trackPhases(api.call('loan.return', payload, requestId), (phase) => {
        if (!current()) return;
        if (phase === 'slow') setSaving('slow');
        if (phase === 'stuck') {
          setSaving(null);
          setView({ name: 'unconfirmed', retry: again, from });
        }
      }).then((r) => {
        if (!current()) return;
        setSaving(null);
        if (r.kind === 'ok') {
          const v = r.data.verdict;
          tg.haptic.notify(v === 'ok' ? 'success' : 'warning');
          if (v === 'ok' && browseRef.current) setBrowse(withReturned(browseRef.current, r.data.code, r.data.gameId));
          if (v === 'ok') setView({ name: 'returned', result: r.data, ...(ret.dash ? { dash: ret.dash } : {}) });
          else if (v === 'retry') setView({ name: 'retry', ret: { ...ret, photo: null, typed: '', weighId: null, scaleOff: false, note: '' }, triesLeft: r.data.triesLeft });
          else setView({ name: 'crewcheck', ...(ret.dash ? { dash: true } : {}) });
        } else if (r.kind === 'conflict') {
          setView({ name: 'note', icon: '✅', title: T.alreadyBackTitle, hint: T.alreadyBackHint, from });
        } else if (r.kind === 'not_found') {
          setView({ name: 'unknown', shown: ret.copy.code, from });
        } else if (r.kind === 'unauthorized') {
          setView({ name: 'problem', kind: 'unauthorized', from });
        } else if (r.kind === 'error' && r.code === 'invalid' && ret.weighId !== null && r.message !== RMSG.badPhoto) {
          // The Weigh now expired or was already used: weigh again.
          tg.haptic.notify('error');
          setView({ name: 'return', ret: { ...ret, photo: null, weighId: null, scaleOff: false, note: r.message } });
        } else if (r.kind === 'error' && r.code === 'invalid') {
          tg.haptic.notify('error');
          setView({ name: 'note', icon: '📷', title: T.photoFailed, hint: r.message, from });
        } else {
          tg.haptic.notify('error');
          setView({ name: 'unconfirmed', retry: again, from });
        }
      });
    },
    [api, tg, setBrowse],
  );
  /** Crew return someone else's game without weighing it: they counted the pieces. */
  const skipWeighing = useCallback(
    (ret: Ret, requestId: string) => {
      if (!api) return;
      const ticket = ++latest.current;
      const current = () => latest.current === ticket;
      const { from } = ret;
      const unsure = () => setView({ name: 'unconfirmed', retry: () => skipRef.current(ret, requestId), from });
      setSaving('busy');
      void trackPhases(api.call('crew.return', { code: ret.copy.code }, requestId), (phase) => {
        if (!current()) return;
        if (phase === 'slow') setSaving('slow');
        if (phase === 'stuck') {
          setSaving(null);
          unsure();
        }
      }).then((r) => {
        if (!current()) return;
        setSaving(null);
        tg.haptic.notify(r.kind === 'ok' ? 'success' : 'error');
        if (r.kind === 'ok') setView({ name: 'returned', result: r.data, ...(ret.dash ? { dash: ret.dash } : {}) });
        else if (r.kind === 'conflict') setView({ name: 'note', icon: '✅', title: T.alreadyBackTitle, hint: T.alreadyBackHint, from });
        else if (r.kind === 'unauthorized') setView({ name: 'problem', kind: 'unauthorized', from });
        else if (r.kind === 'forbidden' || (r.kind === 'error' && r.code === 'invalid')) setView({ name: 'return', ret: { ...ret, note: r.message } });
        else unsure();
      });
    },
    [api, tg],
  );
  const skipRef = useRef(skipWeighing);
  skipRef.current = skipWeighing;
  const submitRef = useRef(submitReturn);
  submitRef.current = submitReturn;

  const lentWeight = (copy: CopyView) => {
    const weight = weightsFor([copy], before).weights?.[0];
    return weight ? { weight } : {};
  };

  const lend = (v: Extract<View, { name: 'lend' }>) => {
    if (!api) return;
    setSaving('busy');
    void trackPhases(api.call('crew.borrowFor', { code: v.copy.code, name: v.person, cg: v.cg, ...lentWeight(v.copy) }, v.requestId), (p) => p === 'slow' && setSaving('slow')).then((r) => {
      setSaving(null);
      if (r.kind === 'ok') {
        tg.haptic.notify('success');
        setBefore((b) => bagOnly(b, bag));
        setView({ name: 'lent', person: r.data.name, title: v.copy.title });
      } else {
        tg.haptic.notify('error');
        // Keep what was typed meanwhile; the same request id is reused on the next tap.
        setView((cur) => (cur.name === 'lend' ? { ...cur, error: r.message || T.unreachableHint } : cur));
      }
    });
  };

  const openMoment = (code: string, title: string) =>
    setView({ name: 'moment', code, title, form: { photo: null, caption: '', consent: false, error: '' }, requestId: makeRequestId() });

  const postMoment = (v: Extract<View, { name: 'moment' }>) => {
    if (!api || !v.form.photo) return;
    setSaving('busy');
    const payload = { code: v.code, caption: v.form.caption, photo: v.form.photo.base64, consent: v.form.consent };
    void trackPhases(api.call('moment.post', payload, v.requestId), (p) => p === 'slow' && setSaving('slow')).then((r) => {
      setSaving(null);
      if (r.kind === 'ok') {
        tg.haptic.notify('success');
        setView({ name: 'momentDone', title: v.title });
      } else {
        tg.haptic.notify('error');
        setView((cur) => (cur.name === 'moment' ? { ...cur, form: { ...cur.form, error: r.message || T.unreachableHint } } : cur));
      }
    });
  };

  const addToBag = (copy: CopyView) => {
    setBag((b) => (b.some((c) => c.code === copy.code) || b.length >= maxBag ? b : [...b, copy]));
    tg.haptic.impact('light');
    scan();
  };
  const removeFromBag = (code: string) => {
    setBag((b) => b.filter((c) => c.code !== code));
    setBefore(({ [code]: _, ...rest }) => rest);
  };

  /** Borrow, Add another or Lend on a copy: weigh it first when the library asks for that. */
  const needsWeighing = (copy: CopyView) => weighBorrow && !isWeighed(before[copy.code]);
  const weighFirst = (copy: CopyView, from: From, next: Weigh['next']) => {
    setSaving(null);
    setView({ name: 'before', copy, from, next, pad: false, typed: '', scaleOff: false, note: '' });
  };
  const goOn = (copy: CopyView, from: From, next: Weigh['next']) => {
    if (next === 'lend') return setView({ name: 'lend', copy, from, person: '', cg: '', error: '', requestId: makeRequestId() });
    if (next === 'borrow' && member === false) return setView({ name: 'welcome', copy, from });
    setView({ name: 'copy', copy, from });
    if (next === 'add') addToBag(copy);
    else openDue({ copies: withBag(copy), requestId: makeRequestId(), from });
  };
  const tapped = (copy: CopyView, from: From, next: Weigh['next']) => (needsWeighing(copy) ? weighFirst(copy, from, next) : goOn(copy, from, next));
  const weighed = (v: Weigh, w: { typedG?: number; weighId?: string; skipped?: true }) => {
    setBefore((b) => ({ ...b, [v.copy.code]: { ...w, at: Date.now() } }));
    goOn(v.copy, v.from, v.next);
  };

  /** One weighing before borrowing: the connected scale, or the typed grams. No number comes back. */
  const takeBefore = (v: Weigh) => {
    const grams = v.pad ? typedGrams(v.typed) : null;
    if (!api || saving || (v.pad && grams === null)) return;
    const ticket = ++latest.current;
    const others = bag.map((c) => before[c.code]?.weighId ?? '').filter(Boolean);
    setSaving('busy');
    void api.call('loan.weighBefore', { code: v.copy.code, ...(grams !== null ? { typedG: grams } : others.length > 0 ? { others } : {}) }).then((r) => {
      if (latest.current !== ticket) return;
      setSaving(null);
      const stay = (next: Partial<Weigh>) => setView({ ...v, ...next });
      if (r.kind === 'ok' && r.data.scale === 'offline') {
        tg.haptic.notify('warning');
        stay({ scaleOff: true, note: '' });
      } else if (r.kind === 'ok' && r.data.check === 'retry') {
        tg.haptic.notify('warning');
        stay({ pad: false, typed: '', note: T.notUsualWeight });
      } else if (r.kind === 'ok') {
        tg.haptic.notify('success');
        weighed(v, grams !== null ? { typedG: grams } : { weighId: r.data.weighId });
      } else if (r.kind === 'conflict') {
        setView({ name: 'taken', message: r.message, from: v.from });
      } else if (r.kind === 'not_found') {
        setView({ name: 'unknown', shown: v.copy.code, from: v.from });
      } else if (r.kind === 'unauthorized') {
        setView({ name: 'problem', kind: 'unauthorized', from: v.from });
      } else {
        tg.haptic.notify('error');
        stay({ note: r.kind === 'error' && r.code === 'invalid' ? r.message : v.pad ? T.unreachableHint : T.weighFailed });
      }
    });
  };
  /** Opened from an invite link: become crew. */
  const join = (v: Extract<View, { name: 'join' }>) => {
    if (!api || saving) return;
    setSaving('busy');
    void trackPhases(api.call('crew.join', { invite: v.invite }, v.requestId), (p) => p === 'slow' && setSaving('slow')).then((r) => {
      setSaving(null);
      if (r.kind === 'ok') {
        tg.haptic.notify('success');
        setView({ ...v, state: r.data.already ? 'already' : 'joined', message: '' });
        void api.call('session', {}).then((s) => {
          if (s.kind !== 'ok') return;
          setRole(s.data.role);
          setScaleReturns(s.data.scaleReturns === true);
          setWeighBorrow(s.data.weighBorrow === true);
          writeCachedSession(tg.launch.userId, s.data);
        });
        setRole((now) => (now === 'member' ? 'crew' : now));
      } else {
        tg.haptic.notify('error');
        if (r.kind === 'unauthorized') setView({ name: 'problem', kind: 'unauthorized', from: 'start' });
        else if (r.kind === 'conflict') setView({ ...v, state: 'bad', message: r.message });
        else setView({ ...v, message: r.kind === 'error' && r.code === 'busy' ? r.message : T.unreachableHint });
      }
    });
  };
  const borrowBag = (from: From) => {
    if (bag.length === 0) return;
    if (member === false) setView({ name: 'welcome', copy: bag[bag.length - 1]!, from });
    else openDue({ copies: bag, requestId: makeRequestId(), from });
  };


  const scanRef = useRef<() => void>(() => {});
  const scan = useCallback(() => {
    tg.scanQr(T.scanHint, (text) => {
      const code = codeFromScan(text);
      if (!code) {
        // Not one of our stickers: close the scanner and say so, with Scan again.
        tg.haptic.notify('error');
        setView({ name: 'note', icon: '🤷', title: T.notOurQrTitle, hint: T.notOurQrHint, from: 'scan', again: () => scanRef.current() });
        return true;
      }
      tg.haptic.impact('light');
      load(code, 'scan');
      return true;
    });
  }, [tg, load]);
  scanRef.current = scan;

  const goHome = useCallback(() => {
    latest.current++; // ignore any answer still on its way
    setSaving(null);
    setView({ name: 'home' });
    setBefore((b) => bagOnly(b, bagRef.current));
    loadBrowse();
  }, [loadBrowse]);

  const openVideo = useCallback((url: string) => tg.openLink(url), [tg]);

  const goFind = useCallback(() => {
    latest.current++;
    setSaving(null);
    setView({ name: 'find', q: '', mood: null });
    setBefore((b) => bagOnly(b, bagRef.current));
    loadBrowse();
  }, [loadBrowse]);

  /** My games → Return: scanning that copy's sticker proves it is physically back (SPEC 0a.2). */
  const returnLoanRef = useRef<(loan: MyLoan) => void>(() => {});
  const returnLoan = useCallback(
    (loan: MyLoan) => {
      const opened = tg.scanQr(T.scanOn(loan.title), (text) => {
        const code = codeFromScan(text);
        if (code !== loan.code) {
          // Close the scanner and say what was scanned, then offer Scan again for the right box.
          tg.haptic.notify('error');
          const scanned = code
            ? `${browseRef.current?.games.find((g) => g.gameId === code.split('-')[0])?.title ?? 'another game'} (${code})`
            : T.notOurQrTitle.toLowerCase();
          setView({
            name: 'note',
            icon: '🔁',
            title: T.wrongStickerTitle,
            hint: T.wrongSticker(scanned, `${loan.title} (${loan.code})`),
            from: 'scan',
            again: () => returnLoanRef.current(loan),
          });
          return true;
        }
        tg.haptic.impact('light');
        load(code, 'scan');
        return true;
      });
      if (!opened) load(loan.code, 'scan');
    },
    [tg, load],
  );
  returnLoanRef.current = returnLoan;

  const savingButton = (text: string): MainButtonOptions => ({ text: saving === 'slow' ? T.stillSaving : text, progress: true });

  let main: MainButtonOptions | null = null;
  if (view.name === 'spot' && tg.canScan()) main = { text: T.scanToBorrow, onClick: scan };
  let borrowTop: { text: string; busy: boolean; onClick: () => void } | undefined;
  // What one tap of Borrow takes: the bag plus the copy on screen (if it isn't in the bag already).
  const withBag = (copy: CopyView) => [...bag.filter((c) => c.code !== copy.code), copy];
  if (view.name === 'copy' && view.copy.status === 'free') {
    const { copy, from } = view;
    const n = withBag(copy).length;
    const text = n > 1 ? T.borrowN(n) : T.borrow;
    const onClick = () => tapped(copy, from, 'borrow');
    main = saving ? savingButton(text) : { text, onClick };
    // The same action as a big button on the page (CopyScreen).
    borrowTop = { text, busy: saving !== null, onClick };
  }
  if (view.name === 'welcome' && !form.rulesOpen) {
    const { copy, from } = view;
    const cg = cleanCg(form.cg);
    main = saving
      ? savingButton(T.borrow)
      : {
          text: T.borrow,
          active: form.agree && cg !== null,
          onClick: () => cg && openDue({ copies: withBag(copy), join: { cg }, requestId: makeRequestId(), from }),
        };
  }
  if (view.name === 'unconfirmed') {
    const { retry } = view;
    main = saving ? savingButton(T.checkAgain) : { text: T.checkAgain, onClick: retry };
  }
  if (view.name === 'copy' && view.copy.status === 'out' && !view.copy.mine) {
    const { copy, from } = view;
    main = { text: T.returnItForThem, onClick: () => setView({ name: 'return', ret: newRet(copy, from, true) }) };
  }
  // Return order: weigh → type the weight → take the photo → "Use photo" sends it.
  if (view.name === 'weight') {
    const { ret } = view;
    main = { text: T.takePhoto, active: typedGrams(ret.typed) !== null, onClick: () => setView({ name: 'photo', ret: { ...ret, photo: null } }) };
  }
  if (view.name === 'before' && view.pad) {
    const v = view;
    main = saving ? savingButton(T.saveWeight) : { text: T.saveWeight, active: typedGrams(v.typed) !== null, onClick: () => takeBefore(v) };
  }
  if (view.name === 'photo' && view.ret.photo) {
    const { ret } = view;
    main = saving ? savingButton(T.usePhoto) : { text: T.usePhoto, onClick: () => submitReturn(ret, makeRequestId()) };
  }
  if (view.name === 'retry') {
    const { ret, triesLeft } = view;
    main = { text: scaleReturns ? T.weighAgain(triesLeft) : T.snapAgain(triesLeft), onClick: () => setView({ name: 'return', ret }) };
  }
  if (view.name === 'join' && view.state === 'ask') {
    const v = view;
    main = saving ? savingButton(T.joining) : { text: T.join, onClick: () => join(v) };
  }
  if (view.name === 'join' && (view.state === 'joined' || view.state === 'already')) main = { text: T.openDashboard, onClick: () => setView({ name: 'dashboard' }) };
  if (view.name === 'crewcheck') main = { text: T.done, onClick: view.dash ? () => setView({ name: 'dashboard' }) : goHome };
  if (view.name === 'lend') {
    const v = view;
    const ready = v.person.trim() !== '' && cleanCg(v.cg) !== null;
    main = saving ? savingButton(T.lendButton) : { text: T.lendButton, active: ready, onClick: () => lend(v) };
  }
  if (view.name === 'lent') main = { text: T.done, onClick: goHome };
  if (view.name === 'moment') {
    const v = view;
    const ready = !!v.form.photo && v.form.caption.trim() !== '' && v.form.consent;
    main = saving ? savingButton(T.share) : { text: T.share, active: ready, onClick: () => postMoment(v) };
  }
  if (view.name === 'momentDone') main = { text: T.done, onClick: goHome };
  if (view.name === 'note' && view.again && tg.canScan()) main = { text: T.scanAgain, onClick: view.again };
  if ((view.name === 'unknown' || view.name === 'taken') && tg.canScan()) main = { text: T.scanAnother, onClick: scan };
  if (view.name === 'problem' && view.code && (view.kind === 'unreachable' || view.kind === 'server')) {
    const { code, from } = view;
    main = { text: T.tryAgain, onClick: () => load(code, from) };
  }
  // While the return-day popup is open, its own button borrows (Telegram's button hides; Back closes it).
  if (askDue) main = null;
  useMainButton(tg, main);

  // Every screen except home leads back home, including a copy opened straight from a sticker.
  let back: (() => void) | null = view.name === 'home' || view.name === 'outside' || saving ? null : goHome;
  if (view.name === 'find' && view.mood) {
    const { q } = view;
    back = () => setView({ name: 'find', q, mood: null });
  }
  if (view.name === 'spot') {
    const { q, mood, fromHome } = view;
    back = fromHome ? goHome : () => setView({ name: 'find', q, mood });
  }
  if (view.name === 'moment' && !saving) back = goHome;
  if (view.name === 'before' && !saving) {
    const v = view;
    back = v.pad ? () => setView({ ...v, pad: false, typed: '', note: '' }) : () => setView({ name: 'copy', copy: v.copy, from: v.from });
  }
  if (view.name === 'lend' && !saving) {
    const { copy, from } = view;
    back = () => setView({ name: 'copy', copy, from });
  }
  if (view.name === 'welcome' && !saving) {
    const { copy, from } = view;
    back = () => setView({ name: 'copy', copy, from });
  }
  if (view.name === 'borrowed' || view.name === 'returned') back = null;
  if (view.name === 'return' && view.ret.forThem) {
    const { copy, from } = view.ret;
    back = () => setView({ name: 'copy', copy, from });
  }
  if (view.name === 'return' && view.ret.dash) {
    // Started from the crew dashboard: back to that game's page.
    const { dash } = view.ret;
    back = () => setView({ name: 'dashboard', sub: dash });
  }
  if (view.name === 'weight') {
    const { ret } = view;
    back = () => setView({ name: 'return', ret });
  }
  if (view.name === 'photo' && !saving) {
    const { ret } = view;
    // Connected scale: back to the steps (Weigh now again); kitchen scale: back to the number pad.
    back = ret.weighId !== null ? () => setView({ name: 'return', ret: { ...ret, photo: null, weighId: null, scaleOff: false } }) : () => setView({ name: 'weight', ret: { ...ret, photo: null } });
  }
  // Crew dashboard: Back from one of its pages returns to where it was opened from, else to the dashboard itself.
  if (view.name === 'dashboard' && view.sub) {
    const from = 'back' in view.sub ? (view.sub.back ?? null) : null;
    back = () => setView({ name: 'dashboard', sub: from });
  }
  if (askDue) back = () => setAskDue(null);
  useBackButton(tg, back);

  // Lists keep their scroll position: going back to My games or a Find list lands where you were.
  // Every other page, and each new game's page, opens at the top.
  const scrollKey =
    view.name === 'find' ? `find|${view.mood ?? ''}|${view.q}` : view.name === 'dashboard' && view.sub ? dashKey(view.sub)
    : view.name === 'copy' || view.name === 'before' ? `${view.name}|${view.copy.code}` : view.name;
  const keepsPlace = scrollKey === 'dashboard|help' || scrollKey.startsWith('dashboard|history') || scrollKey === 'home' || scrollKey === 'dashboard' || scrollKey.startsWith('find|');
  const scrollMemo = useRef(new Map<string, number>());
  const scrollKeyRef = useRef(scrollKey);
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>('main.scroll');
    if (!el) return;
    scrollKeyRef.current = scrollKey;
    // Back on the dashboard: its help and history pages start at the top next time.
    if (scrollKey === 'dashboard') for (const k of scrollMemo.current.keys()) if (k.startsWith('dashboard|')) scrollMemo.current.delete(k);
    el.scrollTop = keepsPlace ? (scrollMemo.current.get(scrollKey) ?? 0) : 0;
  }, [scrollKey]);
  useEffect(() => {
    const el = document.querySelector<HTMLElement>('main.scroll');
    if (!el) return;
    const onScroll = () => scrollMemo.current.set(scrollKeyRef.current, el.scrollTop);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);
  // The list may still be filling in (cached browse arrives a moment later): restore once it has height.
  useEffect(() => {
    const el = document.querySelector<HTMLElement>('main.scroll');
    const want = keepsPlace ? scrollMemo.current.get(scrollKey) : 0;
    if (el && want && el.scrollTop < want && el.scrollHeight > el.clientHeight) el.scrollTop = want;
  }, [browse, scrollKey]);

  const coverSources = useMemo(
    () => ({ api, boxPhotos: new Set((browse?.games ?? []).filter((g) => g.boxPhoto).map((g) => g.gameId)) }),
    [api, browse],
  );

  return (
    <CoverContext.Provider value={coverSources}>
    {askDue && (
      <DueSheet
        value={dueOn}
        onChange={setDueOn}
        count={askDue.copies.length}
        onClose={() => setAskDue(null)}
        onConfirm={() => {
          const p = askDue;
          setAskDue(null);
          borrow({ ...p, dueOn, weights: before });
        }}
      />
    )}
    <Shell
      crew={role !== 'member'}
      band={view.name !== 'home' && view.name !== 'find'}
      tabs={
        // Not on Where is it: that page has one clear action (Scan it to borrow) and Back.
        view.name === 'home' || view.name === 'find' ? (
          <TabBar
            active={view.name === 'home' ? 'mine' : 'find'}
            badge={browse?.mine.length ?? 0}
            canScan={tg.canScan()}
            onMine={goHome}
            onScan={scan}
            onFind={goFind}
          />
        ) : undefined
      }
    >
      {view.name === 'join' && <JoinScreen state={view.state} message={view.message} />}
      {view.name === 'outside' && <OutsideScreen startParam={view.startParam} />}
      {view.name === 'home' && bag.length > 0 && (
        <div class="pad borrow-extras">
          <BagStrip bag={bag} before={before} onRemove={removeFromBag} onBorrowBag={() => borrowBag('start')} />
        </div>
      )}
      {view.name === 'home' && (
        <MyGamesScreen
          onOpenGame={(gameId) => {
            const game = browse?.games.find((g) => g.gameId === gameId);
            if (game) setView({ name: 'spot', game, q: '', mood: null, fromHome: true });
          }}
          mine={browse?.mine ?? []}
          popular={browse?.games ?? []}
          loading={browseLoading && !browse}
          canScan={tg.canScan()}
          onReturn={returnLoan}
          onOpenVideo={openVideo}
          onMoment={(l) => openMoment(l.code, l.title)}
          onDashboard={role !== 'member' && api ? () => setView({ name: 'dashboard' }) : undefined}
        />
      )}
      {view.name === 'find' && (
        <FindScreen
          games={browse?.games ?? []}
          featured={browse?.featured ?? []}
          loading={browseLoading}
          q={view.q}
          mood={view.mood}
          onQuery={(q) => setView((v) => (v.name === 'find' ? { ...v, q } : v))}
          onMood={(mood) => setView((v) => (v.name === 'find' ? { ...v, mood } : v))}
          onOpen={(game) => setView({ name: 'spot', game, q: view.q, mood: view.mood })}
        />
      )}
      {view.name === 'spot' && <SpotScreen g={view.game} onOpenVideo={openVideo} />}
      {view.name === 'spot' && api && (
        <div class="pad moments-pad">
          <MomentsStrip api={api} gameId={view.game.gameId} title={view.game.title} />
        </div>
      )}
      {view.name === 'dashboard' && api && (
        <DashboardScreen
          api={api}
          userId={tg.launch.userId}
          isIc={role === 'ic'}
          onOpenVideo={openVideo}
          onOpenChat={(url) => tg.openLink(url)}
          sub={view.sub ?? null}
          onSub={(sub) => setView((v) => (v.name === 'dashboard' ? { name: 'dashboard', sub } : v))}
          onReturn={(code) => returnFromDash(code, view.name === 'dashboard' ? (view.sub ?? null) : null)}
        />
      )}
      {view.name === 'loading' && <LoadingScreen slow={view.slow} code={view.code} game={knownGame(view.code, browse)} />}
      {view.name === 'copy' && <CopyScreen copy={view.copy} borrow={borrowTop} onOpenVideo={openVideo} />}
      {view.name === 'copy' && (
        <div class="pad borrow-extras">
          <WeighedMark w={before[view.copy.code]} />
          <BagStrip bag={bag.filter((c) => c.code !== view.copy.code)} before={before} onRemove={removeFromBag} onBorrowBag={view.copy.status === 'free' ? undefined : () => borrowBag(view.from)} />
          {view.copy.status === 'free' && tg.canScan() && withBag(view.copy).length < maxBag && (
            <button type="button" class="btn2" onClick={() => view.name === 'copy' && tapped(view.copy, view.from, 'add')}>
              ＋ {T.addAnother}
            </button>
          )}
          {view.copy.status === 'free' && withBag(view.copy).length >= maxBag && <p class="hint left">{T.bagFull(maxBag)}</p>}
        </div>
      )}
      {view.name === 'copy' && api && (
        <div class="pad moments-pad">
          <MomentsStrip api={api} gameId={view.copy.gameId} title={view.copy.title} />
        </div>
      )}
      {view.name === 'copy' && role !== 'member' && view.copy.status === 'free' && (
        <div class="pad lend-link">
          <button type="button" class="btn2" onClick={() => view.name === 'copy' && tapped(view.copy, view.from, 'lend')}>
            🤝 {T.lendLink}
          </button>
        </div>
      )}
      {view.name === 'before' && !view.pad && (
        <WeighFirst
          copy={view.copy}
          scale={scaleReturns}
          scaleOff={view.scaleOff}
          swap={bag.some((c) => c.code !== view.copy.code)}
          weighing={saving !== null}
          note={view.note}
          onWeigh={() => (scaleReturns ? takeBefore(view) : setView({ ...view, pad: true, note: '' }))}
          onType={() => setView({ ...view, pad: true, note: '' })}
          onSkip={() => weighed(view, { skipped: true })}
          crew={view.next === 'lend'}
        />
      )}
      {view.name === 'before' && view.pad && (
        <WeightPad
          typed={view.typed}
          note={view.note}
          onKey={(k) => !saving && setView((v) => (v.name === 'before' ? { ...v, note: '', typed: pressKey(v.typed, k) } : v))}
        />
      )}
      {view.name === 'lend' && (
        <div class="pad" data-screen="lend">
          <h1 class="h-anton">{T.lendTitle}</h1>
          <div class="loan-flat">
            <b>
              {view.copy.title} <span class="mono">{view.copy.code}</span>
            </b>
          </div>
          <section class="prof">
            <label class="prow">
              <span class="sr">{T.lendName}</span>
              <input
                class="cg-in"
                value={view.person}
                maxLength={40}
                placeholder={T.lendName}
                onInput={(e) => setView((v) => (v.name === 'lend' ? { ...v, person: (e.currentTarget as HTMLInputElement).value, error: '' } : v))}
              />
            </label>
            <label class="prow">
              <span class="sr">{T.lendCg}</span>
              <input
                class="cg-in"
                value={view.cg}
                maxLength={20}
                placeholder={T.lendCg}
                autoComplete="off"
                autoCapitalize="characters"
                onInput={(e) => setView((v) => (v.name === 'lend' ? { ...v, cg: (e.currentTarget as HTMLInputElement).value, error: '' } : v))}
              />
            </label>
            <CgSuggest typed={view.cg} onPick={(cg) => setView((v) => (v.name === 'lend' ? { ...v, cg, error: '' } : v))} />
          </section>
          {view.error && (
            <p class="form-err" role="alert">
              {view.error}
            </p>
          )}
        </div>
      )}
      {view.name === 'moment' && (
        <MomentPost title={view.title} form={view.form} onChange={(next) => setView((v) => (v.name === 'moment' ? { ...v, form: { ...v.form, ...next } } : v))} />
      )}
      {view.name === 'momentDone' && <Message icon="📸" title={T.momentThanksTitle} hint={T.momentThanksHint(view.title)} />}
      {view.name === 'lent' && <Message icon="🤝" title={T.lentTitle(view.person)} hint={T.lentHint} />}
      {view.name === 'welcome' && (
        <WelcomeScreen
          copy={view.copy}
          firstName={tg.launch.firstName}
          form={form}
          weighBoth={weighBorrow}
          onChange={(next) => setForm((f) => ({ ...f, ...next }))}
        />
      )}
      {view.name === 'borrowed' && <BorrowedScreen
          results={view.results}
          failed={view.failed}
          reminder={writeAccess === 'allowed'}
          explainAsk={explainAsk}
          onTurnOnReminders={
            api
              ? () =>
                  new Promise<boolean>((resolve) => {
                    const asked = tg.requestWriteAccess((granted) => {
                      setWriteAccess(granted ? 'allowed' : 'denied');
                      void api.call('member.writeAccess', { allowed: granted });
                      resolve(granted);
                    });
                    if (!asked) resolve(false);
                  })
              : undefined
          }
          onDone={goHome}
          onOpenVideo={openVideo}
          onMoment={() => view.name === 'borrowed' && openMoment(view.results[0]!.code, view.results[0]!.title)}
        />}
      {view.name === 'taken' &&
        (view.message === MSG.missing ? (
          <Message icon="🧩" title={T.missing} hint={view.message} />
        ) : view.message === MSG.checking ? (
          <Message icon="🛎️" title={T.checking} hint={view.message} />
        ) : (
          <Message icon="🏃" title={T.takenTitle} hint={T.takenHint} />
        ))}
      {view.name === 'unconfirmed' && <Message icon="🤔" title={T.unconfirmedTitle} hint={T.unconfirmedHint} />}
      {view.name === 'return' && (
        <ReturnIntro
          copy={view.ret.copy}
          forThem={view.ret.forThem}
          scale={scaleReturns}
          weighing={saving !== null}
          note={view.ret.note}
          {...(role !== 'member' && view.ret.forThem ? { onSkip: () => skipWeighing(view.ret, makeRequestId()) } : {})}
          onWeighed={() => (scaleReturns ? weigh(view.ret) : setView({ name: 'weight', ret: view.ret }))}
        />
      )}
      {view.name === 'weight' && (
        <WeightPad
          typed={view.ret.typed}
          onKey={(k) => setView((v) => (v.name === 'weight' ? { ...v, ret: { ...v.ret, typed: pressKey(v.ret.typed, k) } } : v))}
        />
      )}
      {view.name === 'photo' &&
        (view.ret.photo ? (
          <PhotoCheck
            photo={view.ret.photo}
            typed={view.ret.weighId !== null ? null : view.ret.typed}
            checking={saving !== null}
            onRetake={(p) => !saving && setView({ name: 'photo', ret: { ...view.ret, photo: p } })}
          />
        ) : (
          <PhotoTake
            typed={view.ret.weighId !== null ? null : view.ret.typed}
            scaleOff={view.ret.scaleOff}
            onPicked={(p) => setView({ name: 'photo', ret: { ...view.ret, photo: p } })}
          />
        ))}
      {view.name === 'returned' && <ReturnedScreen result={view.result} onDone={view.dash ? () => view.name === 'returned' && setView({ name: 'dashboard', sub: view.dash ?? null }) : goHome} />}
      {view.name === 'retry' && (
        <Message icon="🤔" title={T.offTitle}>
          <InfoRow icon="🧩" text={T.countPieces} />
        </Message>
      )}
      {view.name === 'crewcheck' && (
        <Message icon="🛎️" title={T.crewTitle}>
          <InfoRow icon="📦" text={T.leaveAtHelpdesk} />
        </Message>
      )}
      {view.name === 'note' && <Message icon={view.icon} title={view.title} hint={view.hint} />}
      {view.name === 'unknown' && <UnknownScreen shown={view.shown} />}
      {view.name === 'problem' && <ProblemScreen kind={view.kind} message={view.message} />}
    </Shell>
    </CoverContext.Provider>
  );
}
