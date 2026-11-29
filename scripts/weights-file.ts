// Which expected-weights file to use (lead ruling L-01: real weights never go in the repo).
//   private/weights.csv        the real weigh-in (gitignored, local only)
//   data/weights.sample.csv    same games, sets and boxes with FAKE weights (committed; used by tests and CI)
// HOGC_WEIGHTS=sample forces the sample even when the private file exists (tests and Playwright set it).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PRIVATE_WEIGHTS = resolve(root, 'private/weights.csv');
export const SAMPLE_WEIGHTS = resolve(root, 'data/weights.sample.csv');

export interface WeightsSource {
  path: string;
  /** "private" = real weights · "sample" = fake weights. */
  kind: 'private' | 'sample';
  /** Path relative to the repo, for messages. */
  label: string;
}

export function weightsSource(opts: { forceSample?: boolean } = {}): WeightsSource {
  const sample = opts.forceSample === true || process.env.HOGC_WEIGHTS === 'sample';
  const path = !sample && existsSync(PRIVATE_WEIGHTS) ? PRIVATE_WEIGHTS : SAMPLE_WEIGHTS;
  return { path, kind: path === PRIVATE_WEIGHTS ? 'private' : 'sample', label: relative(root, path) };
}

export function readWeights(opts: { forceSample?: boolean } = {}): { csv: string; source: WeightsSource } {
  const source = weightsSource(opts);
  return { csv: readFileSync(source.path, 'utf8'), source };
}

/** The game, set and box columns of a weights file: they decide the copy codes, so both files must agree. */
export function boxList(csv: string): string[] {
  return csv
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(',').slice(0, -1).join(','));
}

const VIRTUAL_ID = 'virtual:hogc-weights';

/**
 * Vite plugin for the dev-only mock API: `import { csv, kind } from 'virtual:hogc-weights'`.
 * Never reaches a production build (only web/src/mock-api.ts imports it, and that is dev-only).
 */
export function weightsPlugin(opts: { forceSample?: boolean } = {}): Plugin {
  return {
    name: 'hogc-weights',
    resolveId: (id) => (id === VIRTUAL_ID ? `\0${VIRTUAL_ID}` : null),
    load(id) {
      if (id !== `\0${VIRTUAL_ID}`) return null;
      const { csv, source } = readWeights(opts);
      this.addWatchFile(source.path);
      return `export const csv = ${JSON.stringify(csv)};\nexport const kind = ${JSON.stringify(source.kind)};\n`;
    },
  };
}
