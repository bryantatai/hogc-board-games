// "A phone scanning the sticker on a game box": illScan + qr() from the member prototype (private/design/, local only).

/** The prototype's decorative QR: a seeded pattern with three finder squares and a heart in the middle. */
function qrCells(n = 21): [number, number][] {
  let s = 3;
  const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const cells: [number, number][] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const inFinder = (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
      const inCentre = x >= 7 && x <= 13 && y >= 7 && y <= 13;
      if (!inFinder && !inCentre && r() < 0.5) cells.push([x, y]);
    }
  }
  return cells;
}

const CELLS = qrCells();

function Finder({ x, y }: { x: number; y: number }) {
  return (
    <>
      <rect x={x} y={y} width="7" height="7" fill="#111" />
      <rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" />
      <rect x={x + 2} y={y + 2} width="3" height="3" fill="#111" />
    </>
  );
}

export function ScanPicture() {
  return (
    <svg class="scanpic" viewBox="0 0 168 132" role="img" aria-label="A phone scanning the sticker on a game box">
      <ellipse cx="62" cy="124" rx="56" ry="6" fill="#000" opacity=".1" />
      <polygon points="10,58 30,42 112,42 92,58" fill="#2E2E2E" />
      <polygon points="92,58 112,42 112,106 92,122" fill="#000" />
      <rect x="10" y="58" width="82" height="64" fill="#111" />
      <rect x="30" y="70" width="40" height="40" rx="4" fill="#fff" />
      <g transform="translate(33 73) scale(1.62)">
        {CELLS.map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="1.04" height="1.04" fill="#111" />
        ))}
        <Finder x={0} y={0} />
        <Finder x={14} y={0} />
        <Finder x={0} y={14} />
        <rect x="7.5" y="7.5" width="6" height="6" rx="1.4" fill="#FFC72C" />
        <path d="M10.5 12.3s-2-1.3-2-2.6a1 1 0 0 1 2-.3 1 1 0 0 1 2 .3c0 1.3-2 2.6-2 2.6z" fill="#111" />
      </g>
      <g transform="rotate(-12 134 60)">
        <rect x="108" y="8" width="54" height="100" rx="11" fill="#111" />
        <rect x="113" y="17" width="44" height="82" rx="6" fill="#fff" />
        <path d="M119 40v-7h7M151 40v-7h-7M119 76v7h7M151 76v7h-7" stroke="#111" stroke-width="2.8" fill="none" stroke-linecap="round" />
        <g class="sweepbar">
          <rect x="119" y="56.5" width="32" height="3.4" rx="1.7" fill="#E2412E" />
        </g>
      </g>
    </svg>
  );
}
