// src/domain/zones.ts · UX D1, UX-31, microcopy fmt.zone_*; Games.zone is shown as typed (Q-26).
// Pure. "Strategy · 3" → tile S3 + word Strategy. Anything else shows the IC's text in a neutral tile.
export const ZONE_LETTERS = { party: 'P', quick: 'Q', strategy: 'S', 'co-op': 'C', coop: 'C', classics: 'K' } as const;
const WORDS: Record<string, string> = { P: 'Party', Q: 'Quick', S: 'Strategy', C: 'Co-op', K: 'Classics' };

export type Zone = { kind: 'zone'; letter: string; number: string; word: string } | { kind: 'raw'; raw: string };

export function parseZone(text: string | null | undefined): Zone {
  const raw = (text ?? '').trim();
  const m = /^([A-Za-z-]+)\s*[\u{b7}\u{2022}|/-]?\s*(\d{1,2})$/u.exec(raw);
  if (m) {
    const letter = (ZONE_LETTERS as Record<string, string>)[m[1]!.toLowerCase()];
    if (letter) return { kind: 'zone', letter, number: m[2]!, word: WORDS[letter]! };
  }
  return { kind: 'raw', raw };
}
