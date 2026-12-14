/**
 * Diseño 2027, release 3: the browser's fetchers of the two boards and the combined informe
 * (`lib/diseno/tableros/client.ts`) with `fetch` faked: each address and query, each status, a network failure,
 * the protected rows kept without numbers, and the PDF link's address. Invented ids and names.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  colegioBoardApi,
  comunidadBoardApi,
  fetchColegioBoard,
  fetchComunidadBoard,
  fetchInformeColegio,
  fetchInformeComunidad,
  fetchInformeComunidades,
  informeColegioApi,
  informeComunidadApi,
  informeComunidadesApi,
  informePdfHref,
} from '../../../../lib/diseno/tableros/client';

const COMUNIDAD = '0c5a0000-0000-4000-8000-000000000001';
const DISENO = '0a5a0000-0000-4000-8000-000000000001';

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

const lastUrl = () => fetchMock.mock.calls[fetchMock.mock.calls.length - 1][0];
const lastInit = () => fetchMock.mock.calls[fetchMock.mock.calls.length - 1][1] as RequestInit;

describe('addresses', () => {
  it('builds each route address with its query, leaving out what is not named', () => {
    expect(comunidadBoardApi()).toBe('/api/diseno/comunidad');
    expect(comunidadBoardApi(2027)).toBe('/api/diseno/comunidad?year=2027');
    expect(colegioBoardApi(7)).toBe('/api/diseno/colegio?schoolId=7');
    expect(colegioBoardApi(7, 2027)).toBe('/api/diseno/colegio?schoolId=7&year=2027');
    expect(informeColegioApi(7, 2026)).toBe('/api/diseno/informe-combinado/colegio?schoolId=7&year=2026');
    expect(informeComunidadApi(7, COMUNIDAD, 2026)).toBe(
      `/api/diseno/informe-combinado/comunidad?schoolId=7&communityId=${COMUNIDAD}&year=2026`
    );
    expect(informeComunidadesApi(7)).toBe('/api/diseno/informe-combinado/comunidades?schoolId=7');
  });

  it('the PDF link: the school scope without a community, the community scope with one', () => {
    expect(informePdfHref({ schoolId: 7, communityId: null, year: 2026 })).toBe(
      '/api/diseno/informe-combinado/pdf?ambito=colegio&schoolId=7&year=2026'
    );
    expect(informePdfHref({ schoolId: 7, communityId: COMUNIDAD, year: 2026 })).toBe(
      `/api/diseno/informe-combinado/pdf?ambito=comunidad&schoolId=7&communityId=${COMUNIDAD}&year=2026`
    );
  });
});

describe('the boards', () => {
  it('GETs the community board once, same-origin, and keeps an answer of its form', async () => {
    const body = { year: 2027, comunidades: [{ community_id: COMUNIDAD, cursos: [] }] };
    next = { status: 200, body };
    expect(await fetchComunidadBoard()).toEqual({ kind: 'ok', data: body });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(lastUrl()).toBe('/api/diseno/comunidad');
    expect(lastInit().method).toBe('GET');
    expect(lastInit().credentials).toBe('same-origin');
  });

  it('the school board: 200 of its form is ok; other forms are failed; 404 is not_found', async () => {
    const body = { school_id: 7, year: 2027, disenos: [{ diseno_id: DISENO, por_estado: { borrador: 2 } }] };
    next = { status: 200, body };
    expect(await fetchColegioBoard(7, 2027)).toEqual({ kind: 'ok', data: body });
    expect(lastUrl()).toBe('/api/diseno/colegio?schoolId=7&year=2027');
    next = { status: 200, body: { school_id: 7, year: 2027 } };
    expect(await fetchColegioBoard(7)).toEqual({ kind: 'failed' });
    next = { status: 404, body: { error: 'No encontrado' } };
    expect(await fetchColegioBoard(7)).toEqual({ kind: 'not_found' });
  });

  it('a 400 is refused with the route sentence; a 500 is failed with it; a throw is failed', async () => {
    next = { status: 400, body: { error: 'Ese año no es válido.' } };
    expect(await fetchComunidadBoard(12)).toEqual({ kind: 'refused', status: 400, message: 'Ese año no es válido.' });
    next = { status: 500, body: { error: 'No se pudo cargar el diseño de tu comunidad. Inténtalo de nuevo.' } };
    expect(await fetchComunidadBoard()).toEqual({
      kind: 'failed',
      message: 'No se pudo cargar el diseño de tu comunidad. Inténtalo de nuevo.',
    });
    next = 'throw';
    expect(await fetchComunidadBoard()).toEqual({ kind: 'failed' });
  });
});

describe('the combined informe', () => {
  const ROWS = [
    { area: 'evaluacion', proceso_name: 'Evaluación formativa', practica_name: 'Rúbricas', practica_key: 'k1', protected: false, por_nivel: [1, 3, 2, 0, 0] },
    { area: 'evaluacion', proceso_name: 'Evaluación auténtica', practica_name: 'Portafolio', practica_key: 'k2', protected: true },
    // Said open but with a count missing: kept as protected, with no number.
    { area: 'evaluacion', proceso_name: 'Evaluación auténtica', practica_name: 'Tareas', practica_key: 'k3', protected: false, por_nivel: [1, null, 2, 0, 0] },
    // Said protected but carrying numbers: the numbers never pass.
    { area: 'familias', proceso_name: 'Encuentros', practica_name: 'Encuentros', practica_key: 'k4', protected: true, por_nivel: [9, 9, 9, 9, 9] },
    { area: 'familias', practica_name: 'Sin clave' },
  ];

  it('GETs the school informe with the year named and keeps numbers only on plainly open rows', async () => {
    next = { status: 200, body: { school_id: 7, community_id: null, year: 2026, practicas: ROWS } };
    const result = await fetchInformeColegio(7, 2026);
    expect(lastUrl()).toBe('/api/diseno/informe-combinado/colegio?schoolId=7&year=2026');
    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    expect(result.data.practicas.map((p) => p.practica_key)).toEqual(['k1', 'k2', 'k3', 'k4']);
    expect(result.data.practicas[0]).toEqual({ ...ROWS[0], protected: false });
    for (const row of result.data.practicas.slice(1)) {
      expect(row.protected).toBe(true);
      expect('por_nivel' in row).toBe(false);
    }
  });

  it('GETs the community informe with school, community and year', async () => {
    next = { status: 200, body: { school_id: 7, community_id: COMUNIDAD, year: 2026, practicas: [] } };
    const result = await fetchInformeComunidad(7, COMUNIDAD, 2026);
    expect(lastUrl()).toBe(`/api/diseno/informe-combinado/comunidad?schoolId=7&communityId=${COMUNIDAD}&year=2026`);
    expect(result).toEqual({ kind: 'ok', data: { school_id: 7, community_id: COMUNIDAD, year: 2026, practicas: [] } });
    next = { status: 404, body: { error: 'No encontrado' } };
    expect(await fetchInformeComunidad(7, COMUNIDAD, 2026)).toEqual({ kind: 'not_found' });
    next = { status: 200, body: { school_id: 7, year: 2026 } };
    expect(await fetchInformeComunidad(7, COMUNIDAD, 2026)).toEqual({ kind: 'failed' });
  });

  it('GETs the community filter and keeps only rows with an id', async () => {
    next = {
      status: 200,
      body: { school_id: 7, comunidades: [{ community_id: COMUNIDAD, community_name: 'Comunidad 5° y 6° básico' }, { community_name: 'sin id' }] },
    };
    expect(await fetchInformeComunidades(7)).toEqual({
      kind: 'ok',
      data: { school_id: 7, comunidades: [{ community_id: COMUNIDAD, community_name: 'Comunidad 5° y 6° básico' }] },
    });
    expect(lastUrl()).toBe('/api/diseno/informe-combinado/comunidades?schoolId=7');
  });
});
