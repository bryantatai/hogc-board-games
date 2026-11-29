// src/domain/game-page.ts · user-stories §2.1 decision table (first match wins), screens.md S1 states,
// US-BOR-01 to 06, US-BOR-04 AC1 (Watch how-to for every known copy with a video, stories v1.4, DEF-12) and AC5
// (3-hour rule), US-RET-10 AC1. Pure. QA table B-S1.
import type { CopyKey } from '@/copy/t';
import { watchFirst } from './time-rules';

export type GameStatus = 'unknown' | 'out' | 'blocked' | 'retired' | 'not_live' | 'needs_check' | 'in';
export type GameState = 'default' | 'watch_first' | 'mine' | 'retired_out' | 'other' | 'bag_has' | 'in_bag';

export interface GamePageInput {
  /** null = malformed code or not in Games (row 1). */
  game: null | {
    status: 'in' | 'out' | 'needs_check' | 'retired' | null; pilot: boolean; hasVideo: boolean;
  };
  /** The top-most open loan for this copy, if any (BR-26). */
  openLoan: null | { mine: boolean; borrowedAtMs: number };
  /** US-IC-06 blocking problem on the row (duplicate or malformed qr_id; blank or unknown status counts too). */
  blocking: boolean;
  /** This browser's bag: how many other copies it holds, and whether it holds this one. */
  bag: { count: number; hasThis: boolean };
  /** The remembered borrower's first name, or null when this phone isn't remembered. */
  rememberedFirst: string | null;
  nowMs: number;
}

export interface GamePageDecision {
  status: GameStatus;
  state: GameState;
  /** The bottom-bar action's copy key; null hides the bar. */
  primary: CopyKey | null;
  secondary: CopyKey[];
  /** Plural count for game.cta.add.* (bag_has). */
  bagCount?: number;
}

/** US-BOR-04 AC1 (v1.4, DEF-12): every known copy with a valid video shows Watch how-to, whatever its state; only an
 *  unknown code (row 1) has none. */
const videoOf = (g: NonNullable<GamePageInput['game']>): CopyKey[] => (g.hasVideo ? ['common.watch_howto'] : []);

function borrowRow(status: 'in' | 'needs_check', i: GamePageInput): GamePageDecision {
  const secondary = i.game ? videoOf(i.game) : [];
  if (i.bag.hasThis) return { status, state: 'in_bag', primary: 'game.cta.in_bag', secondary };
  if (i.bag.count > 0) {
    return { status, state: 'bag_has', primary: i.bag.count === 1 ? 'game.cta.add.one' : 'game.cta.add.other', secondary, bagCount: i.bag.count };
  }
  return { status, state: 'default', primary: i.rememberedFirst ? 'game.cta.borrow_as' : 'game.cta.borrow', secondary };
}

export function decideGamePage(i: GamePageInput): GamePageDecision {
  const g = i.game;
  // 1: malformed, or not in Games
  if (!g) return { status: 'unknown', state: 'default', primary: 'type.submit_open', secondary: [] };
  const video = videoOf(g);
  if (i.openLoan) {
    // 2a / 2b: this phone is the borrower
    if (i.openLoan.mine) {
      if (g.hasVideo && watchFirst(i.openLoan.borrowedAtMs, i.nowMs)) {
        return { status: 'out', state: 'watch_first', primary: 'common.watch_howto', secondary: ['game.cta.return'] };
      }
      return { status: 'out', state: 'mine', primary: 'game.cta.return', secondary: video };
    }
    // 2c: retired copy with an open loan
    if (g.status === 'retired') return { status: 'out', state: 'retired_out', primary: 'game.cta.return', secondary: video };
    // 2d: any other open loan
    return { status: 'out', state: 'other', primary: 'game.cta.return', secondary: ['game.out_other.want', ...video] };
  }
  // 3: blocking catalogue problem (a blank or unknown status is one)
  if (i.blocking || g.status === null) return { status: 'blocked', state: 'default', primary: null, secondary: video };
  // 4: retired
  if (g.status === 'retired') return { status: 'retired', state: 'default', primary: null, secondary: video };
  // 5: not on the app yet
  if (!g.pilot) return { status: 'not_live', state: 'default', primary: null, secondary: video };
  // 6: needs a check (R-04: can be borrowed)
  if (g.status === 'needs_check') return borrowRow('needs_check', i);
  // 7: in, or out with no open loan (stale mirror, T-04)
  return borrowRow('in', i);
}
