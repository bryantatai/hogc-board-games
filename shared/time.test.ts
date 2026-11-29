import { describe, expect, it } from 'vitest';
import { sgtDate, sgtIso } from './time.ts';

describe('Singapore timestamps', () => {
  it('writes ISO text with +08:00', () => {
    expect(sgtIso(new Date('2026-11-29T07:04:05.678Z'))).toBe('2026-11-29T15:04:05+08:00');
  });
  it('rolls the date over at midnight Singapore time', () => {
    expect(sgtDate(new Date('2026-11-29T15:59:59Z'))).toBe('2026-11-29');
    expect(sgtDate(new Date('2026-11-29T16:00:00Z'))).toBe('2026-11-30');
  });
});
