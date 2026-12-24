// The address of the sticker download page (stickers.html), and reading it back. It opens in the phone's or
// computer's own browser: Telegram's built-in window often blocks file downloads. Codes and title sit after the #,
// so they are never sent to a server; both are already public (they are printed on the box).
import { normaliseCode } from '../../shared/codes.ts';
import { SITE_URL } from '../../shared/constants.ts';

const MAX_CODES = 40;

export function stickersPageUrl(title: string, codes: string[]): string {
  return `${SITE_URL}stickers.html#codes=${codes.map(encodeURIComponent).join(',')}&title=${encodeURIComponent(title)}`;
}

export function readStickersHash(hash: string): { title: string; codes: string[] } {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const codes = (q.get('codes') ?? '').split(',').flatMap((c) => normaliseCode(c) ?? []);
  return { title: (q.get('title') ?? '').trim().slice(0, 60), codes: [...new Set(codes)].slice(0, MAX_CODES) };
}
