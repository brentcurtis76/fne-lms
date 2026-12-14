/**
 * Diseño 2027, release 3: the browser's fetchers of the contraparte route (`lib/diseno/contrapartes/client.ts`) with
 * `fetch` faked: each route, each status, a network failure. Invented ids and names.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseContraparte, contraparteApi, fetchContraparte, requestDiseno } from '../../../../lib/diseno/contrapartes/client';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const LUCIA = '0b5a0000-0000-4000-8000-000000000002';

const VIEW = {
  diseno_id: DISENO,
  subject_kind: 'course',
  subject_label: '5 BASICO A',
  contraparte_name: null,
  caller_is_contraparte: false,
  caller_is_a_cargo: true,
  must_choose: true,
  candidates: [{ person_id: LUCIA, name: 'Lucía Mena' }, { name: 'sin id' }],
};

let next: { status: number; body?: unknown } | 'throw';
const fetchMock = vi.fn(async (..._args: unknown[]) => {
  void _args;
  if (next === 'throw') throw new Error('network');
  const answer = next;
  return {
    status: answer.status,
    json: async () => {
      if (answer.body === undefined) throw new Error('no json');
      return answer.body;
    },
  } as Response;
});

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('fetchContraparte', () => {
  it('GETs the route once and keeps the answer of its form', async () => {
    next = { status: 200, body: VIEW };
    const result = await fetchContraparte(DISENO);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/diseno/cursos/${DISENO}/contraparte`);
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe('GET');
    expect((fetchMock.mock.calls[0][1] as RequestInit).credentials).toBe('same-origin');
    expect(result).toEqual({
      kind: 'ok',
      data: { ...VIEW, candidates: [{ person_id: LUCIA, name: 'Lucía Mena' }] },
    });
  });

  it('404 is not_found; 500 is failed with the route sentence; a body not of its form is failed; a throw is failed', async () => {
    next = { status: 404, body: { error: 'No encontrado' } };
    expect(await fetchContraparte(DISENO)).toEqual({ kind: 'not_found' });
    next = { status: 500, body: { error: 'No se pudo cargar la contraparte. Inténtalo de nuevo.' } };
    expect(await fetchContraparte(DISENO)).toEqual({ kind: 'failed', message: 'No se pudo cargar la contraparte. Inténtalo de nuevo.' });
    next = { status: 200, body: { diseno_id: DISENO } };
    expect(await fetchContraparte(DISENO)).toEqual({ kind: 'failed' });
    next = { status: 200 };
    expect(await fetchContraparte(DISENO)).toEqual({ kind: 'failed' });
    next = 'throw';
    expect(await fetchContraparte(DISENO)).toEqual({ kind: 'failed' });
  });
});

describe('chooseContraparte', () => {
  it('POSTs { personId } as JSON', async () => {
    next = { status: 200, body: { diseno_id: DISENO, contraparte_id: LUCIA, contraparte_name: 'Lucía Mena' } };
    const result = await chooseContraparte(DISENO, LUCIA);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(fetchMock.mock.calls[0][0]).toBe(contraparteApi(DISENO));
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ personId: LUCIA });
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(result).toEqual({ kind: 'ok', data: { diseno_id: DISENO, contraparte_id: LUCIA, contraparte_name: 'Lucía Mena' } });
  });

  it('a 400 and a 409 are refusals with the route sentence and code', async () => {
    next = { status: 400, body: { error: 'Esa persona no está entre quienes puedes elegir. Elige a alguien de la lista.', code: 'not_a_candidate' } };
    expect(await chooseContraparte(DISENO, LUCIA)).toEqual({
      kind: 'refused',
      status: 400,
      message: 'Esa persona no está entre quienes puedes elegir. Elige a alguien de la lista.',
      code: 'not_a_candidate',
    });
    next = { status: 409, body: { error: 'Ya elegiste tu contraparte. Esa elección vale para todas las promesas de este diseño.', code: 'already_chosen' } };
    const refused = await chooseContraparte(DISENO, LUCIA);
    expect(refused.kind).toBe('refused');
    next = { status: 400, body: { error: 'Elige a una persona de la lista.' } };
    expect(await chooseContraparte(DISENO, LUCIA)).toEqual({ kind: 'refused', status: 400, message: 'Elige a una persona de la lista.' });
    next = { status: 404, body: { error: 'No encontrado' } };
    expect(await chooseContraparte(DISENO, LUCIA)).toEqual({ kind: 'not_found' });
    next = { status: 500, body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' } };
    expect(await chooseContraparte(DISENO, LUCIA)).toEqual({ kind: 'failed', message: 'No se pudo completar la acción. Inténtalo de nuevo.' });
    next = 'throw';
    expect(await chooseContraparte(DISENO, LUCIA)).toEqual({ kind: 'failed' });
  });
});

describe('requestDiseno', () => {
  it('a 400 without a sentence is failed, not a refusal; another status is failed', async () => {
    next = { status: 400, body: {} };
    expect(await requestDiseno('/x', { method: 'GET' }, () => 1)).toEqual({ kind: 'failed' });
    next = { status: 405, body: { error: 'Método no permitido.' } };
    expect(await requestDiseno('/x', { method: 'GET' }, () => 1)).toEqual({ kind: 'failed', message: 'Método no permitido.' });
  });

  it('cancels the body of a 404 (real Response) and still gives not_found', async () => {
    const response = new Response(JSON.stringify({ error: 'No encontrado' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    const cancel = response.body ? vi.spyOn(response.body, 'cancel') : null;
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response)));
    expect(await requestDiseno('/x', { method: 'GET' }, () => 1)).toEqual({ kind: 'not_found' });
    expect(cancel).not.toBeNull();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('a 404 whose body is missing or refuses to cancel is still not_found, without throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))));
    expect(await requestDiseno('/x', { method: 'GET' }, () => 1)).toEqual({ kind: 'not_found' });
    const refusing = new Response('{}', { status: 404 });
    if (refusing.body) vi.spyOn(refusing.body, 'cancel').mockRejectedValue(new TypeError('locked'));
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(refusing)));
    expect(await requestDiseno('/x', { method: 'GET' }, () => 1)).toEqual({ kind: 'not_found' });
  });

  it('ends the body of every other answer (real Response), also one that is not JSON', async () => {
    const cases: Array<[string, number, unknown]> = [
      ['{"error":"Algo falló."}', 500, { kind: 'failed', message: 'Algo falló.' }],
      ['no es json', 500, { kind: 'failed' }],
      ['{"ok":true}', 200, { kind: 'ok', data: 1 }],
    ];
    for (const [text, status, expected] of cases) {
      const response = new Response(text, { status });
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response)));
      expect(await requestDiseno('/x', { method: 'GET' }, () => 1)).toEqual(expected);
      expect(response.bodyUsed).toBe(true);
    }
  });
});

describe('requestDiseno with a deadline (release 4, R4-U6)', () => {
  afterEach(() => vi.useRealTimers());

  /** A fetch that never answers until its signal aborts (then it rejects, as a browser does). */
  const hangingFetch = vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })
  );

  it('a fetch that never answers ends as failed with timedOut when the deadline passes', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', hangingFetch);
    const pending = requestDiseno('/x', { method: 'POST', body: { a: 1 }, deadlineMs: 5000 }, () => 1);
    let settled = false;
    void pending.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(4999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ kind: 'failed', timedOut: true });
    expect((hangingFetch.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a body that never ends (its reader ignores the signal) also ends as failed with timedOut', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ status: 200, json: () => new Promise(() => undefined), body: null } as unknown as Response))
    );
    const pending = requestDiseno('/x', { method: 'GET', deadlineMs: 5000 }, () => 1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await pending).toEqual({ kind: 'failed', timedOut: true });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('an answer in time is exactly as without a deadline (200, 409, 404, 500), and the timer is cleared', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', fetchMock);
    next = { status: 200, body: { ok: true } };
    expect(await requestDiseno('/x', { method: 'GET', deadlineMs: 5000 }, () => 1)).toEqual({ kind: 'ok', data: 1 });
    expect(vi.getTimerCount()).toBe(0);
    next = { status: 409, body: { error: 'La promesa cambió.', code: 'stale' } };
    expect(await requestDiseno('/x', { method: 'POST', body: {}, deadlineMs: 5000 }, () => 1)).toEqual({
      kind: 'refused',
      status: 409,
      message: 'La promesa cambió.',
      code: 'stale',
    });
    next = { status: 404, body: { error: 'No encontrado' } };
    expect(await requestDiseno('/x', { method: 'GET', deadlineMs: 5000 }, () => 1)).toEqual({ kind: 'not_found' });
    next = { status: 500, body: { error: 'Algo falló.' } };
    expect(await requestDiseno('/x', { method: 'GET', deadlineMs: 5000 }, () => 1)).toEqual({ kind: 'failed', message: 'Algo falló.' });
    next = 'throw';
    expect(await requestDiseno('/x', { method: 'GET', deadlineMs: 5000 }, () => 1)).toEqual({ kind: 'failed' });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('without a deadline no signal is passed and nothing is timed (releases 1 to 3)', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', fetchMock);
    next = { status: 200, body: { ok: true } };
    fetchMock.mockClear();
    expect(await requestDiseno('/x', { method: 'GET' }, () => 1)).toEqual({ kind: 'ok', data: 1 });
    expect(fetchMock.mock.calls[0][1] as RequestInit).not.toHaveProperty('signal');
    expect(vi.getTimerCount()).toBe(0);
  });
});
