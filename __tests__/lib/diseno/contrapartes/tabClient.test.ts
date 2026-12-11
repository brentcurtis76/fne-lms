/**
 * Diseño 2027, release 3: the browser's fetchers of the school board's tab «Contrapartes»
 * (`lib/diseno/contrapartes/tabClient.ts`) with `fetch` faked: the list, the candidates, the assign act (assign,
 * end with null), each status and the route's refusal sentences. Invented ids and names.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  asignarContraparte,
  candidatosApi,
  contrapartesSchoolApi,
  fetchCandidatos,
  fetchContrapartesColegio,
} from '../../../../lib/diseno/contrapartes/tabClient';

const MARTA = '0b5a0000-0000-4000-8000-000000000001';
const LUCIA = '0b5a0000-0000-4000-8000-000000000002';
const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const ASSIGNMENT = '0e5a0000-0000-4000-8000-000000000001';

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

const call = (i = 0) => fetchMock.mock.calls[i] as [string, RequestInit];

describe('addresses', () => {
  it('the list and the candidates, with and without a year', () => {
    expect(contrapartesSchoolApi(7)).toBe('/api/diseno/contrapartes/7');
    expect(contrapartesSchoolApi(7, 2027)).toBe('/api/diseno/contrapartes/7?year=2027');
    expect(candidatosApi(7, MARTA)).toBe(`/api/diseno/contrapartes/7/candidatos?realizador=${MARTA}`);
    expect(candidatosApi(7, MARTA, 2027)).toBe(`/api/diseno/contrapartes/7/candidatos?realizador=${MARTA}&year=2027`);
  });
});

describe('fetchContrapartesColegio', () => {
  it('GETs the list once and keeps the people with an id', async () => {
    const person = {
      person_id: MARTA,
      person_name: 'Marta Ríos',
      waits: true,
      assignment: null,
      subjects: [{ diseno_id: DISENO, subject_kind: 'course', subject_label: '5 BASICO A', contraparte_id: null, contraparte_name: null, how: 'none' }],
    };
    next = { status: 200, body: { school_id: 7, year: 2027, people: [person, { person_name: 'sin id' }] } };
    const result = await fetchContrapartesColegio(7, 2027);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(call()[0]).toBe('/api/diseno/contrapartes/7?year=2027');
    expect(call()[1].method).toBe('GET');
    expect(result).toEqual({ kind: 'ok', data: { school_id: 7, year: 2027, people: [person] } });
  });

  it('404 is not_found; a body not of its form is failed; a throw is failed', async () => {
    next = { status: 404, body: { error: 'No encontrado' } };
    expect(await fetchContrapartesColegio(7, 2027)).toEqual({ kind: 'not_found' });
    next = { status: 200, body: { school_id: 7, year: 2027 } };
    expect(await fetchContrapartesColegio(7, 2027)).toEqual({ kind: 'failed' });
    next = 'throw';
    expect(await fetchContrapartesColegio(7, 2027)).toEqual({ kind: 'failed' });
  });
});

describe('fetchCandidatos', () => {
  it('GETs the candidates of one person a cargo; 404 (the caller may not assign) is not_found', async () => {
    next = { status: 200, body: { candidates: [{ person_id: LUCIA, name: 'Lucía Mena', roles: ['lider_comunidad', 3] }] } };
    expect(await fetchCandidatos(7, MARTA, 2027)).toEqual({
      kind: 'ok',
      data: { candidates: [{ person_id: LUCIA, name: 'Lucía Mena', roles: ['lider_comunidad'] }] },
    });
    expect(call()[0]).toBe(`/api/diseno/contrapartes/7/candidatos?realizador=${MARTA}&year=2027`);
    next = { status: 404, body: { error: 'No encontrado' } };
    expect(await fetchCandidatos(7, MARTA, 2027)).toEqual({ kind: 'not_found' });
  });
});

describe('asignarContraparte', () => {
  it('POSTs { year, realizadorId, contraparteId } and reads the new assignment', async () => {
    next = { status: 200, body: { ok: true, assignment_id: ASSIGNMENT } };
    expect(await asignarContraparte(7, { year: 2027, realizadorId: MARTA, contraparteId: LUCIA })).toEqual({
      kind: 'ok',
      data: { ok: true, assignment_id: ASSIGNMENT },
    });
    expect(call()[0]).toBe('/api/diseno/contrapartes/7');
    expect(call()[1].method).toBe('POST');
    expect(JSON.parse(String(call()[1].body))).toEqual({ year: 2027, realizadorId: MARTA, contraparteId: LUCIA });
  });

  it('ends with contraparteId null, always sent', async () => {
    next = { status: 200, body: { ok: true, assignment_id: null } };
    expect(await asignarContraparte(7, { realizadorId: MARTA, contraparteId: null })).toEqual({
      kind: 'ok',
      data: { ok: true, assignment_id: null },
    });
    expect(JSON.parse(String(call()[1].body))).toEqual({ realizadorId: MARTA, contraparteId: null });
  });

  it('a refusal keeps the route sentence and its code; a 404 is not_found; a 500 is failed', async () => {
    next = { status: 400, body: { error: 'Nadie puede ser su propia contraparte. Elige a otra persona.', code: 'own_contraparte' } };
    expect(await asignarContraparte(7, { year: 2027, realizadorId: MARTA, contraparteId: MARTA })).toEqual({
      kind: 'refused',
      status: 400,
      message: 'Nadie puede ser su propia contraparte. Elige a otra persona.',
      code: 'own_contraparte',
    });
    next = { status: 404, body: { error: 'No encontrado' } };
    expect(await asignarContraparte(7, { year: 2027, realizadorId: MARTA, contraparteId: LUCIA })).toEqual({ kind: 'not_found' });
    next = { status: 500, body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' } };
    expect(await asignarContraparte(7, { year: 2027, realizadorId: MARTA, contraparteId: LUCIA })).toEqual({
      kind: 'failed',
      message: 'No se pudo completar la acción. Inténtalo de nuevo.',
    });
    next = { status: 200, body: { ok: true, assignment_id: 5 } };
    expect(await asignarContraparte(7, { year: 2027, realizadorId: MARTA, contraparteId: LUCIA })).toEqual({ kind: 'failed' });
  });
});
