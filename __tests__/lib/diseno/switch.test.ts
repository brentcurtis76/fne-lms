// @vitest-environment node
/**
 * Diseño 2027, release 1: the shared switch readers (lib/diseno/switch.ts, lib/diseno/statusClient.ts).
 * Fakes only; no database.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DISENO_NOT_FOUND_BODY,
  isDisenoEnabled,
  isDisenoOnForCaller,
  parseSchoolId,
  sendDisenoNotFound,
} from '../../../lib/diseno/switch';
import { DISENO_STATUS_PATH, fetchDisenoStatus } from '../../../lib/diseno/statusClient';

function client(answer: { data?: unknown; error?: unknown } | (() => never)) {
  return {
    rpc: vi.fn(async () => {
      if (typeof answer === 'function') return answer();
      return { data: answer.data ?? null, error: answer.error ?? null };
    }),
  } as any;
}

describe('parseSchoolId', () => {
  it('accepts a positive integer or a string of digits', () => {
    expect(parseSchoolId(7)).toBe(7);
    expect(parseSchoolId('42')).toBe(42);
  });

  it.each([0, -3, 1.5, '0', '-1', '01', ' 4', '4a', '', null, undefined, true, ['4'], {}, Number.MAX_SAFE_INTEGER + 2, '99999999999999999'])(
    'refuses %j',
    (raw) => {
      expect(parseSchoolId(raw)).toBeNull();
    }
  );

  it('accepts the largest 32-bit integer, as a number and as a string', () => {
    expect(parseSchoolId(2147483647)).toBe(2147483647);
    expect(parseSchoolId('2147483647')).toBe(2147483647);
  });

  it.each([2147483648, '2147483648', 4294967296, '4294967296', 99999999999, '99999999999'])(
    'refuses %j, beyond the 32-bit integer range of a school id',
    (raw) => {
      expect(parseSchoolId(raw)).toBeNull();
    }
  );
});

describe('sendDisenoNotFound', () => {
  it('answers 404 with the one body', () => {
    const json = vi.fn();
    const res = { status: vi.fn(() => ({ json })) } as any;
    sendDisenoNotFound(res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({ error: 'No encontrado' });
    expect(DISENO_NOT_FOUND_BODY).toEqual({ error: 'No encontrado' });
  });
});

describe('isDisenoOnForCaller (the caller\'s session, diseno_school_is_on)', () => {
  it('is true only for data === true, asked with the school id', async () => {
    const session = client({ data: true });
    await expect(isDisenoOnForCaller(session, 5)).resolves.toBe(true);
    expect(session.rpc).toHaveBeenCalledWith('diseno_school_is_on', { p_school_id: 5 });
  });

  it.each([
    ['false', { data: false }],
    ['a string', { data: 'true' }],
    ['null', { data: null }],
    ['an error', { data: true, error: { code: '42501' } }],
  ])('is false for %s', async (_label, answer) => {
    await expect(isDisenoOnForCaller(client(answer), 5)).resolves.toBe(false);
  });

  it('is false when the call throws', async () => {
    await expect(isDisenoOnForCaller(client(() => { throw new Error('network'); }), 5)).resolves.toBe(false);
  });

  it('asks nothing for a bad id', async () => {
    const session = client({ data: true });
    await expect(isDisenoOnForCaller(session, 0)).resolves.toBe(false);
    expect(session.rpc).not.toHaveBeenCalled();
  });
});

describe('isDisenoEnabled (the service client, diseno_switch_enabled)', () => {
  it('is true only for data === true', async () => {
    const service = client({ data: true });
    await expect(isDisenoEnabled(service, 9)).resolves.toBe(true);
    expect(service.rpc).toHaveBeenCalledWith('diseno_switch_enabled', { p_school_id: 9 });
  });

  it('is false on an error or a throw', async () => {
    await expect(isDisenoEnabled(client({ error: { code: 'PGRST202' } }), 9)).resolves.toBe(false);
    await expect(isDisenoEnabled(client(() => { throw new Error('down'); }), 9)).resolves.toBe(false);
    await expect(isDisenoEnabled(client({ data: 1 }), 9)).resolves.toBe(false);
  });
});

describe('fetchDisenoStatus (browser)', () => {
  afterEach(() => vi.unstubAllGlobals());

  const answer = (status: number, body: unknown) =>
    Promise.resolve({ status, ok: status >= 200 && status < 300, json: () => Promise.resolve(body) });

  it('makes one GET and is true only for 200 { on: true }', async () => {
    const fetchMock = vi.fn(() => answer(200, { on: true }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchDisenoStatus(12)).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${DISENO_STATUS_PATH}?school_id=12`);
    expect(init.method).toBe('GET');
  });

  it.each([
    ['404', 404, { error: 'No encontrado' }],
    ['200 with on false', 200, { on: false }],
    ['200 with another shape', 200, { on: 'true' }],
    ['500', 500, { on: true }],
  ])('is false for %s', async (_label, status, body) => {
    vi.stubGlobal('fetch', vi.fn(() => answer(status, body)));
    await expect(fetchDisenoStatus(12)).resolves.toBe(false);
  });

  it('never throws, toasts or logs on a network failure or a bad body', async () => {
    const log = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(fetchDisenoStatus(12)).resolves.toBe(false);
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ status: 200, json: () => Promise.reject(new SyntaxError('bad')) })));
    await expect(fetchDisenoStatus(12)).resolves.toBe(false);
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    log.mockRestore();
    warn.mockRestore();
  });

  it.each([
    ['404', 404, { error: 'No encontrado' }],
    ['500', 500, { on: true }],
    ['200 with on false', 200, { on: false }],
  ])('ends the body of a %s answer (real Response)', async (_label, status, body) => {
    const response = new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response)));
    await expect(fetchDisenoStatus(12)).resolves.toBe(false);
    expect(response.bodyUsed).toBe(true);
  });

  it('is false without throwing for a non-200 whose body is missing or refuses to cancel', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))));
    await expect(fetchDisenoStatus(12)).resolves.toBe(false);
    const refusing = new Response('{}', { status: 404 });
    if (refusing.body) vi.spyOn(refusing.body, 'cancel').mockRejectedValue(new TypeError('locked'));
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(refusing)));
    await expect(fetchDisenoStatus(12)).resolves.toBe(false);
  });

  it('asks nothing for a bad id', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchDisenoStatus(-1)).resolves.toBe(false);
    await expect(fetchDisenoStatus(1.5)).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
