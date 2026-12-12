// @vitest-environment node
/**
 * Diseño 2027, release 2: the browser's reader of the menu entry (lib/diseno/menuClient.ts).
 * Every answer's body is ended (read or cancelled) before the reader returns. Real `Response` objects; no network.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DISENO_MENU_PATH, fetchDisenoMenu, fetchDisenoMenuEntries } from '../../../lib/diseno/menuClient';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('fetchDisenoMenu (browser)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('makes one GET and is true for 200 { show: true }, with the body read', async () => {
    const response = json(200, { show: true });
    const fetchMock = vi.fn(() => Promise.resolve(response));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchDisenoMenu()).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(DISENO_MENU_PATH);
    expect(init.method).toBe('GET');
    expect(response.bodyUsed).toBe(true);
  });

  it.each([
    ['404', 404, { error: 'No encontrado' }],
    ['500', 500, { show: true }],
    ['200 with show false', 200, { show: false }],
    ['200 with another shape', 200, { show: 'true' }],
    ['200 with null', 200, null],
  ])('is false for %s and ends the body', async (_label, status, body) => {
    const response = json(status, body);
    const cancel = response.body ? vi.spyOn(response.body, 'cancel') : null;
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response)));
    await expect(fetchDisenoMenu()).resolves.toBe(false);
    expect(response.bodyUsed).toBe(true);
    if (status !== 200) expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('is false for a 200 whose body is not JSON, with the body read', async () => {
    const response = new Response('not json', { status: 200 });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response)));
    await expect(fetchDisenoMenu()).resolves.toBe(false);
    expect(response.bodyUsed).toBe(true);
  });

  it('is false for a non-200 whose body is missing or already used, without throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))));
    await expect(fetchDisenoMenu()).resolves.toBe(false);

    const used = json(404, { error: 'No encontrado' });
    await used.text();
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(used)));
    await expect(fetchDisenoMenu()).resolves.toBe(false);

    const refusing = json(404, { error: 'No encontrado' });
    if (refusing.body) vi.spyOn(refusing.body, 'cancel').mockRejectedValue(new TypeError('locked'));
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(refusing)));
    await expect(fetchDisenoMenu()).resolves.toBe(false);
  });

  it('never throws, toasts or logs when fetch rejects', async () => {
    const log = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(fetchDisenoMenu()).resolves.toBe(false);
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('fetchDisenoMenuEntries (browser)', () => {
  const none = { diseno: false, comunidad: false, colegio: false };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['404', 404, { error: 'No encontrado' }],
    ['500', 500, { show: true, comunidad: true, colegio: true }],
  ])('is all false for %s and cancels the body, awaiting the cancel', async (_label, status, body) => {
    const response = json(status, body);
    const stream = response.body as ReadableStream<Uint8Array>;
    const original = stream.cancel.bind(stream);
    let cancelSettled = false;
    const cancel = vi.spyOn(stream, 'cancel').mockImplementation(async (reason?: unknown) => {
      await original(reason);
      await new Promise((resolve) => setTimeout(resolve, 0));
      cancelSettled = true;
    });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response)));
    await expect(fetchDisenoMenuEntries()).resolves.toEqual(none);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancelSettled).toBe(true);
    expect(response.bodyUsed).toBe(true);
  });

  it('makes one GET and returns the three keys of a 200, with the body read', async () => {
    const response = json(200, { show: true, comunidad: false, colegio: true });
    const fetchMock = vi.fn(() => Promise.resolve(response));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchDisenoMenuEntries()).resolves.toEqual({ diseno: true, comunidad: false, colegio: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(DISENO_MENU_PATH);
    expect(init.method).toBe('GET');
    expect(response.bodyUsed).toBe(true);
  });

  it('is all false, without throwing or logging, when fetch rejects', async () => {
    const log = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(fetchDisenoMenuEntries()).resolves.toEqual(none);
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
