// QR test kit: one PNG per copy of the most-borrowed games (to send in Telegram and scan from another phone), plus a
// printable A4 PDF. Every QR is the real sticker URL, so it tests the same path as a printed sticker.
//   node scripts/test-kit.ts [count=8]        (PW_CHANNEL=msedge on a machine without Playwright's Chromium)
// Output: docs/test-kit/ (PNGs, test-kit.pdf, index.html). Codes come from private/weights.csv when present.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import QRCode from 'qrcode';
import { buildCatalogue } from '../shared/catalogue.ts';
import { SITE_URL } from '../shared/constants.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'docs/test-kit');
const count = Number(process.argv[2]) || 8;

const weightsFile = existsSync(resolve(root, 'private/weights.csv')) ? 'private/weights.csv' : 'data/weights.sample.csv';
const { games, copies } = buildCatalogue(
  readFileSync(resolve(root, 'data/games.csv'), 'utf8'),
  readFileSync(resolve(root, weightsFile), 'utf8'),
  '',
);
const picked = [...games].sort((a, b) => (a.loans_rank ?? 999) - (b.loans_rank ?? 999)).slice(0, count);
const kit = picked.flatMap((g) => copies.filter((c) => c.game_id === g.game_id).map((c) => ({ code: c.code, title: g.title })));

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

const cards: string[] = [];
for (const k of kit) {
  const url = `${SITE_URL}c/${k.code}`;
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' } });
  cards.push(`<section class="card" id="${k.code}">
  <header><b>HOGC</b> Board Games <span>TEST</span></header>
  <div class="qr">${svg}</div>
  <h1>${esc(k.title)}</h1>
  <p class="code">${k.code}</p>
  <p class="hint">Scan with the phone camera, or the Scan button in the app</p>
</section>`);
}

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>HOGC Board Games: QR test kit</title>
<style>
  *{box-sizing:border-box;margin:0}
  body{font-family:'Segoe UI',system-ui,sans-serif;background:#f5f5f3;padding:16px;display:flex;flex-wrap:wrap;gap:16px}
  .card{width:600px;height:780px;background:#fff;border-radius:28px;overflow:hidden;display:flex;flex-direction:column;align-items:center;
    box-shadow:0 2px 10px rgba(0,0,0,.12);break-inside:avoid}
  header{width:100%;background:#111;color:#fff;font-size:24px;padding:18px 24px;letter-spacing:.02em}
  header b{color:#FFC72C} header span{float:right;background:#FFC72C;color:#111;border-radius:99px;padding:0 12px;font-weight:800}
  .qr{width:460px;height:460px;margin-top:26px} .qr svg{width:100%;height:100%}
  h1{font-size:44px;font-weight:900;text-transform:uppercase;margin-top:14px;text-align:center;line-height:1}
  .code{font:700 34px ui-monospace,Consolas,monospace;margin-top:8px;color:#444}
  .hint{font-size:18px;color:#666;margin-top:10px}
  @media print{body{background:#fff;padding:0;gap:0}.card{width:95mm;height:123mm;box-shadow:none;border:1px dashed #bbb;border-radius:0}
    header{font-size:13px;padding:8px 12px}.qr{width:72mm;height:72mm;margin-top:4mm}h1{font-size:20px;margin-top:2mm}.code{font-size:16px}.hint{font-size:9px}}
  @page{size:A4;margin:8mm}
</style></head><body>
${cards.join('\n')}
</body></html>`;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(resolve(out, 'index.html'), html);

const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const page = await browser.newPage({ deviceScaleFactor: 1.5 });
await page.setContent(html);
for (const k of kit) await page.locator(`#${k.code}`).screenshot({ path: resolve(out, `${k.code}.png`) });
await page.emulateMedia({ media: 'print' });
await page.pdf({ path: resolve(out, 'test-kit.pdf'), format: 'A4', printBackground: true });
await browser.close();

console.info(`Test kit: ${kit.length} QR codes for ${picked.length} games (codes from ${weightsFile}) → ${out}`);
console.info(kit.map((k) => `${k.code} ${k.title}`).join('\n'));
