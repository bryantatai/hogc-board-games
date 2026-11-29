// src/domain/photo-rules.ts · BR-28, US-RET-12 (AC3–AC5), US-NFR-17 AC2, L-06 (file names), L-07 (fallback)
// Pure; used on the phone and on the server. Magic numbers, the photo guidance per check, the fallback gate.
import type { CheckMethod, LoanId, QrId, RequestId, ReturnReading } from '@/lib/sheets/adapter';
import type { CopyKey } from '@/copy/t';

export type ImageKind = 'jpeg' | 'png' | 'webp' | 'heic';
export const CONTENT_TYPES = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
export const EXTENSIONS = { jpeg: 'jpg', png: 'png', webp: 'webp' } as const;
const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1', 'heif']);

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** P-02 magic numbers: JPEG FF D8 FF · PNG 89 50 4E 47 0D 0A 1A 0A · WebP RIFF….WEBP · HEIC/HEIF ftyp brands. */
export function sniffImage(b: Uint8Array): ImageKind | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'webp';
  if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp' && HEIF_BRANDS.has(ascii(b, 8, 12))) return 'heic';
  return null;
}

/** Does the declared content type match the bytes? (P-02: otherwise `not_image`.) */
export function matchesContentType(b: Uint8Array, contentType: string): boolean {
  const k = sniffImage(b);
  return k !== null && k !== 'heic' && CONTENT_TYPES[k] === contentType;
}

/** RET-03 AC1, RET-05 AC1/AC5, RET-06 (PO-02): what the photo must show. */
export function photoGuidance(checkMethod: CheckMethod | null, reading: ReturnReading['kind'] | null): CopyKey {
  if (checkMethod === 'weight') return reading === 'no_scale' ? 'return.photo.how_box' : 'return.photo.how_weight';
  if (checkMethod === 'layout_card') return 'return.photo.how_layout';
  return 'return.photo.how_box'; // screens.md S7 no_check: "a photo of the box is still asked for"

}

/** L-07: "Return without a photo" only after 2 upload failures the server saw, and only with PHOTO_FALLBACK on. */
export const FALLBACK_AFTER_FAILURES = 2;
export function fallbackAllowed(setting: boolean, failedUploads: number): boolean {
  return setting && failedUploads >= FALLBACK_AFTER_FAILURES;
}

/** L-06 / INT P-04: YYYY-MM-DD_<qr_id>_<loan_id or L-none>_<request_id>[-n].<ext>. No names or phones. */
export function photoFileName(
  sgDate: string, qrId: QrId, loanId: LoanId | null, requestId: RequestId, n: number, kind: keyof typeof EXTENSIONS,
): string {
  const suffix = n >= 2 ? `-${n}` : '';
  return `${sgDate}_${qrId}_${loanId ?? 'L-none'}_${requestId}${suffix}.${EXTENSIONS[kind]}`;
}

/** The month folder for a photo (P-04): YYYY-MM of the SG date. */
export function monthFolderName(sgDate: string): string {
  return sgDate.slice(0, 7);
}
