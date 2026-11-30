import { describe, expect, it } from 'vitest';
import { CLIP_SECONDS, clipOf, embedUrl, seconds } from './video.ts';

describe('clipOf', () => {
  it('reads the id from the usual YouTube link shapes', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=share',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
    ]) {
      expect(clipOf(url)).toEqual({ id: 'dQw4w9WgXcQ', start: 0, end: CLIP_SECONDS, portrait: false });
    }
  });

  it('uses Share → Start at, and an optional end', () => {
    expect(clipOf('https://youtu.be/dQw4w9WgXcQ?t=42')).toEqual({ id: 'dQw4w9WgXcQ', start: 42, end: 42 + CLIP_SECONDS, portrait: false });
    expect(clipOf('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s&end=80')).toEqual({ id: 'dQw4w9WgXcQ', start: 65, end: 80, portrait: false });
    expect(clipOf('https://youtu.be/dQw4w9WgXcQ?t=30&end=10')?.end).toBe(30 + CLIP_SECONDS);
  });

  it('refuses anything that is not a YouTube video', () => {
    expect(clipOf('https://vimeo.com/123')).toBeNull();
    expect(clipOf('https://www.youtube.com/@somechannel')).toBeNull();
    expect(clipOf('not a link')).toBeNull();
    expect(clipOf('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
  });

  it('plays a Short whole, portrait, looping', () => {
    const c = clipOf('https://www.youtube.com/shorts/dQw4w9WgXcQ');
    expect(c).toEqual({ id: 'dQw4w9WgXcQ', start: 0, end: null, portrait: true });
    const u = new URL(embedUrl(c!));
    expect(u.searchParams.has('end')).toBe(false);
    expect(u.searchParams.get('loop')).toBe('1');
    expect(u.searchParams.get('playlist')).toBe('dQw4w9WgXcQ');
  });

  it('parses times', () => {
    expect(seconds('90')).toBe(90);
    expect(seconds('1h2m3s')).toBe(3723);
    expect(seconds('abc')).toBeNull();
  });

  it('embeds through youtube-nocookie, muted, inline, with captions', () => {
    const u = new URL(embedUrl({ id: 'dQw4w9WgXcQ', start: 5, end: 25, portrait: false }));
    expect(u.origin).toBe('https://www.youtube-nocookie.com');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ start: '5', end: '25', mute: '1', playsinline: '1', cc_load_policy: '1' });
  });
});
