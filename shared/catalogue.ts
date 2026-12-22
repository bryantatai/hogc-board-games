// Builds the starting Games and Copies rows from data/games.csv and data/weights.csv.
// Used by `npm run seed` (the Sheet) and by the Mini App's mock API. Deterministic: the same CSVs give the same codes.
import { uniquePrefix } from './codes.ts';
import { parseCsv } from './csv.ts';
import type { CopyRow, GameRow } from './rows.ts';

export interface Catalogue {
  games: GameRow[];
  copies: CopyRow[];
  /** Data problems a person should look at (duplicate labels, count mismatches). Never fatal. */
  warnings: string[];
  /** Codes given to boxes that had no set letter ("-"): the crew write nothing, the sticker names the box. */
  lettered: string[];
}

/** Placeholder until the crew record real shelf codes (decision log PK-02). */
export const SHELF_PLACEHOLDER = '?';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SET_LABEL = /^[A-Z0-9]{1,2}$/;

const titleKey = (t: string) => t.replace(/[’]/g, "'").trim().toLowerCase();

export function buildCatalogue(gamesCsv: string, weightsCsv: string, updatedAt: string): Catalogue {
  const warnings: string[] = [];
  const lettered: string[] = [];
  const gameRecords = parseCsv(gamesCsv);
  const weightRecords = parseCsv(weightsCsv);

  // A game_id column pins a game's code for good (printed stickers carry it). Games without one get a prefix,
  // most-borrowed first, so the busiest games get the most readable prefixes; pinned ids are never handed out again.
  const pinned = (r: Record<string, string>) => (r.game_id ?? '').trim().toUpperCase();
  const ordered = [...gameRecords].sort((a, b) => rank(a) - rank(b));
  const taken = new Set<string>(gameRecords.map(pinned).filter(Boolean));
  const idByTitle = new Map<string, string>();
  const games: GameRow[] = ordered.map((r) => {
    const title = r.game ?? '';
    const id = pinned(r) || uniquePrefix(title, taken);
    taken.add(id);
    idByTitle.set(titleKey(title), id);
    return {
      game_id: id,
      title,
      players: r.players ?? '',
      minutes: r.minutes ?? '',
      mood: r.mood ?? '',
      pitch: r.pitch ?? '',
      loans_rank: Number.isFinite(rank(r)) ? rank(r) : null,
      hook_url: r.hook_url ?? '',
      hook_title: r.hook_title ?? '',
      hook_ok: false,
      howto_url: r.howto_url ?? '',
      howto_title: r.howto_title ?? '',
      howto_ok: false,
      box_photo_file_id: '',
      active: true,
    };
  });

  // Copies: one per weights.csv row, grouped by game in file order.
  const byGame = new Map<string, { label: string; weight: number | null }[]>();
  for (const w of weightRecords) {
    const id = idByTitle.get(titleKey(w.game ?? ''));
    if (!id) {
      warnings.push(`weights.csv: "${w.game}" is not in games.csv; skipped.`);
      continue;
    }
    const weight = Number(w.weight_g);
    const list = byGame.get(id) ?? [];
    list.push({ label: (w.set ?? '').trim().toUpperCase(), weight: Number.isFinite(weight) && w.weight_g !== '' ? weight : null });
    byGame.set(id, list);
  }

  const copies: CopyRow[] = [];
  for (const game of games) {
    const boxes = byGame.get(game.game_id) ?? [];
    if (boxes.length === 0) warnings.push(`${game.title}: no copies in weights.csv.`);
    const listed = Number(gameRecords.find((r) => titleKey(r.game ?? '') === titleKey(game.title))?.copies);
    if (Number.isFinite(listed) && listed !== boxes.length) {
      warnings.push(`${game.title}: games.csv says ${listed} copies, weights.csv has ${boxes.length}.`);
    }
    const letters = assignSetLetters(boxes.map((b) => b.label));
    boxes.forEach((box, i) => {
      const letter = letters[i]!;
      if (box.label === '-' || box.label === '') {
        lettered.push(`${game.game_id}-${letter}`);
      } else if (box.label !== letter) {
        warnings.push(`${game.title}: two boxes are labelled ${box.label}; the second became ${game.game_id}-${letter}.`);
      }
      copies.push({
        code: `${game.game_id}-${letter}`,
        game_id: game.game_id,
        set_letter: letter,
        shelf: SHELF_PLACEHOLDER,
        weight_g: box.weight,
        tolerance_g: null,
        status: 'Active',
        status_reason: '',
        updated_at: updatedAt,
        location: '',
      });
    });
  }

  return { games, copies, warnings, lettered };
}

/**
 * Set letters for one game's boxes, in file order. A label written on the box (A, B, 1…19) is kept the first
 * time it appears; a box with no label ("-") or a repeated label gets the first free letter from A.
 */
export function assignSetLetters(labels: readonly string[]): string[] {
  const used = new Set<string>();
  const out: (string | null)[] = labels.map((l) => {
    if (SET_LABEL.test(l) && !used.has(l)) {
      used.add(l);
      return l;
    }
    return null;
  });
  return out.map((l) => {
    if (l) return l;
    const free = [...LETTERS].find((c) => !used.has(c));
    if (!free) throw new Error('More than 26 unlabelled boxes for one game');
    used.add(free);
    return free;
  });
}

function rank(r: Record<string, string>): number {
  const n = Number(r.loans_rank);
  return r.loans_rank !== '' && Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}
