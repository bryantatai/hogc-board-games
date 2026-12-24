import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GUIDES, PICS, QUESTIONS, guideText, matches, questionText } from './help.ts';

const questions = QUESTIONS.flatMap((g) => g.items);
const find = (s: string) => [...GUIDES.filter((g) => matches(guideText(g), s)).map((g) => g.id), ...questions.filter((q) => matches(questionText(q), s)).map((q) => q.q)];

describe('crew help', () => {
  it('has a picture file for every step, and no spare ones', () => {
    const used = new Set(GUIDES.flatMap((g) => g.steps.map((s) => s.pic)));
    expect([...used].sort()).toEqual(Object.keys(PICS).sort());
    for (const p of used) expect(existsSync(`web/public/guide/${p}.webp`), p).toBe(true);
    expect(readdirSync('web/public/guide').length).toBe(used.size);
  });

  it('keeps every step to one short line and every answer short', () => {
    for (const s of GUIDES.flatMap((g) => g.steps)) expect(s.text.split(' ').length, s.text).toBeLessThanOrEqual(9);
    for (const q of questions) expect(q.a.split(' ').length, q.q).toBeLessThanOrEqual(30);
  });

  it('finds what crew are likely to type', () => {
    expect(find('telegram id')).toContain('crew');
    expect(find('how do I add crew?')).toContain('How do I add a crew member?');
    expect(find('game id')).toContain('Where is the game ID?');
    expect(find('wifi')).toContain('hotspot');
    expect(find('zero')).toContain('The scale says Needs zeroing');
    expect(find('cant find box')).toContain("I can't find a box");
    expect(find('qr')).toContain('add');
    expect(find('spaghetti')).toEqual([]);
  });

  it('never tells how close a weight must be (members can read the published code)', () => {
    const all = [...GUIDES.map(guideText), ...questions.map(questionText)].join(' ');
    expect(all).not.toMatch(/tolerance|\d+\s?(g|grams)\b/i);
  });
});
