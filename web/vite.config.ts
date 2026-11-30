import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { buildCatalogue } from '../shared/catalogue.ts';
import { stickerPageHtml } from '../scripts/sticker-pages.ts';
import { SAMPLE_WEIGHTS, weightsPlugin } from '../scripts/weights-file.ts';
import { coversPlugin } from '../scripts/covers-file.ts';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

/**
 * Writes c/<CODE>/index.html for every seed copy, so each printed sticker has its own redirect page.
 * Codes come from the games, sets and boxes, which the sample shares with the private file, so the sample is used
 * and every build (local or CI) is the same. Codes added later are handled by 404.html.
 */
function stickerPages(): Plugin {
  return {
    name: 'hogc-sticker-pages',
    apply: 'build',
    generateBundle() {
      const games = readFileSync(`${repoRoot}data/games.csv`, 'utf8');
      const { copies } = buildCatalogue(games, readFileSync(SAMPLE_WEIGHTS, 'utf8'), '');
      for (const { code } of copies) {
        this.emitFile({ type: 'asset', fileName: `c/${code}/index.html`, source: stickerPageHtml(code) });
      }
    },
  };
}

/**
 * Production only: a Content Security Policy so the app can load nothing but its own files, the Telegram script
 * and the Apps Script API (Apps Script answers through a redirect to script.googleusercontent.com).
 */
/** Puts the API URL from public/config.json into <meta name="hogc-api">, so start-up needs no extra request. */
function apiUrlMeta(): Plugin {
  return {
    name: 'hogc-api-meta',
    apply: 'build',
    transformIndexHtml(html) {
      const { apiUrl } = JSON.parse(readFileSync(`${repoRoot}web/public/config.json`, 'utf8')) as { apiUrl?: string };
      const safe = String(apiUrl ?? '').replace(/[^A-Za-z0-9:/._-]/g, '');
      return html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta name="hogc-api" content="${safe}" />`);
    },
  };
}

function contentSecurityPolicy(): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self' https://telegram.org",
    "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
    // https: for publisher cover images (PO, 1 Dec 2026); scripts and API calls stay locked down.
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    // "See it in action" clips play inline from YouTube's no-cookie player (PO, 1 Dec 2026).
    "frame-src https://www.youtube-nocookie.com",
    "style-src 'self' 'unsafe-inline'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return {
    name: 'hogc-csp',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/hogc-board-games/',
  publicDir: 'public',
  // JSX → Preact (no React).
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Telegram runs inside the phone's web view; keep older iPhones and Android phones working.
    target: ['es2020', 'safari14', 'chrome87'],
  },
  server: {
    port: 5173,
    strictPort: true,
    // The dev-only mock API reads ../data/*.csv and the shared/ code lives outside web/.
    fs: { allow: [repoRoot] },
  },
  // weightsPlugin feeds the dev-only mock API (private/weights.csv if present, else the sample).
  plugins: [stickerPages(), contentSecurityPolicy(), weightsPlugin(), apiUrlMeta(), coversPlugin()],
});
