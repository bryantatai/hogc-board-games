// formula-guard.test.ts · integration-spec §4, US-ONB-03 AC7; fixture F-apostrophe
import { describe, expect, it } from 'vitest';
import { csvCell, guardText, isFormulaLike, unguardText } from './formula-guard';

describe('formula guard (spec §4)', () => {
  it.each(['=HYPERLINK("x")', '+65 group', '-', '@home', '\uff1d1+1', '\uff0b65', '\uff0dx', '\uff20x'])(
    '%j is stored with one leading apostrophe and read back as typed', (s) => {
      expect(isFormulaLike(s)).toBe(true);
      expect(guardText(s)).toBe(`'${s}`);
      expect(unguardText(guardText(s))).toBe(s);
    });
  it.each(['Jun Wei', 'East 3', "'quoted", "O'Neil", '1+1'])('%j is left alone', (s) => {
    expect(guardText(s)).toBe(s);
    expect(unguardText(s)).toBe(s);
  });
  it('removes only the one apostrophe the guard added (F-apostrophe)', () => {
    expect(unguardText("'=HYPERLINK(\"x\")")).toBe('=HYPERLINK("x")');
    expect(unguardText("''=x")).toBe("''=x");
  });
  it('guards CSV cells too (spec §4 step 5)', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('a,b')).toBe('"a,b"');
  });
});
