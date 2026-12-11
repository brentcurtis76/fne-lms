// @vitest-environment node
/**
 * Diseño 2027, release 3: the two boards. GET /api/diseno/comunidad («Diseño 2027 de mi comunidad», PRD 9 screen
 * 12) and GET /api/diseno/colegio («Diseño 2027 del colegio», screen 13). S10 (Carla's board: from «Prometida» on,
 * passed through), S29 (Ana, Sofía and Nora: numbers, never a draft's title or práctica), S11b (Diego, Hugo and
 * Mario reach none of the 5° A's promesas), every 404. The invented people of SCENARIOS.md, in a fake world that
 * answers as the migration does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import {
  C_1,
  C_5Y6,
  D_1C,
  D_5A,
  D_LID,
  P,
  PR,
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

import comunidadHandler from '../../../pages/api/diseno/comunidad';
import colegioHandler from '../../../pages/api/diseno/colegio';

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };
const A = String(SCHOOL_A);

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

const comunidad = (year?: unknown) => call(comunidadHandler, 'GET', year === undefined ? {} : { year });
const colegio = (schoolId: unknown, year?: unknown) =>
  call(colegioHandler, 'GET', year === undefined ? { schoolId } : { schoolId, year });

beforeEach(() => {
  vi.clearAllMocks();
  world = newTablerosWorld();
  mocks.createServiceRoleClient.mockImplementation(() => {
    throw new Error('the board routes use no service client');
  });
});

describe('GET /api/diseno/comunidad', () => {
  it('S10: Carla’s board holds only the 5° A’s promesas from «Prometida» on, passed through; no legado id', async () => {
    signIn('carla');
    const answer = await comunidad();
    expect(answer.status).toBe(200);
    expect(answer.headers['cache-control']).toBe('private, no-store');
    expect(session!.rpc).toHaveBeenCalledWith('diseno_community_board', { p_year: null });
    expect(called(session!)).toEqual(['diseno_community_board']);
    expect(answer.body).toEqual({
      year: 2027,
      comunidades: [
        {
          community_id: C_5Y6,
          community_name: 'Comunidad 5° y 6° básico',
          school_id: SCHOOL_A,
          school_name: 'Colegio Los Aromos',
          is_leader: false,
          puede_pedir_informe: false,
          cursos: [
            {
              diseno_id: null,
              subject_kind: 'course',
              subject_label: '5 BASICO A',
              a_cargo_name: 'Marta Ríos',
              por_estado: { prometida: 1, revocada: 1 },
              promesas: [
                {
                  promesa_id: PR.prometida,
                  practica_name: 'Evaluación formativa',
                  state: 'prometida',
                  proximo_hito: { nombre: 'Primera ronda de rúbricas', fecha_fin: '2027-05-15' },
                },
                { promesa_id: PR.revocada, practica_name: 'Ritmos propios', state: 'revocada', proximo_hito: null },
              ],
            },
          ],
        },
      ],
    });
    const text = JSON.stringify(answer.body);
    for (const hidden of [PR.borrador, PR.propuesta, PR.devuelta, PR.borrada, 'Borrador secreto', 'borrador', 'propuesta', 'devuelta']) {
      expect(text).not.toContain(hidden);
    }
  });

  it('the database’s answer is passed through as given: the route adds no promesa, hides none, computes no state', async () => {
    const given = {
      year: 2027,
      comunidades: [
        {
          community_id: C_5Y6,
          community_name: 'Comunidad 5° y 6° básico',
          school_id: SCHOOL_A,
          school_name: 'Colegio Los Aromos',
          is_leader: true,
          puede_pedir_informe: true,
          cursos: [
            {
              diseno_id: D_5A,
              subject_kind: 'course',
              subject_label: '5 BASICO A',
              a_cargo_name: 'Marta Ríos',
              por_estado: { prometida: 2, cumplida: 1 },
              promesas: [{ promesa_id: PR.prometida, practica_name: 'Evaluación formativa', state: 'prometida', proximo_hito: null }],
            },
          ],
        },
      ],
    };
    signIn('lucia', { answers: { diseno_community_board: given } });
    expect((await comunidad()).body).toEqual(given);
  });

  it('Lucía (leader and contraparte of Marta): the legado’s id, is_leader and «Informe de mi comunidad» offered', async () => {
    signIn('lucia');
    const answer = await comunidad();
    expect(answer.status).toBe(200);
    expect(answer.body.comunidades[0]).toMatchObject({ community_id: C_5Y6, is_leader: true, puede_pedir_informe: true });
    expect(answer.body.comunidades[0].cursos[0].diseno_id).toBe(D_5A);
  });

  it('S11b: Diego reads only his own community (the 1° C): none of the 5° A’s promesas', async () => {
    signIn('diego');
    const answer = await comunidad();
    expect(answer.status).toBe(200);
    expect(answer.body.comunidades.map((c: any) => c.community_id)).toEqual([C_1]);
    expect(answer.body.comunidades[0].cursos).toEqual([
      { diseno_id: D_1C, subject_kind: 'course', subject_label: '1 BASICO C', a_cargo_name: 'Diego Lara', por_estado: {}, promesas: [] },
    ]);
    const text = JSON.stringify(answer.body);
    for (const id of [D_5A, ...Object.values(PR)]) expect(text).not.toContain(id);
  });

  it('a named year is passed as given', async () => {
    signIn('carla');
    await comunidad('2028');
    expect(session!.rpc).toHaveBeenCalledWith('diseno_community_board', { p_year: 2028 });
  });

  const refusals: Array<[string, Who | null, number[]?]> = [
    ['signed out', null],
    ['Hugo (school B, off)', 'hugo'],
    ['Mario (consultor of school B, no community)', 'mario'],
    ['Ana (equipo directivo, no community)', 'ana'],
    ['Nora (admin, no community)', 'nora'],
    ['Carla, school A switched off', 'carla', []],
  ];
  for (const [label, who, on] of refusals) {
    it(`${label}: no community board, the one 404`, async () => {
      if (on) world = newTablerosWorld({ on });
      signIn(who);
      expect(await comunidad()).toMatchObject(NOT_FOUND);
    });
  }

  it.each([['dos mil'], ['27'], ['2027.0'], [['2027', '2028']]])('a year that is not a year (%j): 400, nothing asked', async (year) => {
    signIn('carla');
    expect(await comunidad(year)).toMatchObject({ status: 400, body: { error: 'Ese año no es válido.' } });
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('a failed read: 500 with a sentence, never the database text', async () => {
    const sentence = 'No se pudo cargar el diseño de tu comunidad. Inténtalo de nuevo.';
    signIn('carla', { errors: { diseno_community_board: { code: '57014', message: 'canceling statement due to timeout' } } });
    const failed = await comunidad();
    expect(failed).toMatchObject({ status: 500, body: { error: sentence } });
    expect(JSON.stringify(failed.body)).not.toMatch(/canceling/);
    signIn('carla', { throws: ['diseno_community_board'] });
    expect((await comunidad()).status).toBe(500);
    signIn('carla', { answers: { diseno_community_board: [] } });
    expect((await comunidad()).status).toBe(500);
  });

  it('passes only the known keys', async () => {
    signIn('carla', {
      answers: {
        diseno_community_board: {
          year: 2027,
          secreto: 'x',
          comunidades: [
            {
              community_id: C_5Y6,
              community_name: 'Comunidad 5° y 6° básico',
              school_id: SCHOOL_A,
              school_name: 'Colegio Los Aromos',
              is_leader: false,
              puede_pedir_informe: false,
              miembros: ['Marta Ríos'],
              cursos: [
                {
                  diseno_id: null,
                  subject_kind: 'course',
                  subject_label: '5 BASICO A',
                  a_cargo_name: 'Marta Ríos',
                  por_estado: { prometida: 1, inventado: 4 },
                  legado_texto: 'x',
                  promesas: [
                    { promesa_id: PR.prometida, practica_name: 'Evaluación formativa', state: 'prometida', proximo_hito: null, titulo: 'x', comentarios: [] },
                    { promesa_id: 'no-es-un-id', practica_name: 'x', state: 'prometida', proximo_hito: null },
                  ],
                },
              ],
            },
          ],
        },
      },
    });
    const answer = await comunidad();
    expect(answer.status).toBe(200);
    expect([...allKeys(answer.body)].sort()).toEqual(
      [
        'year',
        'comunidades',
        'community_id',
        'community_name',
        'school_id',
        'school_name',
        'is_leader',
        'puede_pedir_informe',
        'cursos',
        'diseno_id',
        'subject_kind',
        'subject_label',
        'a_cargo_name',
        'por_estado',
        'prometida',
        'promesas',
        'promesa_id',
        'practica_name',
        'state',
        'proximo_hito',
      ].sort()
    );
    expect(answer.body.comunidades[0].cursos[0].promesas).toHaveLength(1);
  });

  it.each([['POST'], ['PUT'], ['DELETE']])('%s: 405 with Allow, nothing asked', async (method) => {
    signIn('carla');
    const answer = await call(comunidadHandler, method, {});
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('GET');
    expect(session!.rpc).not.toHaveBeenCalled();
  });
});

describe('GET /api/diseno/colegio', () => {
  const expected5A = {
    diseno_id: D_5A,
    subject_kind: 'course',
    subject_label: '5 BASICO A',
    a_cargo_name: 'Marta Ríos',
    legado_state: 'entregado',
    por_estado: { borrador: 1, propuesta: 1, devuelta: 1, prometida: 1, revocada: 1 },
  };

  it('S29: Ana, Sofía and Nora get one entry per diseño with its numbers by state, drafts as a number only', async () => {
    for (const who of ['ana', 'sofia', 'nora'] as Who[]) {
      signIn(who);
      const answer = await colegio(A);
      expect(answer.status).toBe(200);
      expect(answer.headers['cache-control']).toBe('private, no-store');
      expect(called(session!)).toEqual(['diseno_design_year', 'diseno_board_counts']);
      expect(session!.rpc).toHaveBeenCalledWith('diseno_board_counts', { p_school_id: SCHOOL_A, p_year: 2027 });
      expect(answer.body).toEqual({
        school_id: SCHOOL_A,
        year: 2027,
        disenos: [
          {
            diseno_id: D_1C,
            subject_kind: 'course',
            subject_label: '1 BASICO C',
            a_cargo_name: 'Diego Lara',
            legado_state: 'sin_legado',
            por_estado: {},
          },
          expected5A,
          {
            diseno_id: D_LID,
            subject_kind: 'via',
            subject_label: 'Liderazgo',
            a_cargo_name: 'Ana Fuentes',
            legado_state: 'cargado',
            por_estado: { prometida: 1 },
          },
        ],
      });
      // The shape has no key for a draft's title, práctica, text, hitos, comments or any promesa's id.
      const keys = allKeys(answer.body);
      expect([...keys].sort()).toEqual(
        [
          'school_id',
          'year',
          'disenos',
          'diseno_id',
          'subject_kind',
          'subject_label',
          'a_cargo_name',
          'legado_state',
          'por_estado',
          'borrador',
          'propuesta',
          'devuelta',
          'prometida',
          'revocada',
        ].sort()
      );
      const text = JSON.stringify(answer.body);
      for (const hidden of ['Borrador secreto', 'Retroalimentación', 'Evaluación formativa', ...Object.values(PR)]) {
        expect(text).not.toContain(hidden);
      }
    }
  });

  it('S29: a draft’s title or práctica the database might add later never leaves: no such key in the shape', async () => {
    signIn('ana', {
      answers: {
        diseno_board_counts: [
          {
            subject_kind: 'course',
            subject_label: '5 BASICO A',
            diseno_id: D_5A,
            a_cargo_name: 'Marta Ríos',
            legado_state: 'entregado',
            state: 'borrador',
            count: 2,
            titulo: 'Borrador secreto de Marta',
            practica_name: 'Retroalimentación oportuna',
            promesa_id: PR.borrador,
            contraparte_name: 'Lucía Mena',
          },
        ],
      },
    });
    const answer = await colegio(A);
    expect(answer.body).toEqual({ school_id: SCHOOL_A, year: 2027, disenos: [{ ...expected5A, por_estado: { borrador: 2 } }] });
    for (const key of ['titulo', 'practica_name', 'promesa_id', 'contraparte_name']) expect(allKeys(answer.body).has(key)).toBe(false);
  });

  it('rows are grouped as given: no state is added, hidden or computed; an unknown state and a malformed row are dropped', async () => {
    signIn('ana', {
      answers: {
        diseno_board_counts: [
          { subject_kind: 'course', subject_label: '5 BASICO A', diseno_id: D_5A, a_cargo_name: 'Marta Ríos', legado_state: 'entregado', state: 'borrador', count: 3 },
          { subject_kind: 'course', subject_label: '5 BASICO A', diseno_id: D_5A, a_cargo_name: 'Marta Ríos', legado_state: 'entregado', state: 'cumplida', count: 1 },
          { subject_kind: 'course', subject_label: '5 BASICO A', diseno_id: D_5A, a_cargo_name: 'Marta Ríos', legado_state: 'entregado', state: 'inventado', count: 9 },
          { subject_kind: 'course', subject_label: 'x', diseno_id: 'no-es-un-id', a_cargo_name: null, legado_state: 'entregado', state: null, count: 0 },
          { subject_kind: 'via', subject_label: 'Propósito', diseno_id: D_LID, a_cargo_name: null, legado_state: 'sin_legado', state: null, count: 0 },
        ],
      },
    });
    expect((await colegio(A)).body.disenos).toEqual([
      { ...expected5A, por_estado: { borrador: 3, cumplida: 1 } },
      { diseno_id: D_LID, subject_kind: 'via', subject_label: 'Propósito', a_cargo_name: null, legado_state: 'sin_legado', por_estado: {} },
    ]);
  });

  it('a named year is passed as given; the design year is not asked', async () => {
    signIn('ana');
    const answer = await colegio(A, '2028');
    expect(answer).toMatchObject({ status: 200, body: { school_id: SCHOOL_A, year: 2028, disenos: [] } });
    expect(called(session!)).toEqual(['diseno_board_counts']);
  });

  const refusals: Array<[string, Who | null, unknown, number[]?]> = [
    ['signed out', null, A],
    ['Marta (docente)', 'marta', A],
    ['Carla (docente)', 'carla', A],
    ['Lucía (lider_comunidad)', 'lucia', A],
    ['S11b: Diego (another community)', 'diego', A],
    ['S11b: Hugo (school B)', 'hugo', A],
    ['S11b: Mario (consultor of school B only)', 'mario', A],
    ['Mario, his own school B (switched off)', 'mario', String(SCHOOL_B)],
    ['Ana, school A switched off', 'ana', A, []],
    ['Nora, school B (off)', 'nora', String(SCHOOL_B)],
    ['Nora, a school that does not exist', 'nora', '999'],
  ];
  for (const [label, who, schoolId, on] of refusals) {
    it(`${label}: the one 404`, async () => {
      if (on) world = newTablerosWorld({ on });
      signIn(who);
      expect(await colegio(schoolId)).toMatchObject(NOT_FOUND);
    });
  }

  it.each([['abc'], ['0'], ['-1'], ['1.5'], ['2147483648'], [''], [undefined], [[A, '2']]])(
    'a malformed school id (%j): 404, nobody asked',
    async (schoolId) => {
      signIn('ana');
      expect(await colegio(schoolId)).toMatchObject(NOT_FOUND);
      expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
      expect(session!.rpc).not.toHaveBeenCalled();
    }
  );

  it.each([['dos mil'], ['27'], ['2027.0'], [['2027', '2028']]])('a year that is not a year (%j): 400, nothing asked', async (year) => {
    signIn('ana');
    expect(await colegio(A, year)).toMatchObject({ status: 400, body: { error: 'Ese año no es válido.' } });
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('a failed read: 500 with a sentence, never the database text', async () => {
    const sentence = 'No se pudo cargar el diseño del colegio. Inténtalo de nuevo.';
    signIn('ana', { errors: { diseno_board_counts: { code: '57014', message: 'canceling statement due to timeout' } } });
    const failed = await colegio(A);
    expect(failed).toMatchObject({ status: 500, body: { error: sentence } });
    expect(JSON.stringify(failed.body)).not.toMatch(/canceling/);
    signIn('ana', { throws: ['diseno_board_counts'] });
    expect((await colegio(A)).status).toBe(500);
    signIn('ana', { answers: { diseno_board_counts: { not: 'rows' } } });
    expect((await colegio(A)).status).toBe(500);
    signIn('ana', { errors: { diseno_design_year: { code: '57014', message: 'timeout' } } });
    expect(await colegio(A)).toMatchObject({ status: 500, body: { error: sentence } });
    expect(called(session!)).toEqual(['diseno_design_year']);
  });

  it.each([['POST'], ['PUT'], ['PATCH'], ['DELETE']])('%s: 405 with Allow, nothing asked', async (method) => {
    signIn('ana');
    const answer = await call(colegioHandler, method, { schoolId: A });
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('GET');
    expect(session!.rpc).not.toHaveBeenCalled();
  });
});
