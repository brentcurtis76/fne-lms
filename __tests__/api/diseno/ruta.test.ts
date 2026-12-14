// @vitest-environment node
/**
 * Diseño 2027, release 3: GET /api/diseno/cursos/[id]/ruta (PRD 7.1; S5b, S6b). Every refusal is the course
 * route's one 404; a missing level is passed through as none; the promesas of the diseño sit on their práctica.
 * Invented people and ids; a fake session client that answers as the database functions would.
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

import rutaHandler from '../../../pages/api/diseno/cursos/[id]/ruta';

const DISENO_5A = '0a5a0000-0000-4000-8000-000000000001';
const PROMESA_1 = '0d5a0000-0000-4000-8000-000000000001';
const PROMESA_2 = '0d5a0000-0000-4000-8000-000000000002';
const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };

const niveles = (prefix: string) =>
  [0, 1, 2, 3, 4].map((nivel) => ({ nivel, descriptores: [{ indicador: 'Pauta', texto: `${prefix} nivel ${nivel}` }] }));

const RUTA_ROW = {
  diseno_id: DISENO_5A,
  subject_kind: 'course',
  area: null,
  vias: [
    { area: 'evaluacion', via_name: 'Evaluación', basis: 'registro' },
    { area: 'familias', via_name: 'Familias', basis: null },
  ],
  practicas: [
    {
      practica_key: 'evaluacion:autoevaluacion', module_id: '0e000000-0000-4000-8000-000000000001', area: 'evaluacion',
      via_name: 'Evaluación', proceso_name: 'Evaluación formativa', practica_name: 'Autoevaluación ', niveles: niveles('A'),
    },
    {
      practica_key: 'evaluacion:rubricas', module_id: '0e000000-0000-4000-8000-000000000002', area: 'evaluacion',
      via_name: 'Evaluación', proceso_name: 'Evaluación formativa', practica_name: 'Rúbricas', niveles: niveles('R'),
    },
    {
      practica_key: 'evaluacion:portafolio', module_id: '0e000000-0000-4000-8000-000000000003', area: 'evaluacion',
      via_name: 'Evaluación', proceso_name: 'Evaluación auténtica', practica_name: 'Portafolio', niveles: [],
    },
  ],
  sin_correspondencia: null,
};

const LEVEL_ROWS = [
  { practica_key: 'evaluacion:autoevaluacion', nivel: 1, registered_month: '2026-11-01' },
  { practica_key: 'evaluacion:rubricas', nivel: 4, registered_month: '2026-11-01' },
];

const PROMESAS_ROW = {
  diseno_id: DISENO_5A, subject_kind: 'course', subject_label: '5 BASICO A',
  promesas: [
    { promesa_id: PROMESA_1, practica_key: 'evaluacion:rubricas', state: 'prometida', revision: 3, nivel_partida: 1 },
    { promesa_id: PROMESA_2, practica_key: 'evaluacion:portafolio', state: 'revocada' },
  ],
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

async function call(method = 'GET', query: Record<string, string> = { id: DISENO_5A }) {
  const { req, res } = createMocks({ method: method as any, query });
  await rutaHandler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData(), cache: res.getHeader('Cache-Control') };
}
const plain = ({ status, body }: { status: number; body: unknown }) => ({ status, body });

beforeEach(() => {
  vi.clearAllMocks();
  answers = {
    diseno_ruta: { data: RUTA_ROW, error: null },
    diseno_ruta_levels: { data: LEVEL_ROWS, error: null },
    diseno_promesas_of: { data: PROMESAS_ROW, error: null },
  };
  signIn();
  mocks.createApiSupabaseClient.mockResolvedValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
});

describe('GET /api/diseno/cursos/[id]/ruta', () => {
  it('answers the ruta read with the caller’s own session, three literal calls, never the service client', async () => {
    const answer = await call();
    expect(answer.status).toBe(200);
    expect(answer.cache).toBe('private, no-store');
    expect(session.rpc.mock.calls).toEqual([
      ['diseno_ruta', { p_diseno_id: DISENO_5A }],
      ['diseno_ruta_levels', { p_diseno_id: DISENO_5A }],
      ['diseno_promesas_of', { p_diseno_id: DISENO_5A }],
    ]);
    expect(mocks.createServiceRoleClient).not.toHaveBeenCalled();
    expect(service.rpc).not.toHaveBeenCalled();
    expect(session.from).not.toHaveBeenCalled();
  });

  it('groups prácticas under their vía and proceso, with five levels each, levels and promesas as given', async () => {
    const { body } = await call();
    expect(body.disenoId).toBe(DISENO_5A);
    expect(body.subjectKind).toBe('course');
    expect(body.conNiveles).toBe(true);
    expect(body.sinRegistro).toBe(false);
    expect(body.vias.map((v: any) => [v.area, v.viaName, v.basis])).toEqual([
      ['evaluacion', 'Evaluación', 'registro'],
      ['familias', 'Familias', null],
    ]);
    const [eva, fam] = body.vias;
    expect(fam.procesos).toEqual([]);
    expect(eva.procesos.map((p: any) => [p.procesoName, p.practicas.map((x: any) => x.practicaKey)])).toEqual([
      ['Evaluación formativa', ['evaluacion:autoevaluacion', 'evaluacion:rubricas']],
      ['Evaluación auténtica', ['evaluacion:portafolio']],
    ]);
    const [auto, rubricas] = eva.procesos[0].practicas;
    const portafolio = eva.procesos[1].practicas[0];
    expect(auto).toMatchObject({ practicaName: 'Autoevaluación', nivelRegistro: 1, promesas: [], ocupada: false });
    expect(auto.niveles).toHaveLength(5);
    expect(auto.niveles[2]).toEqual({ nivel: 2, descriptores: [{ indicador: 'Pauta', texto: 'A nivel 2' }] });
    expect(rubricas).toMatchObject({ nivelRegistro: 4, ocupada: true });
    expect(rubricas.promesas).toEqual([{ promesaId: PROMESA_1, state: 'prometida' }]);
    // A final promesa (revocada) frees the práctica; a práctica without a level row has none.
    expect(portafolio).toMatchObject({ nivelRegistro: null, ocupada: false });
    expect(portafolio.promesas).toEqual([{ promesaId: PROMESA_2, state: 'revocada' }]);
    expect(portafolio.niveles.map((n: any) => n.descriptores)).toEqual([[], [], [], [], []]);
  });

  it('lets no registro detail, module id, unknown key or admin list reach the browser', async () => {
    answers.diseno_ruta = {
      data: { ...RUTA_ROW, sin_correspondencia: [{ area: 'evaluacion', derived_key: 'x' }] },
      error: null,
    };
    const text = JSON.stringify((await call()).body);
    for (const word of ['registered_month', '2026-11-01', 'module_id', '0e000000', 'sin_correspondencia', 'revision', 'nivel_partida', 'derived_key']) {
      expect(text).not.toContain(word);
    }
  });

  it('passes a missing level through: no level rows for this caller means no level anywhere', async () => {
    answers.diseno_ruta_levels = { data: [], error: null };
    const { status, body } = await call();
    expect(status).toBe(200);
    expect(body.conNiveles).toBe(false);
    // A registro exists (basis «registro»): it is not «sin registro» for a caller who is not given its levels.
    expect(body.sinRegistro).toBe(false);
    const practicas = body.vias[0].procesos.flatMap((p: any) => p.practicas);
    expect(practicas.map((p: any) => p.nivelRegistro)).toEqual([null, null, null]);
  });

  it('marks a diseño with no registro (S6b): published rubric, no level', async () => {
    answers.diseno_ruta = {
      data: { ...RUTA_ROW, vias: RUTA_ROW.vias.map((v) => ({ ...v, basis: v.basis && 'published' })) },
      error: null,
    };
    answers.diseno_ruta_levels = { data: [], error: null };
    answers.diseno_promesas_of = { data: { ...PROMESAS_ROW, promesas: [] }, error: null };
    const { status, body } = await call();
    expect(status).toBe(200);
    expect(body.sinRegistro).toBe(true);
    expect(body.conNiveles).toBe(false);
  });

  it('works out no level: a level outside 0..4 or not a whole number is dropped, never rounded', async () => {
    answers.diseno_ruta_levels = {
      data: [
        { practica_key: 'evaluacion:autoevaluacion', nivel: 5 },
        { practica_key: 'evaluacion:rubricas', nivel: 2.5 },
        { practica_key: 'evaluacion:portafolio', nivel: '3' },
      ],
      error: null,
    };
    const { body } = await call();
    const practicas = body.vias[0].procesos.flatMap((p: any) => p.practicas);
    expect(practicas.map((p: any) => p.nivelRegistro)).toEqual([null, null, null]);
    expect(body.conNiveles).toBe(false);
  });

  it('a promesa list that is NULL (nothing readable) shows no promesas', async () => {
    answers.diseno_promesas_of = { data: null, error: null };
    const { status, body } = await call();
    expect(status).toBe(200);
    const practicas = body.vias[0].procesos.flatMap((p: any) => p.practicas);
    expect(practicas.every((p: any) => p.promesas.length === 0 && !p.ocupada)).toBe(true);
  });

  it('a draft holds the práctica as the database’s rule does', async () => {
    answers.diseno_promesas_of = {
      data: { ...PROMESAS_ROW, promesas: [{ promesa_id: PROMESA_1, practica_key: 'evaluacion:autoevaluacion', state: 'borrador' }] },
      error: null,
    };
    const { body } = await call();
    expect(body.vias[0].procesos[0].practicas[0]).toMatchObject({ ocupada: true });
  });

  it('answers the same 404 for another method, a bad id, nobody signed in', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) expect(plain(await call(method))).toEqual(NOT_FOUND);
    for (const id of ['', 'not-a-uuid', `${DISENO_5A}x`, "1' or 1=1"]) expect(plain(await call('GET', { id }))).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalled();
    signIn(false);
    expect(plain(await call())).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it('answers the same 404 when the database gives no map (not a reader, school off, unknown id) and asks nothing more', async () => {
    answers.diseno_ruta = { data: null, error: null };
    expect(plain(await call())).toEqual(NOT_FOUND);
    expect(session.rpc.mock.calls.map((c) => c[0])).toEqual(['diseno_ruta']);
  });

  it('answers the same 404 for any failed read or an answer of another shape', async () => {
    for (const name of ['diseno_ruta', 'diseno_ruta_levels', 'diseno_promesas_of']) {
      answers = {
        diseno_ruta: { data: RUTA_ROW, error: null },
        diseno_ruta_levels: { data: LEVEL_ROWS, error: null },
        diseno_promesas_of: { data: PROMESAS_ROW, error: null },
        [name]: { data: null, error: { message: 'boom' } },
      };
      expect(plain(await call())).toEqual(NOT_FOUND);
    }
    answers.diseno_ruta = () => {
      throw new Error('network');
    };
    expect(plain(await call())).toEqual(NOT_FOUND);
    answers.diseno_ruta = { data: { ...RUTA_ROW, diseno_id: '0a5a0000-0000-4000-8000-000000000099' }, error: null };
    expect(plain(await call())).toEqual(NOT_FOUND);
    answers.diseno_ruta = { data: { diseno_id: DISENO_5A }, error: null };
    expect(plain(await call())).toEqual(NOT_FOUND);
  });

  it('takes an id in capitals and asks with it in lower case', async () => {
    await call('GET', { id: DISENO_5A.toUpperCase() });
    expect(session.rpc.mock.calls[0]).toEqual(['diseno_ruta', { p_diseno_id: DISENO_5A }]);
  });
});
