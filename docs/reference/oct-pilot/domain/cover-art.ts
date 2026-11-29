// src/domain/cover-art.ts · the generated cover placeholder (screens.md §3.8, architecture §22.5, PO-04, CR-06):
// the zone colour as the fill, the title's first letter large in zone ink, one meeple outline lower right at 18%.
// One drawing for both outputs: inline SVG on the page (components/CoverPlaceholder) and the SVG file that
// /img/cover/<qr> answers when there is no usable cover, so the picture is the same everywhere (BOR-01 AC12).
// Pure: no React, no I/O.

/** Zone fills and inks, as design-tokens.css (same in both themes, except the neutral tile). */
export const ZONE_FILL: Readonly<Record<string, string>> = { P: '#ff6fae', Q: '#ff9f43', S: '#5aa9ff', C: '#4fd18b', K: '#b794ff' };
export const ZONE_INK = '#12151c';
export const UNKNOWN_FILL = { dark: '#262c38', light: '#f3ecdd' } as const;
export const UNKNOWN_INK = { dark: '#f6efe2', light: '#1a1d24' } as const;
export const MOTIF_OPACITY = 0.18;

/** A meeple, outline only, in a 100 × 100 box. */
export const MEEPLE_PATH =
  'M50 8a13 13 0 0 1 13 13c0 5-3 9-6 11l22 8c6 2 9 7 7 12-2 4-7 5-11 4l-7-2 9 26c1 4-2 8-6 8H61L50 70 39 88H29c-4 0-7-4-6-8l9-26-7 2c-4 1-9 0-11-4-2-5 1-10 7-12l22-8c-3-2-6-6-6-11A13 13 0 0 1 50 8z';

export type CoverFrame = 'hero' | 'thumb';

export interface CoverArt {
  viewBox: string;
  width: number;
  height: number;
  initial: { x: number; y: number; size: number; anchor: 'start' | 'middle' };
  motif: { transform: string; strokeWidth: number };
}

export function coverArt(frame: CoverFrame): CoverArt {
  return frame === 'hero'
    ? { viewBox: '0 0 200 100', width: 200, height: 100, initial: { x: 22, y: 80, size: 70, anchor: 'start' }, motif: { transform: 'translate(132 30) scale(0.62)', strokeWidth: 4 } }
    : { viewBox: '0 0 100 100', width: 100, height: 100, initial: { x: 50, y: 70, size: 60, anchor: 'middle' }, motif: { transform: 'translate(56 50) scale(0.44)', strokeWidth: 6 } };
}

/** The title's first letter or digit, upper case; "?" for a title with neither. */
export function coverInitial(title: string): string {
  const m = title.trim().match(/[\p{L}\p{N}]/u);
  return m ? m[0].toLocaleUpperCase('en-SG') : '?';
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The placeholder as an SVG file (for /img/cover). The neutral tile follows the phone's light / dark setting. */
export function coverSvg(initial: string, zoneLetter: string | null, frame: CoverFrame): string {
  const a = coverArt(frame);
  const fill = zoneLetter ? ZONE_FILL[zoneLetter] : undefined;
  const style = fill
    ? `.f{fill:${fill}}.i{fill:${ZONE_INK}}.m{stroke:${ZONE_INK}}`
    : `.f{fill:${UNKNOWN_FILL.dark}}.i{fill:${UNKNOWN_INK.dark}}.m{stroke:${UNKNOWN_INK.dark}}` +
      `@media (prefers-color-scheme: light){.f{fill:${UNKNOWN_FILL.light}}.i{fill:${UNKNOWN_INK.light}}.m{stroke:${UNKNOWN_INK.light}}}`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a.viewBox}" width="${a.width}" height="${a.height}">`,
    `<style>${style}</style>`,
    `<rect class="f" width="${a.width}" height="${a.height}"/>`,
    `<text class="i" x="${a.initial.x}" y="${a.initial.y}" font-size="${a.initial.size}" font-weight="800" text-anchor="${a.initial.anchor}" font-family="Bricolage Grotesque, system-ui, sans-serif">${esc(initial.slice(0, 2))}</text>`,
    `<path class="m" d="${MEEPLE_PATH}" transform="${a.motif.transform}" fill="none" stroke-width="${a.motif.strokeWidth}" stroke-linejoin="round" opacity="${MOTIF_OPACITY}"/>`,
    `</svg>`,
  ].join('');
}
