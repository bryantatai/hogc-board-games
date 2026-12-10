// `npm run e2e:devices [-- playwright args]`: the browser tests on every phone profile (see playwright.config.ts).
import { spawnSync } from 'node:child_process';
const r = spawnSync('npx', ['playwright', 'test', ...process.argv.slice(2)], { stdio: 'inherit', shell: true, env: { ...process.env, DEVICES: '1' } });
process.exit(r.status ?? 1);
