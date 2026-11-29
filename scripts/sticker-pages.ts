// The tiny redirect page behind every QR sticker: /hogc-board-games/c/<CODE>/index.html → Telegram.
// web/public/404.html does the same for any code (it reads the code from the address); these pre-built pages
// make the common case one hop shorter and work without JavaScript.
import { telegramStartLink } from '../shared/constants.ts';
import { startParamForCode } from '../shared/codes.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function stickerPageHtml(code: string): string {
  const link = esc(telegramStartLink(startParamForCode(code)));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Opening ${esc(code)} in Telegram…</title>
<script>location.replace(${JSON.stringify(telegramStartLink(startParamForCode(code)))});</script>
<noscript><meta http-equiv="refresh" content="0; url=${link}"></noscript>
<style>body{font:16px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif;background:#F5F5F3;color:#111;margin:0;padding:48px 24px;text-align:center}a{display:inline-block;margin-top:16px;padding:14px 22px;border-radius:14px;background:#FFC72C;color:#111;font-weight:800;text-decoration:none}</style>
</head>
<body>
<p>Opening board game <b>${esc(code)}</b> in Telegram…</p>
<a href="${link}">Open in Telegram</a>
</body>
</html>
`;
}
