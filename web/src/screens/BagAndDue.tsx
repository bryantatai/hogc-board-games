// Borrowing several games (the bag) and choosing the return day (Tonight · Tomorrow · Pick a day).
import { useEffect, useRef } from 'preact/hooks';
import type { CopyView } from '../../../shared/api.ts';
import { dayLabel } from '../../../shared/messages.ts';
import { sgtDate } from '../../../shared/time.ts';
import { Cover } from '../components/Cover.tsx';
import { T } from '../copy.ts';
import { WeighedMark } from './WeighFirst.tsx';
import type { Before } from '../before.ts';

export const MAX_DAYS = 7;

export const todaySgt = () => sgtDate(new Date());
export const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** "End of day" for today, else "Sat 6 Dec". */
export function dueText(dueOn: string, today = todaySgt()): string {
  return !dueOn || dueOn === today ? T.endOfDay : dayLabel(dueOn);
}

export function DuePicker({ value, onChange }: { value: string; onChange: (ymd: string) => void }) {
  const today = todaySgt();
  const tomorrow = addDays(today, 1);
  const picked = value !== today && value !== tomorrow;
  return (
    <div class="due" role="group" aria-label={T.returnBy}>
      <span class="due-l">{T.returnBy}</span>
      <div class="due-chips">
        <button type="button" class="due-c" aria-pressed={value === today} onClick={() => onChange(today)}>
          🌙 {T.tonight}
        </button>
        <button type="button" class="due-c" aria-pressed={value === tomorrow} onClick={() => onChange(tomorrow)}>
          {T.tomorrow} · {dayLabel(tomorrow)}
        </button>
        <label class="due-c" aria-pressed={picked}>
          📅 {picked ? dayLabel(value) : T.pickDay}
          <input
            type="date"
            class="due-date"
            min={today}
            max={addDays(today, MAX_DAYS)}
            value={value}
            aria-label={T.pickDay}
            onChange={(e) => {
              const v = (e.currentTarget as HTMLInputElement).value;
              if (v) onChange(v);
            }}
          />
        </label>
      </div>
    </div>
  );
}

/** The games waiting to be borrowed together. */
export function BagStrip({ bag, before = {}, onRemove, onBorrowBag }: { bag: CopyView[]; before?: Before; onRemove: (code: string) => void; onBorrowBag?: () => void }) {
  if (bag.length === 0) return null;
  return (
    <section class="bag" aria-label={T.inBag(bag.length)}>
      <span class="bag-l">🛍️ {T.inBag(bag.length)}</span>
      <ul class="bag-items">
        {bag.map((c) => (
          <li key={c.code} class="bag-item">
            <Cover title={c.title} gameId={c.gameId} class="th" />
            <span>
              {c.title}
              <WeighedMark w={before[c.code]} />
            </span>
            <button type="button" class="bag-x" aria-label={T.removeFromBag(c.title)} onClick={() => onRemove(c.code)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      {onBorrowBag && (
        <button type="button" class="btn2 sm" onClick={onBorrowBag}>
          {T.borrowBag(bag.length)}
        </button>
      )}
    </section>
  );
}

/** After Borrow: "When will you bring it back?" Tonight (end of day) is already chosen; one tap confirms. */
export function DueSheet({
  value,
  onChange,
  count,
  onConfirm,
  onClose,
}: {
  value: string;
  onChange: (ymd: string) => void;
  count: number;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const today = todaySgt();
  const tomorrow = addDays(today, 1);
  const picked = value !== today && value !== tomorrow;
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const opt = (on: boolean, icon: string, label: string, sub: string, pick?: () => void) => (
    <button type="button" class={on ? 'dopt on' : 'dopt'} aria-pressed={on} onClick={pick}>
      <span class="dopt-i" aria-hidden="true">{icon}</span>
      <span class="dopt-t">
        <b>{label}</b>
        <small>{sub}</small>
      </span>
      <span class="dopt-r" aria-hidden="true" />
    </button>
  );
  return (
    <div class="overlay">
      <button type="button" class="scrim" tabIndex={-1} aria-label={T.cancel} onClick={onClose} />
      <div class="bsheet due-sheet" role="dialog" aria-modal="true" aria-label={T.whenBack}>
        <span class="grab" aria-hidden="true" />
        <h2 class="due-h">{T.whenBack}</h2>
        <div class="dopts" role="group" aria-label={T.whenBack}>
          {opt(value === today, '🌙', T.tonight, T.endOfDayDefault, () => onChange(today))}
          {opt(value === tomorrow, '☀️', T.tomorrow, dayLabel(tomorrow), () => onChange(tomorrow))}
          <label class={picked ? 'dopt on' : 'dopt'}>
            <span class="dopt-i" aria-hidden="true">📅</span>
            <span class="dopt-t">
              <b>{picked ? dayLabel(value) : T.pickDay}</b>
              <small>{T.upToDays(MAX_DAYS)}</small>
            </span>
            <span class="dopt-r" aria-hidden="true" />
            <input
              type="date"
              class="due-date"
              min={today}
              max={addDays(today, MAX_DAYS)}
              value={value}
              aria-label={T.pickDay}
              onChange={(e) => {
                const v = (e.currentTarget as HTMLInputElement).value;
                if (v) onChange(v);
              }}
            />
          </label>
        </div>
        <button type="button" class="btn" ref={okRef} onClick={onConfirm}>
          {count > 1 ? T.borrowN(count) : T.borrow}
        </button>
      </div>
    </div>
  );
}
