// src/domain/cover.ts · CR-06, PO-04, US-BOR-01 AC1/AC10–AC12, US-IC-06 AC1, INT P-09, architecture.md §22.5
// Pure. Games.cover_url → a cover source (D3), or null with a reason for the catalogue check. The same host rules
// guard the server's fetch (SSRF, P-09), so a cover the check accepts is one the server may ask for.
import type { CoverSource, DriveFileId, QrId } from '@/lib/sheets/adapter';
import { coverInitial } from './cover-art';

const DRIVE_ID = /^[A-Za-z0-9_-]{20,100}$/;

/** P-09: no IP literal, localhost, .local or .internal host (the WHATWG parser turns 2130706433 into 127.0.0.1). */
export function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, '');
  if (h === '' || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true; // IPv4 (after normalisation)
  if (h.startsWith('[') || h.includes(':')) return true; // IPv6
  if (!h.includes('.')) return true; // single-label hosts
  return false;
}

export type CoverParse = { ok: true; source: CoverSource | null } | { ok: false; reason: 'bad_cover_url' };

/** Blank → no cover (placeholder). A Drive link → {drive, fileId}. Another https image → {url}. Else bad_cover_url. */
export function parseCoverUrl(raw: string | null | undefined): CoverParse {
  const s = (raw ?? '').trim();
  if (s === '') return { ok: true, source: null };
  if (/\s/.test(s) || s.length > 2000) return { ok: false, reason: 'bad_cover_url' };
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return { ok: false, reason: 'bad_cover_url' };
  }
  if (url.protocol !== 'https:' || url.username || url.password || isBlockedHost(url.hostname)) {
    return { ok: false, reason: 'bad_cover_url' };
  }
  if (url.hostname === 'drive.google.com') {
    const m = /^\/file\/d\/([^/]+)/.exec(url.pathname);
    const id = m ? m[1]! : url.pathname === '/open' ? url.searchParams.get('id') : null;
    if (id && DRIVE_ID.test(id)) return { ok: true, source: { kind: 'drive', fileId: id as DriveFileId } };
    return { ok: false, reason: 'bad_cover_url' };
  }
  return { ok: true, source: { kind: 'url', url: url.href } };
}

/** `v` in /img/cover/<qr>?v=…: the first 8 hex of sha-256(cover_url), so a new cover shows at once (§22.5). */
export function coverVersion(coverUrl: string, sha256Hex: (s: string) => string): string {
  return sha256Hex(coverUrl.trim()).slice(0, 8);
}

export type CoverModel =
  | { kind: 'placeholder'; initial: string; zoneLetter: string | null }
  | { kind: 'image'; src: string; initial: string; zoneLetter: string | null };

/** What S1, S4, S6 and S8 draw: always the placeholder first; the image only over it (BOR-01 AC10). */
export function coverModel(
  game: { qrId: QrId; title: string; coverUrl: string | null; cover: CoverSource | null },
  zoneLetter: string | null,
  sha256Hex: (s: string) => string,
): CoverModel {
  const initial = coverInitial(game.title);
  if (!game.cover || !game.coverUrl) return { kind: 'placeholder', initial, zoneLetter };
  return { kind: 'image', src: `/img/cover/${game.qrId.toLowerCase()}?v=${coverVersion(game.coverUrl, sha256Hex)}`, initial, zoneLetter };
}
