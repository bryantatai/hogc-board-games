import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApi, fetchTransport, toResult, trackPhases, type Phase } from './api.ts';
import { createMockTransport } from './mock-api.ts';
import { MOCK_USER } from './tg-mock.ts';

afterEach(() => {
  vi.useRealTimers();
});

describe('fetchTransport', () => {
  it('POSTs the body with no headers (text/plain, no CORS preflight) and follows the redirect', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"ok":true,"data":1}', { status: 200 }));
    const send = fetchTransport('https://script.google.com/macros/s/ID/exec', fetchImpl);
    await expect(send('{"a":1}')).resolves.toEqual({ ok: true, data: 1 });
    expect(fetchImpl).toHaveBeenCalledWith('https://script.google.com/macros/s/ID/exec', {
      method: 'POST',
      body: '{"a":1}',
      redirect: 'follow',
    });
  });

  it('treats an HTTP error as a failure', async () => {
    const send = fetchTransport('u', async () => new Response('nope', { status: 500 }));
    await expect(send('x')).rejects.toThrow('HTTP 500');
  });
});

describe('createApi', () => {
  it('sends {action, initData, requestId, payload}', async () => {
    const transport = vi.fn(async (_body: string) => ({ ok: true, data: { member: true, role: 'member' } }));
    const api = createApi(transport, 'INIT', () => 'r-aaaaaaaaaaaaaaaaaaaa');
    await expect(api.call('session', {})).resolves.toEqual({ kind: 'ok', data: { member: true, role: 'member' } });
    expect(JSON.parse(transport.mock.calls[0]![0])).toEqual({ action: 'session', initData: 'INIT', requestId: 'r-aaaaaaaaaaaaaaaaaaaa', payload: {} });
  });

  it('makes a fresh request id per call by default', async () => {
    const bodies: string[] = [];
    const api = createApi(async (b) => (bodies.push(b), { ok: true, data: null }), 'INIT');
    await api.call('session', {});
    await api.call('session', {});
    const [a, b] = bodies.map((x) => JSON.parse(x).requestId as string);
    expect(a).toMatch(/^r-[a-z2-7]{20}$/);
    expect(a).not.toBe(b);
  });

  it('turns a network failure into an error result', async () => {
    const api = createApi(async () => {
      throw new TypeError('Failed to fetch');
    }, 'INIT');
    await expect(api.call('session', {})).resolves.toMatchObject({ kind: 'error', code: 'network' });
  });
});

describe('toResult', () => {
  it.each([
    [{ ok: false, code: 'conflict', message: 'Just taken' }, { kind: 'conflict', message: 'Just taken' }],
    [{ ok: false, code: 'unauthorized', message: 'm' }, { kind: 'unauthorized', message: 'm' }],
    [{ ok: false, code: 'forbidden', message: 'm' }, { kind: 'forbidden', message: 'm' }],
    [{ ok: false, code: 'not_found', message: 'm' }, { kind: 'not_found', message: 'm' }],
    [{ ok: false, code: 'busy', message: 'm' }, { kind: 'error', code: 'busy', message: 'm' }],
    [{ ok: false, code: 'invalid', message: 'm' }, { kind: 'error', code: 'invalid', message: 'm' }],
    [{ ok: false, code: 'error', message: 'm' }, { kind: 'error', code: 'error', message: 'm' }],
    [{ ok: false, code: 'weird' }, { kind: 'error', code: 'error', message: '' }],
    ['<html>', { kind: 'error', code: 'bad_response', message: 'Unexpected reply from the library.' }],
  ])('%j → %j', (json, want) => expect(toResult(json)).toEqual(want));
});

describe('trackPhases (saving states)', () => {
  it('busy at once, slow at 3 s, stuck at 15 s', async () => {
    vi.useFakeTimers();
    const phases: Phase[] = [];
    void trackPhases(new Promise(() => {}), (p) => phases.push(p));
    expect(phases).toEqual(['busy']);
    vi.advanceTimersByTime(2999);
    expect(phases).toEqual(['busy']);
    vi.advanceTimersByTime(1);
    expect(phases).toEqual(['busy', 'slow']);
    vi.advanceTimersByTime(12000);
    expect(phases).toEqual(['busy', 'slow', 'stuck']);
  });

  it('stops the timers once the answer arrives', async () => {
    vi.useFakeTimers();
    const phases: Phase[] = [];
    await trackPhases(Promise.resolve(1), (p) => phases.push(p));
    vi.advanceTimersByTime(20000);
    expect(phases).toEqual(['busy']);
  });
});

describe('mock API', () => {
  const initData = `user=${encodeURIComponent(JSON.stringify(MOCK_USER))}&auth_date=1&hash=mock`;
  const api = createApi(createMockTransport(), initData);

  it('answers like the backend', async () => {
    await expect(api.call('copy.get', { code: 'cdn-b' })).resolves.toMatchObject({ kind: 'ok', data: { code: 'CDN-B', status: 'free' } });
    await expect(api.call('copy.get', { code: 'TTR-A' })).resolves.toMatchObject({ kind: 'ok', data: { status: 'out', outWithInitials: 'J.H.' } });
    await expect(api.call('copy.get', { code: 'ZZZ-9' })).resolves.toMatchObject({ kind: 'not_found' });
    await expect(api.call('session', {})).resolves.toEqual({ kind: 'ok', data: { member: true, role: 'member', writeAccess: 'allowed', scaleReturns: false, weighBorrow: false, maxGames: 30 } });
  });

  it('never sends weights or tolerances to members', async () => {
    for (const code of ['CDN-B', 'TTR-A', 'NFR-19', 'SCD-A']) {
      const r = await api.call('copy.get', { code });
      expect(JSON.stringify(r)).not.toMatch(/weight|tolerance/i);
    }
  });

  it('rejects calls without a user', async () => {
    await expect(createApi(createMockTransport(), '').call('session', {})).resolves.toMatchObject({ kind: 'unauthorized' });
  });
});
