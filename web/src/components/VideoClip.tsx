// "See it in action" plays a short clip right on the page (no leaving the app). Only the thumbnail loads at first;
// the YouTube player (heavy) loads on tap, from youtube-nocookie. A small link opens YouTube if a video won't embed.
import { useState } from 'preact/hooks';
import type { Video } from '../../../shared/api.ts';
import { clipOf, embedUrl, thumbUrl } from '../video.ts';
import { T } from '../copy.ts';
import { VideoButton } from './VideoButton.tsx';

export function VideoClip({ video, onOpen }: { video: Video; onOpen: (url: string) => void }) {
  const clip = clipOf(video.url);
  const [playing, setPlaying] = useState(false);
  // Not a YouTube link we understand: keep the old button.
  if (!clip) return <VideoButton video={video} label={T.seeInAction} onOpen={onOpen} />;
  return (
    <section class={clip.portrait ? 'clip portrait' : 'clip'} aria-label={T.seeInAction}>
      <div class="clip-box">
        {playing ? (
          <iframe
            src={embedUrl(clip)}
            title={video.title || T.seeInAction}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerpolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button type="button" class="clip-poster" onClick={() => setPlaying(true)}>
            <img
              src={thumbUrl(clip)}
              alt=""
              loading="lazy"
              decoding="async"
              onError={(e) => {
                // A Short without a portrait thumbnail: the standard one (cropped to fit).
                const img = e.currentTarget as HTMLImageElement;
                const fallback = `https://i.ytimg.com/vi/${clip.id}/hqdefault.jpg`;
                if (img.src !== fallback) img.src = fallback;
              }}
            />
            <span class="clip-cta">
              <span class="vplay" aria-hidden="true">
                ▶
              </span>
              {T.seeInAction}
            </span>
          </button>
        )}
      </div>
      {playing && (
        <button type="button" class="clip-out" onClick={() => onOpen(video.url)}>
          {T.clipOpenYoutube}
        </button>
      )}
    </section>
  );
}
