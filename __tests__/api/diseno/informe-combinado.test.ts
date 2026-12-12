// @vitest-environment node
/**
 * Diseño 2027, release 3: the combined informe (PRD 7.2). GET /api/diseno/informe-combinado/colegio («Informe del
 * colegio»), …/comunidad («Informe de mi comunidad»), …/comunidades (the filter by community). S18 (a protected row
 * leaves the server with no number; no key names a person or a registro), S11b, every 404, and that
 * `diseno_combined_can_ask` is asked first so nothing else is called for a person who may not. The invented people
 * of SCENARIOS.md, in a fake world that answers as the migration does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import {
  C_1,
  C_5Y6,
  C_B,
  C_NONE,
  P,
  SCHOOL_A,
  SCHOOL_B,
  allKeys,
  called,
  newTablerosWorld,
  tablerosSession,
  type FakeSession,
  type SessionOptions,
  type TablerosWorld,
  type Who,
} from '../../lib/diseno/tableros/fakeTableros';

const mocks = vi.hoisted(() => ({
  requireVerifiedCaller: vi.fn(),
  createApiSupabaseClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({
  requireVerifiedCaller: mocks.requireVerifiedCaller,
  createApiSupabaseClient: mocks.createApiSupabaseClient,
  createServiceRoleClient: mocks.createServiceRoleClient,
}));

import colegioHandler from '../../../pages/api/diseno/informe-combinado/colegio';
import comunidadHandler from '../../../pages/api/diseno/informe-combinado/comunidad';
import comunidadesHandler from '../../../pages/api/diseno/informe-combinado/comunidades';

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };
const A = String(SCHOOL_A);
const B = String(SCHOOL_B);

/** Every key an answer of the combined informe may hold: none names a person, a registro or a score. */
const INFORME_KEYS = [
  'school_id',
  'community_id',
  'year',
  'practicas',
  'area',
  'proceso_name',
  'practica_name',
  'practica_key',
  'protected',
  'por_nivel',
];

let world: TablerosWorld;
let session: FakeSession | null;

function signIn(who: Who | null, options: SessionOptions = {}) {
  session = who ? tablerosSession(world, who, options) : null;
  mocks.requireVerifiedCaller.mockResolvedValue(
    who ? { user: { id: P[who].id }, status: null, body: null } : { user: null, status: 401, body: { error: 'No autorizado' } }
  );
  mocks.createApiSupabaseClient.mockImplementation(async () => {
    if (!session) throw new Error('no session');
    return session;
  });
}

type Handler = (req: any, res: any) => Promise<unknown>;

async function call(handler: Handler, method: string, query: Record<string, unknown>) {
  const { req, res } = createMocks({ method: method as any, query: query as any });
  await handler(req, res);
  return { status: res._getStatusCode(), body: res._getJSONData(), headers: res._getHeaders() };
}

const informeColegio = (query: Record<string, unknown>) => call(colegioHandler, 'GET', query);
const informeComunidad = (query: Record<string, unknown>) => call(comunidadHandler, 'GET', query);
const comunidades = (query: Record<string, unknown>) => call(comunidadesHandler, 'GET', query);

beforeEach(() => {
  vi.clearAllMocks();
  world = newTablerosWorld();
  mocks.createServiceRoleClient.mockImplementation(() => {
    throw new Error('the informe routes use no service client');
  });
});

describe('S18: «Informe de mi comunidad» for Lucía', () => {
  it('asks may-ask first, then the counts; a protected row leaves with no number; no key names a person or a registro', async () => {
    signIn('lucia');
    const answer = await informeComunidad({ schoolId: A, communityId: C_5Y6.toUpperCase(), year: '2026' });
    expect(answer.status).toBe(200);
    expect(answer.headers['cache-control']).toBe('private, no-store');
    expect(called(session!)).toEqual(['diseno_combined_can_ask', 'diseno_combined_counts']);
    expect(session!.rpc).toHaveBeenNthCalledWith(1, 'diseno_combined_can_ask', { p_school_id: SCHOOL_A, p_community_id: C_5Y6 });
    expect(session!.rpc).toHaveBeenNthCalledWith(2, 'diseno_combined_counts', {
      p_school_id: SCHOOL_A,
      p_year: 2026,
      p_community_id: C_5Y6,
    });
    expect(answer.body).toEqual({
      school_id: SCHOOL_A,
      community_id: C_5Y6,
      year: 2026,
      practicas: [
        { area: 'aprendizaje', proceso_name: 'Diseño de la enseñanza', practica_name: 'Trabajo colaborativo', practica_key: 'apr-1', protected: true },
        {
          area: 'evaluacion',
          proceso_name: 'Evaluación para aprender',
          practica_name: 'Evaluación formativa',
          practica_key: 'eva-1',
          protected: false,
          por_nivel: [0, 0, 2, 1, 0],
        },
        { area: 'familias', proceso_name: 'Alianza con familias', practica_name: 'Encuentros con familias', practica_key: 'fam-1', protected: true },
      ],
    });
    for (const row of answer.body.practicas.filter((p: any) => p.protected)) {
      expect(Object.keys(row).sort()).toEqual(['area', 'practica_key', 'practica_name', 'proceso_name', 'protected']);
    }
    for (const key of allKeys(answer.body)) expect(INFORME_KEYS).toContain(key);
    const text = JSON.stringify(answer.body);
    for (const name of Object.values(P).map((p) => p.name)) expect(text).not.toContain(name);
    for (const id of Object.values(P).map((p) => p.id)) expect(text).not.toContain(id);
  });

  it('whatever the database might add (a name, a registro, a score, a person’s id) never leaves; NULLs are never zeros', async () => {
    signIn('lucia', {
      answers: {
        diseno_combined_counts: [
          {
            area: 'evaluacion',
            proceso_name: 'Evaluación para aprender',
            practica_name: 'Evaluación formativa',
            practica_key: 'eva-1',
            protected: true,
            n0: 0,
            n1: 1,
            n2: 1,
            n3: 0,
            n4: 0,
            person_name: 'Marta Ríos',
            registro_id: '0b0b0b0b-0000-4000-8000-000000000001',
          },
          {
            area: 'aprendizaje',
            proceso_name: 'Diseño de la enseñanza',
            practica_name: 'Trabajo colaborativo',
            practica_key: 'apr-1',
            protected: false,
            n0: null,
            n1: 3,
            n2: 5,
            n3: 2,
            n4: 0,
            score: 62.5,
            user_id: P.marta.id,
            course_name: '5° A',
          },
          { area: 'familias', proceso_name: 'x', practica_name: 'x', practica_key: null, protected: false, n0: 1, n1: 1, n2: 1, n3: 1, n4: 1 },
        ],
      },
    });
    const answer = await informeComunidad({ schoolId: A, communityId: C_5Y6 });
    expect(answer.status).toBe(200);
    expect(answer.body.practicas).toEqual([
      { area: 'evaluacion', proceso_name: 'Evaluación para aprender', practica_name: 'Evaluación formativa', practica_key: 'eva-1', protected: true },
      { area: 'aprendizaje', proceso_name: 'Diseño de la enseñanza', practica_name: 'Trabajo colaborativo', practica_key: 'apr-1', protected: true },
    ]);
    for (const key of allKeys(answer.body)) expect(INFORME_KEYS).toContain(key);
    expect(JSON.stringify(answer.body)).not.toMatch(/Marta|5° A|62\.5|0b0b0b0b/);
  });

  it('no year: may-ask first, then the design year, then the counts of the year before it', async () => {
    signIn('lucia');
    const answer = await informeComunidad({ schoolId: A, communityId: C_5Y6 });
    expect(answer.status).toBe(200);
    expect(answer.body.year).toBe(2026);
    expect(called(session!)).toEqual(['diseno_combined_can_ask', 'diseno_design_year', 'diseno_combined_counts']);
    expect(session!.rpc).toHaveBeenNthCalledWith(3, 'diseno_combined_counts', {
      p_school_id: SCHOOL_A,
      p_year: 2026,
      p_community_id: C_5Y6,
    });
  });

  it('an empty year is no year: the year before the design year', async () => {
    signIn('lucia');
    const answer = await informeComunidad({ schoolId: A, communityId: C_5Y6, year: '' });
    expect(answer.status).toBe(200);
    expect(answer.body.year).toBe(2026);
    expect(called(session!)).toEqual(['diseno_combined_can_ask', 'diseno_design_year', 'diseno_combined_counts']);
  });

  it('a year named is kept as it is, even the design year itself', async () => {
    signIn('lucia');
    const answer = await informeComunidad({ schoolId: A, communityId: C_5Y6, year: '2027' });
    expect(answer.status).toBe(200);
    expect(answer.body.year).toBe(2027);
    expect(called(session!)).toEqual(['diseno_combined_can_ask', 'diseno_combined_counts']);
  });
});

describe('«Informe del colegio»', () => {
  it('Ana, Sofía and Nora read the school row (community null), with its protected row and no name', async () => {
    for (const who of ['ana', 'sofia', 'nora'] as Who[]) {
      signIn(who);
      const answer = await informeColegio({ schoolId: A, year: '2026' });
      expect(answer.status).toBe(200);
      expect(session!.rpc).toHaveBeenNthCalledWith(1, 'diseno_combined_can_ask', { p_school_id: SCHOOL_A, p_community_id: null });
      expect(session!.rpc).toHaveBeenNthCalledWith(2, 'diseno_combined_counts', {
        p_school_id: SCHOOL_A,
        p_year: 2026,
        p_community_id: null,
      });
      expect(answer.body).toMatchObject({ school_id: SCHOOL_A, community_id: null, year: 2026 });
      expect(answer.body.practicas.map((p: any) => [p.practica_key, p.protected, p.por_nivel ?? 'sin números'])).toEqual([
        ['apr-1', false, [1, 3, 5, 2, 0]],
        ['eva-1', false, [0, 0, 4, 3, 1]],
        ['fam-1', true, 'sin números'],
      ]);
      for (const key of allKeys(answer.body)) expect(INFORME_KEYS).toContain(key);
    }
  });

  it('Ana reads any community of her school, with the filter list', async () => {
    signIn('ana');
    expect((await informeComunidad({ schoolId: A, communityId: C_1 })).status).toBe(200);
    signIn('ana');
    const list = await comunidades({ schoolId: A });
    expect(list).toMatchObject({
      status: 200,
      body: {
        school_id: SCHOOL_A,
        comunidades: [
          { community_id: C_1, community_name: 'Comunidad 1° básico' },
          { community_id: C_5Y6, community_name: 'Comunidad 5° y 6° básico' },
        ],
      },
    });
    expect(called(session!)).toEqual(['diseno_combined_communities']);
  });

  it('a school with no row to show yet: 200 with no práctica', async () => {
    signIn('ana', { answers: { diseno_combined_counts: [] } });
    expect(await informeColegio({ schoolId: A })).toMatchObject({
      status: 200,
      body: { school_id: SCHOOL_A, community_id: null, year: 2026, practicas: [] },
    });
  });
});

describe('who may not: the one 404, and nothing but may-ask is called', () => {
  const colegioRefusals: Array<[string, Who | null, string, number[]?]> = [
    ['signed out', null, A],
    ['Lucía (a leader, not an overseer)', 'lucia', A],
    ['Carla (docente)', 'carla', A],
    ['S11b: Diego', 'diego', A],
    ['S11b: Hugo', 'hugo', A],
    ['S11b: Mario', 'mario', A],
    ['Ana, school A switched off', 'ana', A, []],
    ['Nora, school B (off)', 'nora', B],
    ['Nora, a school that does not exist', 'nora', '999'],
  ];
  for (const [label, who, schoolId, on] of colegioRefusals) {
    it(`«Informe del colegio», ${label}`, async () => {
      if (on) world = newTablerosWorld({ on });
      signIn(who);
      expect(await informeColegio({ schoolId })).toMatchObject(NOT_FOUND);
      if (session) expect(called(session).filter((fn) => fn !== 'diseno_combined_can_ask')).toEqual([]);
    });
  }

  const comunidadRefusals: Array<[string, Who | null, string, string, number[]?]> = [
    ['signed out', null, A, C_5Y6],
    ['Carla (a member, not a leader)', 'carla', A, C_5Y6],
    ['Marta (a member)', 'marta', A, C_5Y6],
    ['Lucía, another community', 'lucia', A, C_1],
    ['S11b: Diego, Marta’s community', 'diego', A, C_5Y6],
    ['S11b: Diego, his own community (not a leader)', 'diego', A, C_1],
    ['S11b: Hugo', 'hugo', A, C_5Y6],
    ['S11b: Mario', 'mario', A, C_5Y6],
    ['Hugo, his own community in school B (off)', 'hugo', B, C_B],
    ['Lucía, her community under another school', 'lucia', B, C_5Y6],
    ['Lucía, school A switched off', 'lucia', A, C_5Y6, []],
    ['Ana, a community that does not exist', 'ana', A, C_NONE],
    ['Nora, a school that does not exist', 'nora', '999', C_5Y6],
  ];
  for (const [label, who, schoolId, communityId, on] of comunidadRefusals) {
    it(`«Informe de mi comunidad», ${label}`, async () => {
      if (on) world = newTablerosWorld({ on });
      signIn(who);
      expect(await informeComunidad({ schoolId, communityId })).toMatchObject(NOT_FOUND);
      if (session) expect(called(session).filter((fn) => fn !== 'diseno_combined_can_ask')).toEqual([]);
    });
  }

  const listRefusals: Array<[string, Who | null, string, number[]?]> = [
    ['signed out', null, A],
    ['Carla', 'carla', A],
    ['S11b: Diego', 'diego', A],
    ['S11b: Hugo', 'hugo', A],
    ['S11b: Mario', 'mario', A],
    ['Ana, school A switched off', 'ana', A, []],
    ['Nora, a school that does not exist', 'nora', '999'],
  ];
  for (const [label, who, schoolId, on] of listRefusals) {
    it(`the filter list, ${label}`, async () => {
      if (on) world = newTablerosWorld({ on });
      signIn(who);
      expect(await comunidades({ schoolId })).toMatchObject(NOT_FOUND);
    });
  }

  it('the filter list: Lucía gets her own community only', async () => {
    signIn('lucia');
    expect((await comunidades({ schoolId: A })).body).toEqual({
      school_id: SCHOOL_A,
      comunidades: [{ community_id: C_5Y6, community_name: 'Comunidad 5° y 6° básico' }],
    });
  });

  it('the filter list: an overseer of a school with no community gets 200 and an empty list', async () => {
    signIn('ana', { answers: { diseno_combined_communities: [] } });
    expect(await comunidades({ schoolId: A })).toMatchObject({ status: 200, body: { school_id: SCHOOL_A, comunidades: [] } });
    expect(called(session!)).toEqual(['diseno_combined_communities', 'diseno_combined_can_ask']);
  });
});

describe('malformed addresses, years, failures and methods', () => {
  it.each([['abc'], ['0'], ['-1'], ['2147483648'], [''], [undefined], [[A, '2']]])(
    'a malformed school id (%j): 404 on every route, nobody asked',
    async (schoolId) => {
      signIn('ana');
      expect(await informeColegio({ schoolId })).toMatchObject(NOT_FOUND);
      expect(await informeComunidad({ schoolId, communityId: C_5Y6 })).toMatchObject(NOT_FOUND);
      expect(await comunidades({ schoolId })).toMatchObject(NOT_FOUND);
      expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
      expect(session!.rpc).not.toHaveBeenCalled();
    }
  );

  it.each([[undefined], ['comunidad'], [''], ['0e0e0e0e-0000-4000-8000'], [[C_5Y6, C_1]]])(
    'a malformed community id (%j): 404, nobody asked',
    async (communityId) => {
      signIn('ana');
      expect(await informeComunidad({ schoolId: A, communityId })).toMatchObject(NOT_FOUND);
      expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
      expect(session!.rpc).not.toHaveBeenCalled();
    }
  );

  it.each([['dos mil'], ['27'], ['2027.0'], [['2026', '2027']]])('a year that is not a year (%j): 400, nothing asked', async (year) => {
    signIn('lucia');
    expect(await informeColegio({ schoolId: A, year })).toMatchObject({ status: 400, body: { error: 'Ese año no es válido.' } });
    expect(await informeComunidad({ schoolId: A, communityId: C_5Y6, year })).toMatchObject({
      status: 400,
      body: { error: 'Ese año no es válido.' },
    });
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('a failed read: 500 with a sentence, never the database text', async () => {
    const sentence = 'No se pudo cargar el informe. Inténtalo de nuevo.';
    for (const fn of ['diseno_combined_can_ask', 'diseno_design_year', 'diseno_combined_counts']) {
      signIn('ana', { errors: { [fn]: { code: '57014', message: 'canceling statement due to timeout' } } });
      const failed = await informeColegio({ schoolId: A });
      expect(failed).toMatchObject({ status: 500, body: { error: sentence } });
      expect(JSON.stringify(failed.body)).not.toMatch(/canceling/);
      signIn('ana', { throws: [fn] });
      expect((await informeComunidad({ schoolId: A, communityId: C_5Y6 })).status).toBe(500);
    }
    signIn('ana', { answers: { diseno_combined_counts: { not: 'rows' } } });
    expect((await informeColegio({ schoolId: A })).status).toBe(500);

    const listSentence = 'No se pudo cargar la lista de comunidades. Inténtalo de nuevo.';
    signIn('ana', { errors: { diseno_combined_communities: { code: '57014', message: 'x' } } });
    expect(await comunidades({ schoolId: A })).toMatchObject({ status: 500, body: { error: listSentence } });
    signIn('ana', { answers: { diseno_combined_communities: [] }, errors: { diseno_combined_can_ask: { code: '57014', message: 'x' } } });
    expect(await comunidades({ schoolId: A })).toMatchObject({ status: 500, body: { error: listSentence } });
  });

  it('may-ask answering anything but true is the 404', async () => {
    signIn('ana', { answers: { diseno_combined_can_ask: null } });
    expect(await informeColegio({ schoolId: A })).toMatchObject(NOT_FOUND);
    signIn('ana', { answers: { diseno_combined_can_ask: 'true' } });
    expect(await informeColegio({ schoolId: A })).toMatchObject(NOT_FOUND);
    expect(called(session!)).toEqual(['diseno_combined_can_ask']);
  });

  const handlers: Array<[string, Handler, Record<string, unknown>]> = [
    ['colegio', colegioHandler, { schoolId: A }],
    ['comunidad', comunidadHandler, { schoolId: A, communityId: C_5Y6 }],
    ['comunidades', comunidadesHandler, { schoolId: A }],
  ];
  for (const [label, handler, query] of handlers) {
    it.each([['POST'], ['PUT'], ['DELETE']])(`${label}, %s: 405 with Allow, nothing asked`, async (method) => {
      signIn('ana');
      const answer = await call(handler, method, query);
      expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
      expect(answer.headers.allow).toBe('GET');
      expect(session!.rpc).not.toHaveBeenCalled();
    });
  }
});
