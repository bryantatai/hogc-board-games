import { describe, expect, it } from 'vitest';
import { guardText, isFormulaLike, unguardText } from './neutralise.ts';

describe('formula guard', () => {
  it.each(['=HYPERLINK("x")', '+65 group', '-', '@home', '＝1+1', '＋65', '－x', '＠x'])(
    '%j is stored with one leading apostrophe and read back as typed',
    (s) => {
      expect(isFormulaLike(s)).toBe(true);
      expect(guardText(s)).toBe(`'${s}`);
      expect(unguardText(guardText(s))).toBe(s);
    },
  );

  it.each(['Jun Wei', 'East 3', "'quoted", "O'Neil", '1+1'])('%j is left alone', (s) => {
    expect(guardText(s)).toBe(s);
    expect(unguardText(s)).toBe(s);
  });

  it('removes only the one apostrophe the guard added', () => {
    expect(unguardText("'=HYPERLINK(\"x\")")).toBe('=HYPERLINK("x")');
    expect(unguardText("''=x")).toBe("''=x");
  });
});
