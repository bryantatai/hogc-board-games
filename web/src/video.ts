// A YouTube link → what the in-app clip player needs. Crew set where the clip starts with YouTube's own
// "Share → Start at" (…?t=42); an optional &end=57 sets where it stops. Without them: the first CLIP_SECONDS.

export const CLIP_SECONDS = 20;

export interface Clip {
  id: string;
  start: number;
  /** null = play to the end (Shorts). */
  end: number | null;
  portrait: boolean;
}

const ID = /^[A-Za-z0-9_-]{11}$/;

/** "42", "42s", "1m2s", "1h2m3s" → seconds; anything else → null. */
export function seconds(raw: string | null): number | null {
  if (!raw) return null;
  const s = raw.trim();
  if (/^\d+$/.test(s)) return Number(s);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(s);
  if (!m || s === '') return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

export function clipOf(url: string): Clip | null {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.)/, '');
  let id: string | null = null;
  let portrait = false;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0] ?? null;
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts[0] === 'watch') id = u.searchParams.get('v');
    else if (['embed', 'shorts', 'live', 'v'].includes(parts[0] ?? '')) id = parts[1] ?? null;
    portrait = parts[0] === 'shorts';
  }
  if (!id || !ID.test(id)) return null;
  const start = seconds(u.searchParams.get('t') ?? u.searchParams.get('start')) ?? 0;
  const endRaw = seconds(u.searchParams.get('end'));
  // A Short is already short: play all of it unless an end is given.
  const end = endRaw !== null && endRaw > start ? endRaw : portrait ? null : start + CLIP_SECONDS;
  return { id, start, end, portrait };
}

/** The privacy-enhanced player: no YouTube cookies until someone presses play; muted so it can start on tap. */
export function embedUrl(c: Clip): string {
  const p = new URLSearchParams({
    start: String(c.start),
    ...(c.end === null ? {} : { end: String(c.end) }),
    autoplay: '1',
    mute: '1',
    playsinline: '1',
    rel: '0',
    cc_load_policy: '1',
    modestbranding: '1',
    // Shorts loop like they do on YouTube (loop needs the playlist param).
    ...(c.portrait ? { loop: '1', playlist: c.id } : {}),
  });
  return `https://www.youtube-nocookie.com/embed/${c.id}?${p.toString()}`;
}

/** Shorts have a sharp portrait thumbnail (oar2); videos the usual 4:3 one. */
export const thumbUrl = (c: Clip): string => `https://i.ytimg.com/vi/${c.id}/${c.portrait ? 'oar2' : 'hqdefault'}.jpg`;
