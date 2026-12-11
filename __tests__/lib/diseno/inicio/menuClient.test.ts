// @vitest-environment node
/**
 * Diseño 2027, release 3: the browser's reader of the menu's three entries, `fetchDisenoMenuEntries`, next to
 * release 2's `fetchDisenoMenu`, which must behave exactly as before. One quiet GET each; never throws, never logs.
 * Fakes only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DISENO_MENU_PATH, fetchDisenoMenu, fetchDisenoMenuEntries } from '../../../../lib/diseno/menuClient';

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
