// Shrinks a camera photo on the phone before upload (SPEC US-RET-03: ≤ 400 KB JPEG). Re-encoding through a canvas
// also drops the EXIF block, so no location or device data leaves the phone.

export interface Shrunk {
  /** For the preview <img>. */
  dataUrl: string;
  /** What the API gets: base64 JPEG without the "data:" prefix. */
  base64: string;
}

/** SPEC allows 400 KB; 250 KB keeps the scale display sharp and uploads faster on a phone. */
export const MAX_PHOTO_BYTES = 250_000;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('not an image'));
    img.src = url;
  });
}

/** Approximate decoded size of a base64 string. */
export const base64Bytes = (b64: string) => Math.floor((b64.length * 3) / 4);

export async function shrinkPhoto(file: Blob, maxBytes = MAX_PHOTO_BYTES): Promise<Shrunk> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    let side = 1280;
    let quality = 0.82;
    for (let i = 0; i < 8; i++) {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      if (base64Bytes(base64) <= maxBytes) return { dataUrl, base64 };
      side = Math.round(side * 0.8);
      quality = Math.max(0.5, quality - 0.08);
    }
    throw new Error('photo too large');
  } finally {
    URL.revokeObjectURL(url);
  }
}
