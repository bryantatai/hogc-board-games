// Runs after `vite build` (npm run build:web). Fails the build if the published site is missing something or
// contains something it must not (the dev-only mock, sample data, weights, anything from private/).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCatalogue } from '../shared/catalogue.ts';
import { SAMPLE_WEIGHTS } from './weights-file.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'web/dist');
const problems: string[] = [];

const html = readFileSync(resolve(dist, 'index.html'), 'utf8');
if (!/<head>\s*<script src="https:\/\/telegram\.org\/js\/telegram-web-app\.js"><\/script>/.test(html)) {
  problems.push('index.html: the Telegram script must be the first thing in <head>.');
}
if (!html.includes('http-equiv="Content-Security-Policy"')) problems.push('index.html: Content-Security-Policy missing.');
if (!/<meta name="hogc-api" content="[^"]*" \/>/.test(html)) problems.push('index.html: hogc-api meta missing.');
// Inline scripts run only if the Content-Security-Policy lists their hash: a missing one would silently switch off
// the early start-up call and the early ready().
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
if (inline.length !== 2) problems.push(`index.html: expected 2 inline scripts (head start, ready), found ${inline.length}.`);
for (const s of inline) {
  const hash = `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
  if (!html.includes(hash)) problems.push('index.html: an inline script is not allowed by the Content-Security-Policy.');
}
if (!html.includes('__hogcBoot')) problems.push('index.html: the early start-up call is missing.');
for (const f of ['404.html', 'config.json', 'stickers.html', 'guide/scan.webp']) if (!existsSync(resolve(dist, f))) problems.push(`${f} missing.`);

const { copies } = buildCatalogue(readFileSync(resolve(root, 'data/games.csv'), 'utf8'), readFileSync(SAMPLE_WEIGHTS, 'utf8'), '');
const missing = copies.filter((c) => !existsSync(resolve(dist, 'c', c.code, 'index.html')));
if (missing.length > 0) problems.push(`Sticker pages missing: ${missing.map((c) => c.code).join(', ')}`);

const js = readdirSync(resolve(dist, 'assets'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => readFileSync(resolve(dist, 'assets', f), 'utf8'))
  .join('\n');
for (const banned of ['tgm-head', 'L-MOCK-1', 'mock-not-signed', 'weight_g', 'Jun Hao']) {
  if (js.includes(banned)) problems.push(`The production bundle contains dev-only text "${banned}".`);
}

// Nothing in the published site may come from the private folder (real weights, full prototypes).
const published = readdirSync(dist, { recursive: true }).map(String);
if (published.some((f) => /(^|\/)private(\/|$)|weights/i.test(f))) problems.push('web/dist contains a private or weights file.');

if (problems.length > 0) {
  console.error(`web/dist check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.info(`web/dist OK: index.html, 404.html, config.json, ${copies.length} sticker pages, no mock code.`);
