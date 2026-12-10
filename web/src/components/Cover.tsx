// A game's cover, best first: the crew's box photo (through the API) → the publisher cover from data/games.csv
// (cover_url, lazy) → the generated title cover (brand colour, thin frame, title in Anton; ported from the prototype).
// The generated cover is always drawn underneath, so a slow or broken picture never leaves a blank box.
import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { covers } from 'virtual:hogc-covers';
import type { Api } from '../api.ts';

export interface CoverSources {
  api: Api | null;
  /** game_ids with a crew box photo. */
  boxPhotos: ReadonlySet<string>;
}

export const CoverContext = createContext<CoverSources>({ api: null, boxPhotos: new Set() });

const boxCache = new Map<string, Promise<string | null>>();

function boxPhoto(api: Api, gameId: string): Promise<string | null> {
  let p = boxCache.get(gameId);
  if (!p) {
    p = api.call('game.photo', { gameId }).then((r) => (r.kind === 'ok' ? `data:image/jpeg;base64,${r.data.base64}` : null));
    boxCache.set(gameId, p);
  }
  return p;
}

/** The picture over the generated cover: box photo first, then the publisher cover; nothing if both fail. */
function Picture({ gameId, eager }: { gameId: string; eager: boolean }) {
  const { api, boxPhotos } = useContext(CoverContext);
  const hasBox = !!api && boxPhotos.has(gameId);
  const [box, setBox] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!hasBox || !api) return;
    let live = true;
    void boxPhoto(api, gameId).then((src) => live && setBox(src));
    return () => {
      live = false;
    };
  }, [api, gameId, hasBox]);
  const src = box ?? (failed ? undefined : covers[gameId]);
  if (!src) return null;
  return (
    <img
      class={`cv-img${loaded ? ' on' : ''}`}
      src={src}
      alt=""
      // The one big cover at the top of a game's page is wanted now; covers in lists wait until they scroll into view.
      loading={eager ? 'eager' : 'lazy'}
      {...(eager ? { fetchpriority: 'high' } : {})}
      decoding="async"
      referrerpolicy="no-referrer"
      onLoad={() => setLoaded(true)}
      onError={() => (box ? setBox(null) : setFailed(true))}
    />
  );
}

const PALETTE: readonly [bg: string, fg: string][] = [
  ['#FFC72C', '#111111'],
  ['#111111', '#FFC72C'],
  ['#F26B1D', '#111111'],
  ['#E2412E', '#FFFFFF'],
  ['#FFF4D2', '#111111'],
];

/** The same game always gets the same colours. */
export function paletteFor(gameId: string): readonly [string, string] {
  let h = 0;
  for (const c of gameId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}

/** Title → lines and font size, as the prototype does it. */
export function coverLayout(title: string) {
  const t = title.toUpperCase();
  const max = t.length > 24 ? 11 : 12;
  const lines: string[] = [];
  let line = '';
  for (const w of t.split(' ')) {
    if ((line + ' ' + w).trim().length > max && line) {
      lines.push(line);
      line = w;
    } else {
      line = (line + ' ' + w).trim();
    }
  }
  if (line) lines.push(line);
  const longest = Math.max(...lines.map((l) => l.length), 1);
  const size = Math.max(28, Math.min(68, Math.floor(256 / (longest * 0.5))));
  const lineHeight = size * 1.04;
  const firstY = 378 - (lines.length - 1) * lineHeight;
  return { lines, size, lineHeight, firstY };
}

export function Cover({ title, gameId, class: cls = '' }: { title: string; gameId: string; class?: string }) {
  const [bg, fg] = paletteFor(gameId);
  const { lines, size, lineHeight, firstY } = coverLayout(title);
  return (
    <span class={`cv ${cls}`}>
      <svg viewBox="0 0 300 400" role="img" aria-label={`${title} box`} preserveAspectRatio="xMidYMid slice">
        <rect width="300" height="400" fill={bg} />
        <rect x="10" y="10" width="280" height="380" rx="10" fill="none" stroke={fg} stroke-opacity="0.22" stroke-width="2" />
        <rect x="22" y="28" width="44" height="6" rx="3" fill={fg} opacity="0.45" />
        {lines.map((l, i) => {
          const squeeze = l.length * size * 0.5 > 256;
          return (
            <text
              key={i}
              x="22"
              y={Math.round(firstY + i * lineHeight)}
              font-family="Anton, Impact, 'Arial Narrow', sans-serif"
              font-size={size}
              fill={fg}
              {...(squeeze ? { textLength: 256, lengthAdjust: 'spacingAndGlyphs' } : {})}
            >
              {l}
            </text>
          );
        })}
      </svg>
      <Picture gameId={gameId} eager={cls.split(' ').includes('cv-big')} />
    </span>
  );
}
