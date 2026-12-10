// CG suggestions as plain buttons under the CG box. The browser's own <datalist> pop-up is not used: inside
// Telegram on Android it draws as a see-through sheet over the whole page (tester, 10 Dec 2026).
import { CG_CODES } from '../../../shared/cg-codes.ts';
import { T } from '../copy.ts';

export const MAX_CG_SUGGESTIONS = 8;

/** The usual CG codes that start with what is typed. Nothing while the box is empty or already holds the only match. */
export function cgMatches(typed: string): string[] {
  const q = typed.trim().toUpperCase();
  if (!q) return [];
  const found = CG_CODES.filter((c) => c.startsWith(q));
  if (found.length === 1 && found[0] === q) return [];
  return found.slice(0, MAX_CG_SUGGESTIONS);
}

export function CgSuggest({ typed, onPick }: { typed: string; onPick: (cg: string) => void }) {
  const found = cgMatches(typed);
  if (found.length === 0) return null;
  return (
    <div class="cg-sug" role="group" aria-label={T.cgSuggestions}>
      {found.map((c) => (
        <button key={c} type="button" class="cg-opt" onClick={() => onPick(c)}>
          {c}
        </button>
      ))}
    </div>
  );
}
