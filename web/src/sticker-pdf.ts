// The QR sticker sheet as a PDF, made in the browser: A4, 8 stickers a page, each 89 × 58 mm with a 48 mm QR (the
// size the PO printed and used, 10 Dec 2026). Written by hand because it needs only squares, lines and three
// built-in fonts; a PDF library would be bigger than the app.
import { create } from 'qrcode';
import { stickerUrl } from '../../shared/codes.ts';

export interface StickerItem {
  code: string;
  title: string;
}

export const PER_PAGE = 8;
/** Millimetres. Cards sit in the middle of a 2 × 4 grid that fills the A4 page. */
export const SIZE = { pageW: 210, pageH: 297, cardW: 89, cardH: 58, qr: 48, pad: 4, gap: 3 } as const;

const MM = 72 / 25.4;
const n = (v: number) => String(Math.round(v * 1000) / 1000);

/** Helvetica-Bold widths for characters 32–126, in thousandths of the font size (Adobe's standard metrics). */
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333,
  584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
  667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556,
  333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];
const widthOf = (s: string, size: number) => ([...s].reduce((w, ch) => w + (BOLD[ch.charCodeAt(0) - 32] ?? 611), 0) * size) / 1000;

/** The built-in fonts know Latin letters only: curly quotes become straight ones, anything else unknown is left out. */
export function printable(s: string): string {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7e\xa1-\xff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const pdfText = (s: string) => `(${s.replace(/[\\()]/g, '\\$&')})`;

/** Breaks a title into at most 4 lines that fit `max` points, making the text smaller when a word is too long. */
export function titleLines(title: string, max: number): { size: number; lines: string[] } {
  for (let size = 13; ; size -= 0.5) {
    const lines: string[] = [];
    for (const word of printable(title).split(' ').filter(Boolean)) {
      const last = lines.at(-1);
      if (last !== undefined && widthOf(`${last} ${word}`, size) <= max) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    if (size <= 5 || (lines.length <= 4 && lines.every((l) => widthOf(l, size) <= max))) return { size, lines: lines.slice(0, 4) };
  }
}

/** One sticker's drawing commands; x, y = the card's bottom-left corner in points. */
function card({ code, title }: StickerItem, x: number, y: number): string {
  const [w, h, r] = [SIZE.cardW * MM, SIZE.cardH * MM, 3 * MM];
  const k = r * 0.5523; // Bézier circle
  const out = [
    `q 0.6 G ${n(0.3 * MM)} w [2.5 2.5] 0 d`,
    `${n(x + r)} ${n(y)} m ${n(x + w - r)} ${n(y)} l ${n(x + w - r + k)} ${n(y)} ${n(x + w)} ${n(y + r - k)} ${n(x + w)} ${n(y + r)} c`,
    `${n(x + w)} ${n(y + h - r)} l ${n(x + w)} ${n(y + h - r + k)} ${n(x + w - r + k)} ${n(y + h)} ${n(x + w - r)} ${n(y + h)} c`,
    `${n(x + r)} ${n(y + h)} l ${n(x + r - k)} ${n(y + h)} ${n(x)} ${n(y + h - r + k)} ${n(x)} ${n(y + h - r)} c`,
    `${n(x)} ${n(y + r)} l ${n(x)} ${n(y + r - k)} ${n(x + r - k)} ${n(y)} ${n(x + r)} ${n(y)} c S Q`,
  ];

  const { size, data } = create(stickerUrl(code), { errorCorrectionLevel: 'M' }).modules;
  const quiet = 2; // white squares around the code
  const m = (SIZE.qr * MM) / (size + quiet * 2);
  const qx = x + SIZE.pad * MM + quiet * m;
  const top = y + (SIZE.cardH - (SIZE.cardH - SIZE.qr) / 2) * MM - quiet * m;
  out.push('0 g');
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; ) {
      let run = 0;
      while (col + run < size && data[row * size + col + run]) run++;
      if (run > 0) out.push(`${n(qx + col * m)} ${n(top - (row + 1) * m)} ${n(run * m)} ${n(m)} re`);
      col += run || 1;
    }
  }
  out.push('f');

  const tx = x + (SIZE.pad + SIZE.qr + SIZE.gap) * MM;
  const max = (SIZE.cardW - SIZE.pad * 2 - SIZE.qr - SIZE.gap) * MM;
  const t = titleLines(title, max);
  const codeSize = Math.min(17, max / (code.length * 0.6));
  const space = 2 * MM;
  let ty = y + h / 2 + (t.lines.length * t.size * 1.1 + space + codeSize + space + 8) / 2;
  const line = (font: string, fontSize: number, s: string) => out.push(`BT /${font} ${n(fontSize)} Tf ${n(tx)} ${n(ty)} Td ${pdfText(s)} Tj ET`);
  for (const l of t.lines) {
    ty -= t.size * 1.1;
    line('F1', t.size, l);
  }
  ty -= space + codeSize * 0.8;
  line('F2', codeSize, code);
  ty -= space + 8;
  out.push('0.33 g');
  line('F3', 8, 'Scan to borrow');
  return out.join('\n');
}

/** The whole PDF file. */
export function stickerPdf(items: StickerItem[]): Uint8Array<ArrayBuffer> {
  const pages: string[] = [];
  for (let i = 0; i < items.length; i += PER_PAGE) {
    pages.push(
      items
        .slice(i, i + PER_PAGE)
        .map((it, j) => {
          const [cellW, cellH] = [SIZE.pageW / 2, SIZE.pageH / 4];
          const x = (j % 2) * cellW + (cellW - SIZE.cardW) / 2;
          const y = SIZE.pageH - (Math.floor(j / 2) + 1) * cellH + (cellH - SIZE.cardH) / 2;
          return card(it, x * MM, y * MM);
        })
        .join('\n'),
    );
  }
  const font = (name: string) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>', // print at 100 %, not "fit to page"
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
    font('Helvetica-Bold'),
    font('Courier-Bold'),
    font('Helvetica'),
    ...pages.flatMap((body, i) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(SIZE.pageW * MM)} ${n(SIZE.pageH * MM)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${7 + i * 2} 0 R >>`,
      `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
    ]),
  ];
  let file = '%PDF-1.4\n';
  const at = objects.map((o, i) => {
    const pos = file.length;
    file += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return pos;
  });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // One character = one byte (printable() keeps everything under 256).
  const bytes = new Uint8Array(file.length);
  for (let i = 0; i < file.length; i++) bytes[i] = file.charCodeAt(i);
  return bytes;
}
