// Generated title cover, ported from genCover in the member prototype (private/design/, local only): a brand colour, a thin frame and
// the title in Anton. No publisher art and no outside images (decision PO-09).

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
    </span>
  );
}
