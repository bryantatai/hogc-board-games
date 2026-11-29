import { useEffect, useRef } from 'preact/hooks';
import type { MainButtonOptions, Tg } from './tg.ts';

/** Shows Telegram's MainButton while `opts` is set; hides it otherwise or when the screen goes away. */
export function useMainButton(tg: Tg, opts: MainButtonOptions | null): void {
  const handler = useRef(opts?.onClick);
  handler.current = opts?.onClick;
  const visible = opts !== null;
  const text = opts?.text ?? '';
  const active = opts?.active ?? true;
  const progress = opts?.progress ?? false;
  const clickable = !!opts?.onClick;
  useEffect(() => {
    if (!visible) {
      tg.mainButton.hide();
      return;
    }
    tg.mainButton.show({ text, active, progress, onClick: clickable ? () => handler.current?.() : undefined });
  }, [tg, visible, text, active, progress, clickable]);
  useEffect(() => () => tg.mainButton.hide(), [tg]);
}

/** Shows Telegram's BackButton while `onBack` is set. */
export function useBackButton(tg: Tg, onBack: (() => void) | null): void {
  const handler = useRef(onBack);
  handler.current = onBack;
  const visible = onBack !== null;
  useEffect(() => {
    if (visible) tg.backButton.show(() => handler.current?.());
    else tg.backButton.hide();
  }, [tg, visible]);
}
