// Publisher cover links from data/games.csv (column cover_url), keyed by game_id, for the Mini App.
// Only the links are bundled: the images load from the publishers' sites in the browser (PO, 1 Dec 2026).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { buildCatalogue } from '../shared/catalogue.ts';
import { parseCsv } from '../shared/csv.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GAMES = resolve(root, 'data/games.csv');
const SAMPLE = resolve(root, 'data/weights.sample.csv');

/** game_id → https cover URL. Games without a usable link are left out (they keep the generated cover). */
export function coverMap(gamesCsv = readFileSync(GAMES, 'utf8'), weightsCsv = readFileSync(SAMPLE, 'utf8')): Record<string, string> {
  const ids = new Map(buildCatalogue(gamesCsv, weightsCsv, '').games.map((g) => [g.title, g.game_id]));
  const out: Record<string, string> = {};
  for (const row of parseCsv(gamesCsv)) {
    const id = ids.get((row.game ?? '').trim());
    const url = (row.cover_url ?? '').trim();
    if (id && /^https:\/\/[^\s"'<>]+$/.test(url)) out[id] = url;
  }
  return out;
}

const VIRTUAL_ID = 'virtual:hogc-covers';

/** `import { covers } from 'virtual:hogc-covers'` (app, dev, tests). */
export function coversPlugin(): Plugin {
  return {
    name: 'hogc-covers',
    resolveId: (id) => (id === VIRTUAL_ID ? `\0${VIRTUAL_ID}` : null),
    load(id) {
      if (id !== `\0${VIRTUAL_ID}`) return null;
      this.addWatchFile(GAMES);
      return `export const covers = ${JSON.stringify(coverMap())};\n`;
    },
  };
}
