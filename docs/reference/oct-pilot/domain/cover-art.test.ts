// cover-art.test.ts · the generated placeholder (screens §3.8, BOR-01 AC1/AC12): zone fill, initial, motif, no markup
// injection from a title, and the neutral tile for a zone the app can't read.
import { describe, expect, it } from 'vitest';
import { coverInitial, coverSvg, ZONE_FILL } from './cover-art';

describe('coverInitial', () => {
  it.each([
    ['Codenames', 'C'], ['  7 Wonders', '7'], ['"Ticket to Ride"', 'T'], ['élan', 'É'], ['???', '?'], ['', '?'],
  ])('%j → %s', (title, want) => expect(coverInitial(title)).toBe(want));
});

describe('coverSvg', () => {
  it('uses the zone fill and zone ink, with the meeple at 18%', () => {
    const s = coverSvg('C', 'P', 'hero');
    expect(s).toContain(`fill:${ZONE_FILL.P}`);
    expect(s).toContain('viewBox="0 0 200 100"');
    expect(s).toContain('opacity="0.18"');
    expect(s).toMatch(/>C<\/text>/);
  });
  it('a square for thumbnails; the neutral tile follows light / dark when the zone is unknown', () => {
    const s = coverSvg('?', null, 'thumb');
    expect(s).toContain('viewBox="0 0 100 100"');
    expect(s).toContain('prefers-color-scheme: light');
  });
  it('escapes the initial', () => {
    expect(coverSvg('<', 'S', 'thumb')).toContain('>&#60;</text>');
  });
});
