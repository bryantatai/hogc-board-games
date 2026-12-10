// Bundles backend/src into backend/dist/Code.gs and copies the manifest beside it (clasp pushes that folder).
//   node scripts/build-backend.ts      (or: npm run build:backend)
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CODE_GS = resolve(root, 'backend/dist/Code.gs');

/** Top-level functions Apps Script can see. Add trigger functions here in later steps (e.g. sendReminders). */
const ENTRY_POINTS = ['doGet', 'doPost', 'onEdit', 'onSheetChange', 'authorize', 'sendQueued', 'remindDueTonight', 'remindOverdue', 'dailyHousekeeping', 'tidySheet'] as const;

const HEADER = `// HOGC Board Games: Apps Script backend.
// Built from backend/src by scripts/build-backend.ts on ${new Date().toISOString().slice(0, 10)}. Do not edit by hand:
// change the TypeScript, run \`npm run build:backend\`, then paste this whole file over Code.gs.
`;

export async function buildBackend(): Promise<string> {
  const result = await build({
    entryPoints: [resolve(root, 'backend/src/main.ts')],
    bundle: true,
    format: 'iife',
    globalName: '__app',
    platform: 'neutral',
    target: 'es2019',
    charset: 'utf8',
    legalComments: 'none',
    write: false,
    logLevel: 'warning',
  });
  const bundle = result.outputFiles[0]?.text ?? '';
  const stubs = ENTRY_POINTS.map((name) => `function ${name}(e) { return __app.${name}(e); }`).join('\n');
  const code = `${HEADER}${bundle}\n// Apps Script entry points (must be top-level functions).\n${stubs}\n`;
  mkdirSync(dirname(CODE_GS), { recursive: true });
  writeFileSync(CODE_GS, code);
  copyFileSync(resolve(root, 'backend/appsscript.json'), resolve(dirname(CODE_GS), 'appsscript.json'));
  return CODE_GS;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = await buildBackend();
  console.info(`Wrote ${out}`);
}
