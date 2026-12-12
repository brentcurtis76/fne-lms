// @vitest-environment node
/**
 * Diseño 2027, release 3: the browser's reader of the menu's three entries, `fetchDisenoMenuEntries`, next to
 * release 2's `fetchDisenoMenu`, which must behave exactly as before. One quiet GET each; never throws, never logs.
 * Also the signal «the menu may have changed», which the component's two request helpers give after a successful
 * write, and never after a GET or a write that did not succeed.
 * Fakes only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DISENO_MENU_PATH,
  fetchDisenoMenu,
  fetchDisenoMenuEntries,
  onDisenoMenuChanged,
  signalDisenoMenuChanged,
} from '../../../../lib/diseno/menuClient';
import { requestDiseno } from '../../../../lib/diseno/contrapartes/client';
import { fetchPromesaView, savePromesa } from '../../../../lib/diseno/promesas/formClient';

const fetchMock = vi.fn();
const NONE = { diseno: false, comunidad: false, colegio: false };
const answer = (status: number, body: unknown) => Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(body) });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('fetchDisenoMenuEntries', () => {
  it('makes one quiet GET to the menu route, the same request as fetchDisenoMenu', async () => {
    fetchMock.mockImplementation(() => answer(200, { show: true, comunidad: false, colegio: false }));
    await fetchDisenoMenuEntries();
    await fetchDisenoMenu();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]).toEqual([DISENO_MENU_PATH, { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } }]);
    expect(fetchMock.mock.calls[1]).toEqual(fetchMock.mock.calls[0]);
    expect(DISENO_MENU_PATH).toBe('/api/diseno/menu');
  });

  it.each([
    [{ show: true, comunidad: false, colegio: false }, { diseno: true, comunidad: false, colegio: false }],
    [{ show: false, comunidad: true, colegio: false }, { diseno: false, comunidad: true, colegio: false }],
    [{ show: false, comunidad: false, colegio: true }, { diseno: false, comunidad: false, colegio: true }],
    [{ show: true, comunidad: true, colegio: true }, { diseno: true, comunidad: true, colegio: true }],
    [{ show: true }, { diseno: true, comunidad: false, colegio: false }],
  ])('reads %j as %j', async (body, expected) => {
    fetchMock.mockImplementation(() => answer(200, body));
    await expect(fetchDisenoMenuEntries()).resolves.toEqual(expected);
  });

  it('a key that is truthy but not exactly true is false', async () => {
    fetchMock.mockImplementation(() => answer(200, { show: 'true', comunidad: 1, colegio: true, diseno: true }));
    await expect(fetchDisenoMenuEntries()).resolves.toEqual({ diseno: false, comunidad: false, colegio: true });
  });

  it.each([
    ['a 404', () => answer(404, { error: 'No encontrado' })],
    ['a 500 that says yes', () => answer(500, { show: true, comunidad: true, colegio: true })],
    ['a 200 with null', () => answer(200, null)],
    ['a 200 with a list', () => answer(200, [true, true, true])],
    ['a 200 with a plain true', () => answer(200, true)],
    ['a broken body', () => Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('bad json')) })],
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('%s gives every entry false, without throwing or logging', async (_label, reply) => {
    fetchMock.mockImplementation(reply);
    const log = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    const info = vi.spyOn(console, 'log');
    await expect(fetchDisenoMenuEntries()).resolves.toEqual(NONE);
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
    log.mockRestore();
    warn.mockRestore();
    info.mockRestore();
  });

  it('gives a fresh answer each time (no shared object to change)', async () => {
    fetchMock.mockImplementation(() => answer(404, { error: 'No encontrado' }));
    const first = await fetchDisenoMenuEntries();
    first.colegio = true;
    await expect(fetchDisenoMenuEntries()).resolves.toEqual(NONE);
  });
});

describe('fetchDisenoMenu (release 2) is unchanged', () => {
  it.each([
    ['200 { show: true }', () => answer(200, { show: true }), true],
    ['200 with the three keys and show true', () => answer(200, { show: true, comunidad: false, colegio: true }), true],
    ['200 with show false and another entry true', () => answer(200, { show: false, comunidad: true, colegio: true }), false],
    ['200 null', () => answer(200, null), false],
    ['200 show "true"', () => answer(200, { show: 'true' }), false],
    ['404', () => answer(404, { error: 'No encontrado' }), false],
    ['500 that says yes', () => answer(500, { show: true }), false],
    ['a broken body', () => Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('bad json')) }), false],
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch')), false],
  ])('%s', async (_label, reply, expected) => {
    fetchMock.mockImplementation(reply);
    await expect(fetchDisenoMenu()).resolves.toBe(expected);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('the signal «the menu may have changed»', () => {
  it('calls each listener once per signal, until it unsubscribes', () => {
    const one = vi.fn();
    const two = vi.fn();
    const offOne = onDisenoMenuChanged(one);
    const offTwo = onDisenoMenuChanged(two);
    signalDisenoMenuChanged();
    expect([one.mock.calls.length, two.mock.calls.length]).toEqual([1, 1]);
    offOne();
    signalDisenoMenuChanged();
    expect([one.mock.calls.length, two.mock.calls.length]).toEqual([1, 2]);
    offTwo();
    signalDisenoMenuChanged();
    expect([one.mock.calls.length, two.mock.calls.length]).toEqual([1, 2]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a listener that throws does not stop the others, and the signal does not throw', async () => {
    // The platform reports a listener's error as uncaught on a later tick (Node: on the process; a browser: on the
    // window), never to the caller. The test keeps that report to itself and checks it is the listener's own error.
    const kept = process.listeners('uncaughtException');
    const reported: unknown[] = [];
    const keep = (error: unknown) => {
      reported.push(error);
    };
    process.removeAllListeners('uncaughtException');
    process.on('uncaughtException', keep);
    try {
      const before = vi.fn();
      const after = vi.fn();
      const offBefore = onDisenoMenuChanged(before);
      const offBad = onDisenoMenuChanged(() => {
        throw new Error('inventado');
      });
      const offAfter = onDisenoMenuChanged(after);
      expect(() => signalDisenoMenuChanged()).not.toThrow();
      expect([before.mock.calls.length, after.mock.calls.length]).toEqual([1, 1]);
      offBefore();
      offBad();
      offAfter();
      await new Promise((resolve) => setTimeout(resolve, 0));
    } finally {
      process.off('uncaughtException', keep);
      for (const listener of kept) process.on('uncaughtException', listener);
    }
    expect(reported).toHaveLength(1);
    expect((reported[0] as Error).message).toBe('inventado');
  });

  it('the same listener subscribed twice runs once per signal, and one unsubscribe removes it', () => {
    const one = vi.fn();
    const offFirst = onDisenoMenuChanged(one);
    const offSecond = onDisenoMenuChanged(one);
    signalDisenoMenuChanged();
    expect(one).toHaveBeenCalledTimes(1);
    offFirst();
    signalDisenoMenuChanged();
    expect(one).toHaveBeenCalledTimes(1);
    offSecond();
    signalDisenoMenuChanged();
    expect(one).toHaveBeenCalledTimes(1);
  });

  it('runs the listeners in the order they subscribed', () => {
    const order: string[] = [];
    const offA = onDisenoMenuChanged(() => order.push('a'));
    const offB = onDisenoMenuChanged(() => order.push('b'));
    signalDisenoMenuChanged();
    expect(order).toEqual(['a', 'b']);
    offA();
    offB();
  });

  it('with no listener it does nothing', () => {
    expect(() => signalDisenoMenuChanged()).not.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('the component\'s request helpers give the signal only after a successful write', () => {
  let heard: ReturnType<typeof vi.fn>;
  let off: () => void;
  beforeEach(() => {
    heard = vi.fn();
    off = onDisenoMenuChanged(heard);
  });
  afterEach(() => off());

  const URL = '/api/diseno/cursos/inventado/contraparte';
  const same = (body: unknown) => body;

  it.each(['POST', 'PATCH', 'DELETE'] as const)('requestDiseno: a %s answered 200 signals once', async (method) => {
    fetchMock.mockImplementation(() => answer(200, { ok: true }));
    await expect(requestDiseno(URL, { method, body: { personId: 'x' } }, same)).resolves.toEqual({ kind: 'ok', data: { ok: true } });
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('requestDiseno: a 200 write whose body is not of the route\'s form still signals (the write was made)', async () => {
    fetchMock.mockImplementation(() => answer(200, { ok: true }));
    await expect(requestDiseno(URL, { method: 'POST' }, () => null)).resolves.toEqual({ kind: 'failed' });
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a GET answered 200', 'GET', () => answer(200, { ok: true })],
    ['a POST answered 409', 'POST', () => answer(409, { error: 'Ya cambió' })],
    ['a POST answered 400', 'POST', () => answer(400, { error: 'No válido' })],
    ['a POST answered 404', 'POST', () => answer(404, { error: 'No encontrado' })],
    ['a POST answered 500', 'POST', () => answer(500, { ok: true })],
    ['a POST that fails on the network', 'POST', () => Promise.reject(new TypeError('Failed to fetch'))],
  ] as const)('requestDiseno: %s does not signal', async (_label, method, reply) => {
    fetchMock.mockImplementation(reply);
    await requestDiseno(URL, { method }, same);
    expect(heard).not.toHaveBeenCalled();
  });

  it('the promesa form: a PUT answered 200 signals once', async () => {
    fetchMock.mockImplementation(() => answer(200, { promesa_id: '1b2c3d4e-0000-4000-8000-00000000000b', revision: 2 }));
    const result = await savePromesa('1b2c3d4e-0000-4000-8000-00000000000b', {} as Parameters<typeof savePromesa>[1]);
    expect(result.kind).toBe('ok');
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a GET answered 200', () => fetchPromesaView('1b2c3d4e-0000-4000-8000-00000000000b'), () => answer(200, {})],
    ['a PUT answered 409', () => savePromesa('1b2c3d4e-0000-4000-8000-00000000000b', {} as Parameters<typeof savePromesa>[1]), () => answer(409, { error: 'Ya cambió' })],
    ['a PUT that fails on the network', () => savePromesa('1b2c3d4e-0000-4000-8000-00000000000b', {} as Parameters<typeof savePromesa>[1]), () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('the promesa form: %s does not signal', async (_label, call, reply) => {
    fetchMock.mockImplementation(reply);
    await call();
    expect(heard).not.toHaveBeenCalled();
  });
});
