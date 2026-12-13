// @vitest-environment node
/**
 * Diseño 2027, release 3: GET /api/diseno/inicio with the home's new keys (PRD 9 screen 1; S7, S13, S20, S25).
 * The route reads `diseno_home()` and `diseno_home_more()` with the caller's own session; the only reshaping is the
 * join of the cards' extras to «Mis cursos» by diseño id. Invented people and ids; a fake session client that
 * answers as the database functions would.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';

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

import inicioHandler from '../../../pages/api/diseno/inicio';

const DISENO_5A = '0a5a0000-0000-4000-8000-000000000001';
const DISENO_6B = '0a6b0000-0000-4000-8000-000000000002';
const PROMESA_1 = '0d5a0000-0000-4000-8000-000000000011';
const CONDICION_1 = '0e5a0000-0000-4000-8000-000000000021';
const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };

const CURSO_5A = {
  diseno_id: DISENO_5A, school_id: 501, school_name: 'Colegio Los Aromos', year: 2027,
  subject_kind: 'course', subject_label: '5° A', legado_entregado: true,
};
const CURSO_6B = { ...CURSO_5A, diseno_id: DISENO_6B, subject_label: '6° B', legado_entregado: false };
const HOME_EMPTY = { mis_cursos: [], mi_informe: [] };
const MORE_EMPTY = { cursos: [], donde_colaboro: [], esperan: { promesas: [], comentarios: [] } };

const EXTRA_5A = {
  diseno_id: DISENO_5A, colaboradores: ['Bruno Lagos', 'Irene Soto'], colaboradores_count: 2,
  promesas_por_estado: { borrador: 1, propuesta: 1 }, contraparte_name: 'Lucía Mena',
};
const DONDE_5A = {
  diseno_id: DISENO_5A, school_id: 501, school_name: 'Colegio Los Aromos', year: 2027, subject_kind: 'course',
  subject_label: '5° A', legado_entregado: true, a_cargo_name: 'Marta Ríos', colaboradores: ['Bruno Lagos', 'Irene Soto'],
  colaboradores_count: 2, promesas_por_estado: { borrador: 1, propuesta: 1 }, contraparte_name: 'Lucía Mena',
};
const ESPERA_CONTRAPARTE = {
  promesa_id: PROMESA_1, diseno_id: DISENO_5A, subject_kind: 'course', subject_label: '5° A',
  realizador_name: 'Marta Ríos', practica_name: 'Lectura compartida', as: 'contraparte', condicion_id: null,
  condicion_texto: null, since: '2027-03-10T12:00:00+00:00', proposal_round: 1, revision: 3,
};

type Answer = { data: unknown; error: unknown };
let answers: Record<string, Answer | (() => never)>;
const session = {
  rpc: vi.fn(async (name: string) => {
    const answer = answers[name];
    if (typeof answer === 'function') return answer();
    return answer ?? { data: null, error: { message: 'unknown function' } };
  }),
  from: vi.fn(),
};
const service = { rpc: vi.fn(), from: vi.fn() };

function signIn(signedIn = true) {
  mocks.requireVerifiedCaller.mockResolvedValue(
    signedIn ? { user: { id: 'cuenta-inventada-1' }, status: null, body: null } : { user: null, status: 401, body: { error: 'No autorizado' } }
  );
}

function world(home: unknown, more: unknown) {
  answers = { diseno_home: { data: home, error: null }, diseno_home_more: { data: more, error: null } };
}

async function call(method = 'GET') {
  const { req, res } = createMocks({ method: method as any });
  await inicioHandler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData(), cache: res.getHeader('Cache-Control') };
}
const plain = ({ status, body }: { status: number; body: unknown }) => ({ status, body });

beforeEach(() => {
  vi.clearAllMocks();
  world(HOME_EMPTY, MORE_EMPTY);
  signIn();
  mocks.createApiSupabaseClient.mockResolvedValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
});

describe('GET /api/diseno/inicio, release 3', () => {
  it('Marta: her course card gets its collaborators, their count, the promesas by state and the contraparte', async () => {
    world({ mis_cursos: [CURSO_5A, CURSO_6B], mi_informe: [] }, { ...MORE_EMPTY, cursos: [EXTRA_5A, { ...EXTRA_5A, diseno_id: DISENO_6B, colaboradores: [], colaboradores_count: 0, promesas_por_estado: {}, contraparte_name: null }] });
    const answer = await call();
    expect(answer.status).toBe(200);
    expect(answer.cache).toBe('private, no-store');
    expect(Object.keys(answer.body)).toEqual(['misCursos', 'miInforme', 'misCursosMas', 'dondeColaboro', 'esperan']);
    expect(answer.body.misCursos.map((c: { disenoId: string }) => c.disenoId)).toEqual([DISENO_5A, DISENO_6B]);
    expect(answer.body.misCursos[0]).toEqual({
      disenoId: DISENO_5A, schoolId: 501, schoolName: 'Colegio Los Aromos', year: 2027, subjectKind: 'course', subjectLabel: '5° A', legadoEntregado: true,
    });
    expect(answer.body.misCursosMas).toEqual([
      { disenoId: DISENO_5A, colaboradores: ['Bruno Lagos', 'Irene Soto'], colaboradoresCount: 2, promesasPorEstado: { borrador: 1, propuesta: 1 }, contraparteName: 'Lucía Mena' },
      { disenoId: DISENO_6B, colaboradores: [], colaboradoresCount: 0, promesasPorEstado: {}, contraparteName: null },
    ]);
    expect(answer.body.dondeColaboro).toEqual([]);
    expect(answer.body.esperan).toEqual({ promesas: [], comentarios: [] });
  });

  it('reads with two literal calls of her own session and never the service client', async () => {
    world({ mis_cursos: [CURSO_5A], mi_informe: [] }, { ...MORE_EMPTY, cursos: [EXTRA_5A] });
    await call();
    expect(session.rpc).toHaveBeenCalledTimes(2);
    expect(session.rpc).toHaveBeenCalledWith('diseno_home');
    expect(session.rpc).toHaveBeenCalledWith('diseno_home_more');
    expect(service.rpc).not.toHaveBeenCalled();
    expect(service.from).not.toHaveBeenCalled();
    expect(session.from).not.toHaveBeenCalled();
  });

  it('joins by diseño id in the order of «Mis cursos», whatever order the second answer has', async () => {
    const extra6B = { ...EXTRA_5A, diseno_id: DISENO_6B.toUpperCase(), colaboradores: ['Carla Núñez'], colaboradores_count: 1 };
    const stray = { ...EXTRA_5A, diseno_id: '0a9f0000-0000-4000-8000-000000000099' };
    world({ mis_cursos: [CURSO_5A, CURSO_6B], mi_informe: [] }, { ...MORE_EMPTY, cursos: [extra6B, stray, EXTRA_5A] });
    const answer = await call();
    expect(answer.body.misCursosMas.map((c: { disenoId: string }) => c.disenoId)).toEqual([DISENO_5A, DISENO_6B]);
    expect(answer.body.misCursosMas[1].colaboradores).toEqual(['Carla Núñez']);
  });

  it('Irene, with no course of her own, gets her home with «Donde colaboro» only (S7)', async () => {
    world(HOME_EMPTY, { ...MORE_EMPTY, donde_colaboro: [DONDE_5A] });
    const answer = await call();
    expect(answer.status).toBe(200);
    expect(answer.body.misCursos).toEqual([]);
    expect(answer.body.miInforme).toEqual([]);
    expect(answer.body.misCursosMas).toEqual([]);
    expect(answer.body.dondeColaboro).toEqual([{
      disenoId: DISENO_5A, schoolId: 501, schoolName: 'Colegio Los Aromos', year: 2027, subjectKind: 'course',
      subjectLabel: '5° A', legadoEntregado: true, aCargoName: 'Marta Ríos', colaboradores: ['Bruno Lagos', 'Irene Soto'],
      colaboradoresCount: 2, promesasPorEstado: { borrador: 1, propuesta: 1 }, contraparteName: 'Lucía Mena',
    }]);
  });

  it('Lucía, for whom only a proposal waits, gets her home with «Esperan tu respuesta» only', async () => {
    world(HOME_EMPTY, { ...MORE_EMPTY, esperan: { promesas: [ESPERA_CONTRAPARTE], comentarios: [] } });
    const answer = await call();
    expect(answer.status).toBe(200);
    expect(answer.body.esperan.promesas).toEqual([{
      promesaId: PROMESA_1, disenoId: DISENO_5A, subjectKind: 'course', subjectLabel: '5° A', realizadorName: 'Marta Ríos',
      practicaName: 'Lectura compartida', as: 'contraparte', condicionId: null, condicionTexto: null,
      since: '2027-03-10T12:00:00+00:00', proposalRound: 1, revision: 3, kind: 'propuesta', hitoKey: null,
    }]);
    expect(answer.body.esperan.comentarios).toEqual([]);
  });

  it('Raúl, provider of a pending condición, gets his home with that condición', async () => {
    const provider = { ...ESPERA_CONTRAPARTE, as: 'provider', condicion_id: CONDICION_1, condicion_texto: 'Préstamo de la sala de música' };
    world(HOME_EMPTY, { ...MORE_EMPTY, esperan: { promesas: [provider], comentarios: [] } });
    const answer = await call();
    expect(answer.status).toBe(200);
    expect(answer.body.esperan.promesas[0]).toMatchObject({ as: 'provider', condicionId: CONDICION_1, condicionTexto: 'Préstamo de la sala de música' });
  });

  it('comments to answer come through as the database counts them', async () => {
    const comentarios = [{ diseno_id: DISENO_5A, school_name: 'Colegio Los Aromos', subject_kind: 'course', subject_label: '5° A', open: 2 }];
    world({ mis_cursos: [CURSO_5A], mi_informe: [] }, { ...MORE_EMPTY, cursos: [EXTRA_5A], esperan: { promesas: [], comentarios } });
    const answer = await call();
    expect(answer.body.esperan.comentarios).toEqual([
      { disenoId: DISENO_5A, schoolName: 'Colegio Los Aromos', subjectKind: 'course', subjectLabel: '5° A', open: 2 },
    ]);
  });

  it('a person with none of the new things keeps today’s keys with today’s values, the new ones present and empty (S25)', async () => {
    world({ mis_cursos: [CURSO_5A], mi_informe: [] }, MORE_EMPTY);
    const answer = await call();
    expect(answer.body).toEqual({
      misCursos: [{ disenoId: DISENO_5A, schoolId: 501, schoolName: 'Colegio Los Aromos', year: 2027, subjectKind: 'course', subjectLabel: '5° A', legadoEntregado: true }],
      miInforme: [],
      misCursosMas: [],
      dondeColaboro: [],
      esperan: { promesas: [], comentarios: [] },
    });
  });

  it('copies only the known fields and only promesa states the database knows', async () => {
    world(
      { mis_cursos: [CURSO_5A], mi_informe: [] },
      {
        ...MORE_EMPTY, otra: 1,
        cursos: [{ ...EXTRA_5A, extra: 'x', promesas_por_estado: { borrador: 1, inventado: 4, propuesta: -1, prometida: 2 } }],
        donde_colaboro: [{ ...DONDE_5A, registro: 'nunca' }],
        esperan: { promesas: [{ ...ESPERA_CONTRAPARTE, nivel: 3 }], comentarios: [], mas: [] },
      }
    );
    const answer = await call();
    expect(Object.keys(answer.body)).toEqual(['misCursos', 'miInforme', 'misCursosMas', 'dondeColaboro', 'esperan']);
    expect(answer.body.misCursosMas[0]).not.toHaveProperty('extra');
    expect(answer.body.misCursosMas[0].promesasPorEstado).toEqual({ borrador: 1, prometida: 2 });
    expect(answer.body.dondeColaboro[0]).not.toHaveProperty('registro');
    expect(answer.body.esperan.promesas[0]).not.toHaveProperty('nivel');
    expect(Object.keys(answer.body.esperan)).toEqual(['promesas', 'comentarios']);
  });

  it.each([
    ['nothing at all (Carla)', () => world(HOME_EMPTY, MORE_EMPTY)],
    ['a school that is off (Hugo, S20)', () => world(HOME_EMPTY, MORE_EMPTY)],
    ['a failed second call', () => { answers.diseno_home = { data: { mis_cursos: [CURSO_5A], mi_informe: [] }, error: null }; answers.diseno_home_more = { data: null, error: { message: 'boom' } }; }],
    ['a second call that throws', () => { answers.diseno_home = { data: { mis_cursos: [CURSO_5A], mi_informe: [] }, error: null }; answers.diseno_home_more = () => { throw new Error('network'); }; }],
    ['a second answer of another shape', () => world({ mis_cursos: [CURSO_5A], mi_informe: [] }, { cursos: [], donde_colaboro: [] })],
    ['a second answer whose esperan is not whole', () => world({ mis_cursos: [CURSO_5A], mi_informe: [] }, { ...MORE_EMPTY, esperan: { promesas: [] } })],
    ['a failed first call with a full second one', () => { answers.diseno_home = { data: null, error: { message: 'boom' } }; answers.diseno_home_more = { data: { ...MORE_EMPTY, donde_colaboro: [DONDE_5A] }, error: null }; }],
    ['signed out', () => signIn(false)],
  ])('%s is the one not-found answer, never half a home', async (_label, arrange) => {
    arrange();
    expect(plain(await call())).toEqual(NOT_FOUND);
  });

  it('another method is not found and reads nothing', async () => {
    world({ mis_cursos: [CURSO_5A], mi_informe: [] }, MORE_EMPTY);
    expect(plain(await call('POST'))).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it('no answer names a stored file', async () => {
    world({ mis_cursos: [CURSO_5A], mi_informe: [] }, { cursos: [EXTRA_5A], donde_colaboro: [DONDE_5A], esperan: { promesas: [ESPERA_CONTRAPARTE], comentarios: [] } });
    expect(JSON.stringify((await call()).body)).not.toMatch(/storage|object_name|supabase|https?:/i);
  });
});
