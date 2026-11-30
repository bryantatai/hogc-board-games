// "See it in action" / "How to play": opens the crew-approved YouTube video with Telegram's openLink.
import type { Video } from '../../../shared/api.ts';

export function VideoButton({ video, label, onOpen }: { video: Video; label: string; onOpen: (url: string) => void }) {
  return (
    <button type="button" class="vbtn" onClick={() => onOpen(video.url)} title={video.title}>
      <span class="vplay" aria-hidden="true">
        ▶
      </span>
      {label}
    </button>
  );
}
