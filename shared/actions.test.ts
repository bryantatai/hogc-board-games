import { describe, expect, it } from 'vitest';
import { dispatch, maxAgeFor } from './actions.ts';
import type { TelegramUser } from './initdata.ts';
import { memoryDb } from './views.ts';

const user: TelegramUser = { id: '1', firstName: 'A', lastName: '', username: '', languageCode: '', allowsWriteToPm: false };
const ok = { db: memoryDb({}), authenticate: (raw: unknown) => (raw === 'good' ? user : null) };

describe('dispatch', () => {
  it('rejects a body without an action', () => {
    expect(dispatch(null, ok)).toMatchObject({ ok: false, code: 'invalid' });
    expect(dispatch({ initData: 'good' }, ok)).toMatchObject({ ok: false, code: 'invalid' });
  });

  it('checks sign-in before anything else about the action', () => {
    expect(dispatch({ action: 'nope', initData: 'bad' }, ok)).toMatchObject({ ok: false, code: 'unauthorized' });
    expect(dispatch({ action: 'nope', initData: 'good' }, ok)).toMatchObject({ ok: false, code: 'invalid' });
  });

  it('validates the payload', () => {
    expect(dispatch({ action: 'copy.get', initData: 'good', payload: {} }, ok)).toMatchObject({ ok: false, code: 'invalid' });
    expect(dispatch({ action: 'copy.get', initData: 'good', payload: { code: 'ZZZ-Z' } }, ok)).toMatchObject({
      ok: false,
      code: 'not_found',
    });
  });

  it('runs session', () => {
    expect(dispatch({ action: 'session', initData: 'good' }, ok)).toEqual({ ok: true, data: { member: false, role: 'member', writeAccess: 'unknown', scaleReturns: false, weighBorrow: false, maxGames: 30 } });
  });

  it('uses the 24 h window for reads', () => {
    expect(maxAgeFor('copy.get')).toBe(86400);
    expect(maxAgeFor('unknown')).toBe(86400);
  });
});
