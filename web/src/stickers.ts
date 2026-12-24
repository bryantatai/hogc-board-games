// stickers.html: shows a game's QR stickers and downloads them as an A4 PDF. Opened from the crew dashboard.
import { toString } from 'qrcode';
import { stickerUrl } from '../../shared/codes.ts';
import { readStickersHash } from './sticker-link.ts';
import { stickerPdf } from './sticker-pdf.ts';

const $ = (id: string) => document.getElementById(id)!;

async function show(): Promise<void> {
  const { title, codes } = readStickersHash(location.hash);
  $('none').hidden = codes.length > 0;
  $('page').hidden = codes.length === 0;
  if (codes.length === 0) return;
  $('title').textContent = title || 'QR stickers';
  const file = new File([stickerPdf(codes.map((code) => ({ code, title })))], `stickers-${codes[0]!.split('-')[0]}.pdf`, { type: 'application/pdf' });

  const get = $('download') as HTMLAnchorElement;
  if (get.href.startsWith('blob:')) URL.revokeObjectURL(get.href);
  get.href = URL.createObjectURL(file);
  get.download = file.name;
  // Phones can also hand the file to another app (Telegram, Drive, a printer).
  const share = $('share') as HTMLButtonElement;
  share.hidden = !navigator.canShare?.({ files: [file] });
  share.onclick = () => void navigator.share({ files: [file] }).catch(() => undefined);

  const list = $('list');
  list.textContent = '';
  for (const code of codes) {
    const li = document.createElement('li');
    const qr = document.createElement('span');
    qr.setAttribute('role', 'img');
    qr.setAttribute('aria-label', `QR sticker for ${code}`);
    // The SVG comes from the QR library for our own sticker URL; the code has been checked (normaliseCode).
    qr.innerHTML = await toString(stickerUrl(code), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    const name = document.createElement('b');
    name.textContent = code;
    li.append(qr, name);
    list.append(li);
  }
}

window.addEventListener('hashchange', () => void show());
void show();
