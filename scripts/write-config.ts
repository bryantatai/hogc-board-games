// Used by .github/workflows/pages.yml: if the repository variable APPS_SCRIPT_URL is set, write it into the built
// web/dist/config.json (overriding the committed web/public/config.json). The URL is not a secret.
//   APPS_SCRIPT_URL=https://script.google.com/macros/s/…/exec node scripts/write-config.ts
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isApiUrl } from '../web/src/config.ts';

const url = (process.env.APPS_SCRIPT_URL ?? '').trim();
if (url === '') {
  console.info('APPS_SCRIPT_URL not set: keeping web/public/config.json as committed.');
} else if (!isApiUrl(url)) {
  console.error('APPS_SCRIPT_URL does not look like an Apps Script web app URL (https://script.google.com/macros/s/…/exec).');
  process.exit(1);
} else {
  const out = resolve(dirname(fileURLToPath(import.meta.url)), '../web/dist/config.json');
  writeFileSync(out, `${JSON.stringify({ apiUrl: url }, null, 2)}\n`);
  console.info(`Wrote ${out} from APPS_SCRIPT_URL.`);
}
