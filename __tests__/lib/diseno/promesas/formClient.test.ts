/**
 * Diseño 2027, release 3: the browser's fetchers of the page that writes a promesa
 * (`lib/diseno/promesas/formClient.ts`) with `fetch` faked: each route, each status, a network failure, and the
 * shapers that copy only the keys the form reads. Invented ids and names.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createPromesa,
  devolucionOf,
  fetchFormData,
  fetchPromesaView,
  fetchRuta,
  proponerPromesa,
  readFormData,
  readFormView,
  savePromesa,
  searchPeople,
} from '../../../../lib/diseno/promesas/formClient';
import { DISENO, FORM, PROMESA, RAUL, RUTA, TERMS, viewAnswer } from '../../../components/gestor-nuevo/diseno/formulario/fixtures';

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

const call = (i = 0) => ({ url: fetchMock.mock.calls[i][0] as string, init: fetchMock.mock.calls[i][1] as RequestInit });

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('fetchFormData', () => {
  it('GETs ?formulario=1 with the same-origin session and keeps only the known keys', async () => {
    next = { status: 200, body: { ...FORM, extra: 'nunca' } };
    const result = await fetchFormData(DISENO);
    expect(call().url).toBe(`/api/diseno/cursos/${DISENO}/promesas?formulario=1`);
    expect(call().init.method).toBe('GET');
    expect(call().init.credentials).toBe('same-origin');
    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    expect(result.data).toEqual(FORM);
    expect(result.data).not.toHaveProperty('extra');
  });

  it('404 is not_found; 500 with a sentence is failed with it; a body not of the form is failed', async () => {
    next = { status: 404, body: { error: 'No encontrado' } };
    expect(await fetchFormData(DISENO)).toEqual({ kind: 'not_found' });
    next = { status: 500, body: { error: 'No se pudo cargar lo que necesita el formulario. Inténtalo de nuevo.' } };
    expect(await fetchFormData(DISENO)).toEqual({
      kind: 'failed',
      message: 'No se pudo cargar lo que necesita el formulario. Inténtalo de nuevo.',
    });
    next = { status: 200, body: { diseno_id: 'no' } };
    expect(await fetchFormData(DISENO)).toEqual({ kind: 'failed' });
  });

  it('a network failure is failed', async () => {
    next = 'throw';
    expect(await fetchFormData(DISENO)).toEqual({ kind: 'failed' });
  });
});

describe('fetchRuta', () => {
  it('GETs the ruta and copies it key by key', async () => {
    next = { status: 200, body: RUTA };
    const result = await fetchRuta(DISENO);
    expect(call().url).toBe(`/api/diseno/cursos/${DISENO}/ruta`);
    expect(result).toEqual({ kind: 'ok', data: RUTA });
  });

  it('404 and a body without vías', async () => {
    next = { status: 404 };
    expect(await fetchRuta(DISENO)).toEqual({ kind: 'not_found' });
    next = { status: 200, body: { disenoId: DISENO } };
    expect(await fetchRuta(DISENO)).toEqual({ kind: 'failed' });
  });
});

describe('searchPeople', () => {
  it('asks nothing under two letters', async () => {
    expect(await searchPeople(DISENO, ' r ')).toEqual({ kind: 'ok', data: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('GETs ?buscar= with the text encoded and keeps person_id, name and role only', async () => {
    next = { status: 200, body: { people: [{ person_id: RAUL, name: 'Raúl Pinto', role: 'docente', email: 'nunca@x' }, { name: 'sin id' }] } };
    const result = await searchPeople(DISENO, 'Raúl P');
    expect(call().url).toBe(`/api/diseno/cursos/${DISENO}/promesas?buscar=${encodeURIComponent('Raúl P')}`);
    expect(result).toEqual({ kind: 'ok', data: [{ person_id: RAUL, name: 'Raúl Pinto', role: 'docente' }] });
  });

  it('404, 500 and a network failure', async () => {
    next = { status: 404 };
    expect((await searchPeople(DISENO, 'Raúl')).kind).toBe('not_found');
    next = { status: 500, body: { error: 'No se pudo cargar la lista de personas. Inténtalo de nuevo.' } };
    expect((await searchPeople(DISENO, 'Raúl')).kind).toBe('failed');
    next = 'throw';
    expect((await searchPeople(DISENO, 'Raúl')).kind).toBe('failed');
  });
});

describe('createPromesa', () => {
  it('POSTs { fields } and reads the 201 answer', async () => {
    next = { status: 201, body: { promesa_id: PROMESA, revision: 1 } };
    const result = await createPromesa(DISENO, { practica_key: 'k-rubricas', nivel_partida: 1 });
    expect(call().url).toBe(`/api/diseno/cursos/${DISENO}/promesas`);
    expect(call().init.method).toBe('POST');
    expect(JSON.parse(call().init.body as string)).toEqual({ fields: { practica_key: 'k-rubricas', nivel_partida: 1 } });
    expect(call().init).not.toHaveProperty('keepalive');
    expect(result).toEqual({ kind: 'ok', data: { promesa_id: PROMESA, revision: 1 } });
  });

  it('keepalive when leaving the page', async () => {
    next = { status: 201, body: { promesa_id: PROMESA, revision: 1 } };
    await createPromesa(DISENO, { practica_key: 'k' }, { keepalive: true });
    expect(call().init.keepalive).toBe(true);
  });

  it('a 200 is not the creation answer; 409 practica_taken is refused with its code; 400 without a sentence is failed', async () => {
    next = { status: 200, body: { promesa_id: PROMESA, revision: 1 } };
    expect((await createPromesa(DISENO, {})).kind).toBe('failed');
    next = { status: 409, body: { error: 'Esta práctica ya tiene una promesa abierta en este diseño.', code: 'practica_taken' } };
    expect(await createPromesa(DISENO, { practica_key: 'k' })).toEqual({
      kind: 'refused',
      status: 409,
      message: 'Esta práctica ya tiene una promesa abierta en este diseño.',
      code: 'practica_taken',
    });
    next = { status: 400, body: {} };
    expect(await createPromesa(DISENO, {})).toEqual({ kind: 'failed' });
    next = 'throw';
    expect(await createPromesa(DISENO, {})).toEqual({ kind: 'failed' });
  });
});

describe('savePromesa', () => {
  it('PUTs expectedState, expectedRevision and fields', async () => {
    next = { status: 200, body: { promesa_id: PROMESA, revision: 5 } };
    const result = await savePromesa(PROMESA, { expectedState: 'borrador', expectedRevision: 4, fields: { evidencia: 'Lo mostrarán' } });
    expect(call().url).toBe(`/api/diseno/promesas/${PROMESA}`);
    expect(call().init.method).toBe('PUT');
    expect(JSON.parse(call().init.body as string)).toEqual({
      expectedState: 'borrador',
      expectedRevision: 4,
      fields: { evidencia: 'Lo mostrarán' },
    });
    expect(result).toEqual({ kind: 'ok', data: { promesa_id: PROMESA, revision: 5 } });
  });

  it('409 stale, 400 with a code, 404, 500 and a network failure', async () => {
    next = { status: 409, body: { error: 'Alguien cambió esta promesa…', code: 'stale' } };
    expect(await savePromesa(PROMESA, { expectedState: 'borrador', expectedRevision: 4, fields: {} })).toEqual({
      kind: 'refused',
      status: 409,
      message: 'Alguien cambió esta promesa…',
      code: 'stale',
    });
    next = { status: 400, body: { error: 'Indica una fecha dentro del año de este diseño.', code: 'invalid_fecha' } };
    expect((await savePromesa(PROMESA, { expectedState: 'borrador', expectedRevision: 4, fields: {} })).kind).toBe('refused');
    next = { status: 404, body: { error: 'No encontrado' } };
    expect((await savePromesa(PROMESA, { expectedState: 'borrador', expectedRevision: 4, fields: {} })).kind).toBe('not_found');
    next = { status: 500, body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' } };
    expect(await savePromesa(PROMESA, { expectedState: 'borrador', expectedRevision: 4, fields: {} })).toEqual({
      kind: 'failed',
      message: 'No se pudo completar la acción. Inténtalo de nuevo.',
    });
    next = 'throw';
    expect((await savePromesa(PROMESA, { expectedState: 'borrador', expectedRevision: 4, fields: {} })).kind).toBe('failed');
  });
});

describe('fetchPromesaView', () => {
  it('GETs the view and keeps what the form reads', async () => {
    next = { status: 200, body: viewAnswer() };
    const result = await fetchPromesaView(PROMESA);
    expect(call().url).toBe(`/api/diseno/promesas/${PROMESA}`);
    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    expect(result.data.revision).toBe(4);
    expect(result.data.terms_id).toBe(TERMS);
    expect(result.data.puede_editar).toBe(true);
    expect(result.data.is_realizador).toBe(true);
    expect(result.data.condiciones[0]).toEqual({
      condicion_key: expect.any(String),
      texto: 'Una hora semanal protegida',
      provider_id: RAUL,
      provider_name: 'Raúl Pinto',
      answer: 'pending',
    });
    expect(result.data).not.toHaveProperty('historia');
    expect(result.data.devolucion).toBeNull();
  });

  it('404 and a network failure', async () => {
    next = { status: 404 };
    expect((await fetchPromesaView(PROMESA)).kind).toBe('not_found');
    next = 'throw';
    expect((await fetchPromesaView(PROMESA)).kind).toBe('failed');
  });
});

describe('proponerPromesa', () => {
  it('POSTs proponer with the state, round, terms and revision', async () => {
    next = { status: 200, body: { promesa_id: PROMESA, state: 'propuesta', proposal_round: 1, terms_id: TERMS, revision: 6, deleted: false } };
    const result = await proponerPromesa(PROMESA, { expectedState: 'borrador', expectedRound: 0, expectedTermsId: TERMS, expectedRevision: 5 });
    expect(call().url).toBe(`/api/diseno/promesas/${PROMESA}/acto`);
    expect(call().init.method).toBe('POST');
    expect(JSON.parse(call().init.body as string)).toEqual({
      act: 'proponer',
      expectedState: 'borrador',
      expectedRound: 0,
      expectedTermsId: TERMS,
      expectedRevision: 5,
    });
    expect(result).toEqual({ kind: 'ok', data: { promesa_id: PROMESA, state: 'propuesta', proposal_round: 1, terms_id: TERMS, revision: 6 } });
  });

  it('keeps expectedTermsId present when it is null', async () => {
    next = { status: 200, body: { promesa_id: PROMESA, state: 'propuesta', proposal_round: 1, terms_id: null, revision: 2 } };
    await proponerPromesa(PROMESA, { expectedState: 'borrador', expectedRound: 0, expectedTermsId: null, expectedRevision: 1 });
    expect(JSON.parse(call().init.body as string)).toHaveProperty('expectedTermsId', null);
  });

  it('a refusal with its code, 404, 500, network', async () => {
    next = { status: 400, body: { error: 'Para proponer, agrega al menos un hito.', code: 'hito_required' } };
    expect(await proponerPromesa(PROMESA, { expectedState: 'borrador', expectedRound: 0, expectedTermsId: TERMS, expectedRevision: 5 })).toEqual({
      kind: 'refused',
      status: 400,
      message: 'Para proponer, agrega al menos un hito.',
      code: 'hito_required',
    });
    next = { status: 404 };
    expect((await proponerPromesa(PROMESA, { expectedState: 'borrador', expectedRound: 0, expectedTermsId: TERMS, expectedRevision: 5 })).kind).toBe('not_found');
    next = { status: 500, body: {} };
    expect((await proponerPromesa(PROMESA, { expectedState: 'borrador', expectedRound: 0, expectedTermsId: TERMS, expectedRevision: 5 })).kind).toBe('failed');
    next = 'throw';
    expect((await proponerPromesa(PROMESA, { expectedState: 'borrador', expectedRound: 0, expectedTermsId: TERMS, expectedRevision: 5 })).kind).toBe('failed');
  });
});

describe('the shapers', () => {
  it('readFormData refuses an answer without contraparte or with an unknown status', () => {
    expect(readFormData({ ...FORM, contraparte: { status: 'otro' } })).toBeNull();
    expect(readFormData({ ...FORM, contraparte: undefined })).toBeNull();
  });

  it('readFormView: «Devuelta» carries the last return of the history; another state none', () => {
    const historia = [
      { acted_at: '2027-04-01T10:00:00Z', act: 'proponer', actor_name: 'Marta Ríos', to_state: 'propuesta', comment: null },
      { acted_at: '2027-04-02T10:00:00Z', act: 'devolver', actor_name: 'Lucía Mena', to_state: 'devuelta', comment: 'Ajusta la fecha.' },
    ];
    expect(readFormView(viewAnswer({ state: 'devuelta', historia }))?.devolucion).toEqual({
      act: 'devolver',
      actor_name: 'Lucía Mena',
      comment: 'Ajusta la fecha.',
    });
    expect(readFormView(viewAnswer({ historia }))?.devolucion).toBeNull();
    expect(devolucionOf('no')).toBeNull();
  });

  it('readFormView: no editar in puede means not editable; a view without caller is refused', () => {
    expect(readFormView(viewAnswer({ puede: [{ act: 'retirar' }] }))?.puede_editar).toBe(false);
    expect(readFormView(viewAnswer({ caller: undefined }))).toBeNull();
  });
});

describe('every answer is ended', () => {
  it('cancels the body of a 404 (real Response) and still gives not_found', async () => {
    const response = new Response(JSON.stringify({ error: 'No encontrado' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    const cancel = response.body ? vi.spyOn(response.body, 'cancel') : null;
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response)));
    expect(await fetchFormData(DISENO)).toEqual({ kind: 'not_found' });
    expect(cancel).not.toBeNull();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('a 404 whose body is missing or refuses to cancel is still not_found, without throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))));
    expect(await fetchFormData(DISENO)).toEqual({ kind: 'not_found' });
    const refusing = new Response('{}', { status: 404 });
    if (refusing.body) vi.spyOn(refusing.body, 'cancel').mockRejectedValue(new TypeError('locked'));
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(refusing)));
    expect(await fetchFormData(DISENO)).toEqual({ kind: 'not_found' });
  });

  it('uses the body of a 500 that is not JSON (real Response) and gives failed', async () => {
    const response = new Response('no es json', { status: 500 });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response)));
    expect(await fetchFormData(DISENO)).toEqual({ kind: 'failed' });
    expect(response.bodyUsed).toBe(true);
  });
});
