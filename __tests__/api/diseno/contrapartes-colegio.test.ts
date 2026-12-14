// @vitest-environment node
/**
 * Diseño 2027, release 3: the contrapartes of a school (PRD 3.2). GET /api/diseno/contrapartes/[schoolId] (the tab
 * «Contrapartes»), GET …/[schoolId]/candidatos (who may be named), POST /api/diseno/contrapartes/[schoolId]
 * (assign, change, end). S13's server half, S19b, every 404, every error code's sentence. The invented people of
 * SCENARIOS.md, in a fake world that answers as the migration does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import {
  D_5A,
  D_LID,
  NOBODY,
  P,
  SCHOOL_A,
  SCHOOL_B,
  actsCalled,
  contrapartesSession,
  newContrapartesWorld,
  type ContrapartesWorld,
  type FakeSession,
  type SessionOptions,
  type Who,
} from '../../lib/diseno/contrapartes/fakeContrapartes';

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

// Part N: a writing route sends the ledger's rows at once after a successful act (lib/diseno/notices/afterAct.ts,
// tested in __tests__/lib/diseno/notices/afterAct.test.ts). Here the sending is a no-op; the held answer is real.
vi.mock('../../../lib/diseno/notices/afterAct', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/diseno/notices/afterAct')>()),
  sendDisenoNoticesNow: vi.fn(async () => undefined),
}));

import schoolHandler from '../../../pages/api/diseno/contrapartes/[schoolId]';
import candidatesHandler from '../../../pages/api/diseno/contrapartes/[schoolId]/candidatos';
import courseHandler from '../../../pages/api/diseno/cursos/[id]/contraparte';

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };
const A = String(SCHOOL_A);

let world: ContrapartesWorld;
let session: FakeSession | null;

function signIn(who: Who | null, options: SessionOptions = {}) {
  session = who ? contrapartesSession(world, who, options) : null;
  mocks.requireVerifiedCaller.mockResolvedValue(
    who ? { user: { id: P[who].id }, status: null, body: null } : { user: null, status: 401, body: { error: 'No autorizado' } }
  );
  mocks.createApiSupabaseClient.mockImplementation(async () => {
    if (!session) throw new Error('no session');
    return session;
  });
}

type Handler = (req: any, res: any) => Promise<unknown>;

async function call(handler: Handler, method: string, query: Record<string, unknown>, body?: unknown) {
  const { req, res } = createMocks({ method: method as any, query: query as any, body: body as any });
  await handler(req, res);
  return { status: res._getStatusCode(), body: res._getJSONData(), headers: res._getHeaders() };
}

const board = (schoolId: unknown, year?: unknown) =>
  call(schoolHandler, 'GET', year === undefined ? { schoolId } : { schoolId, year });
const candidates = (schoolId: unknown, realizador: unknown, year?: unknown) =>
  call(candidatesHandler, 'GET', year === undefined ? { schoolId, realizador } : { schoolId, realizador, year });
const assign = (schoolId: unknown, body: unknown) => call(schoolHandler, 'POST', { schoolId }, body);
const view = (disenoId: string) => call(courseHandler, 'GET', { id: disenoId });

beforeEach(() => {
  vi.clearAllMocks();
  world = newContrapartesWorld();
  mocks.createServiceRoleClient.mockImplementation(() => {
    throw new Error('the contraparte routes use no service client');
  });
});

describe('S13, the server half: Marta has no contraparte; Ana assigns; the view names her', () => {
  it('runs through', async () => {
    signIn('marta');
    expect((await view(D_5A)).body).toMatchObject({ contraparte_name: null, must_choose: false, caller_is_a_cargo: true });

    signIn('ana');
    const before = await board(A);
    const marta = before.body.people.find((p: any) => p.person_id === P.marta.id);
    expect(marta).toMatchObject({ waits: true, assignment: null });
    expect(marta.subjects).toEqual([
      { diseno_id: D_5A, subject_kind: 'course', subject_label: '5° A', contraparte_id: null, contraparte_name: null, how: 'none' },
    ]);

    const named = await candidates(A, P.marta.id);
    expect(named.status).toBe(200);
    expect(named.body.candidates.map((c: any) => c.name)).toContain('Lucía Mena');
    expect(named.body.candidates.map((c: any) => c.person_id)).not.toContain(P.marta.id);

    const done = await assign(A, { year: 2027, realizadorId: P.marta.id, contraparteId: P.lucia.id });
    expect(done.status).toBe(200);
    expect(done.body).toEqual({ ok: true, assignment_id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(world.writes).toEqual([`assign:${done.body.assignment_id}`]);

    signIn('marta');
    expect((await view(D_5A)).body).toMatchObject({ contraparte_name: 'Lucía Mena', must_choose: false });
    signIn('lucia');
    expect((await view(D_5A)).body).toMatchObject({ contraparte_name: 'Lucía Mena', caller_is_contraparte: true });

    signIn('ana');
    const after = await board(A);
    expect(after.body.people.find((p: any) => p.person_id === P.marta.id)).toMatchObject({
      waits: false,
      assignment: { assignment_id: done.body.assignment_id, contraparte_id: P.lucia.id, contraparte_name: 'Lucía Mena', assigned_by_name: 'Ana Fuentes' },
    });
  });

  it('Sofía, Hugo and Mario get 404 on the assign and no act is called; nothing is written', async () => {
    for (const who of ['sofia', 'hugo', 'mario'] as Who[]) {
      signIn(who);
      expect(await assign(A, { year: 2027, realizadorId: P.marta.id, contraparteId: P.lucia.id })).toMatchObject(NOT_FOUND);
      expect(actsCalled(session!)).toEqual([]);
    }
    expect(world.writes).toEqual([]);
    signIn('marta');
    expect((await view(D_5A)).body.contraparte_name).toBeNull();
  });
});

describe('POST: assign, change, end', () => {
  const body = (contraparteId: string | null, extra: Record<string, unknown> = {}) => ({
    year: 2027,
    realizadorId: P.marta.id,
    contraparteId,
    ...extra,
  });

  it('Nora (FNE admin) assigns too; the act is called with the person’s session and the function’s arguments', async () => {
    signIn('nora');
    const done = await assign(A, body(P.pablo.id));
    expect(done.status).toBe(200);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_contraparte_assign', {
      p_school_id: SCHOOL_A,
      p_year: 2027,
      p_realizador_id: P.marta.id,
      p_contraparte_id: P.pablo.id,
    });
  });

  it('the same contraparte again: the same id, nothing written; another: a new id; null: ended, id null', async () => {
    signIn('ana');
    const first = await assign(A, body(P.lucia.id));
    const again = await assign(A, body(P.lucia.id));
    expect(again.body.assignment_id).toBe(first.body.assignment_id);
    const changed = await assign(A, body(P.pablo.id));
    expect(changed.body.assignment_id).not.toBe(first.body.assignment_id);
    const ended = await assign(A, body(null));
    expect(ended).toMatchObject({ status: 200, body: { ok: true, assignment_id: null } });
    expect(world.writes).toEqual([
      `assign:${first.body.assignment_id}`,
      `end:${first.body.assignment_id}`,
      `assign:${changed.body.assignment_id}`,
      `end:${changed.body.assignment_id}`,
    ]);
    signIn('marta');
    expect((await view(D_5A)).body.contraparte_name).toBeNull();
  });

  it('no year: the design year (diseno_design_year), as release 2’s school routes take it', async () => {
    signIn('ana');
    const done = await assign(A, { realizadorId: P.marta.id, contraparteId: P.lucia.id });
    expect(done.status).toBe(200);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_design_year');
    expect(session!.rpc).toHaveBeenCalledWith('diseno_contraparte_assign', expect.objectContaining({ p_year: 2027 }));
  });

  it('a design year that cannot be read: 500, no act', async () => {
    signIn('ana', { errors: { diseno_design_year: { code: '57014', message: 'x' } } });
    expect((await assign(A, { realizadorId: P.marta.id, contraparteId: P.lucia.id })).status).toBe(500);
    expect(actsCalled(session!)).toEqual([]);
  });

  const codes: Array<[string, Record<string, unknown>, number, string]> = [
    ['own_contraparte', body(P.marta.id), 400, 'Nadie puede ser su propia contraparte. Elige a otra persona.'],
    ['person_not_eligible', body(P.hugo.id), 400, 'Esa persona no puede ser contraparte: necesita un rol activo en el colegio.'],
    ['person_not_eligible (nobody)', body(NOBODY), 400, 'Esa persona no puede ser contraparte: necesita un rol activo en el colegio.'],
  ];
  for (const [label, sent, status, sentence] of codes) {
    it(`${label}: ${status} with its sentence, nothing written`, async () => {
      signIn('ana');
      const answer = await assign(A, sent);
      expect(answer).toMatchObject({ status, body: { error: sentence, code: label.split(' ')[0] } });
      expect(world.writes).toEqual([]);
    });
  }

  it('bad_year and not_a_cargo, when the act itself refuses them (after the door): 400 with their sentences', async () => {
    signIn('ana', { errors: { diseno_contraparte_assign: { code: '22023', message: 'bad_year' } } });
    expect(await assign(A, body(P.lucia.id))).toMatchObject({
      status: 400,
      body: { error: 'Las contrapartes se asignan para 2027 o un año posterior.', code: 'bad_year' },
    });
    signIn('ana', { errors: { diseno_contraparte_assign: { code: '22023', message: 'not_a_cargo' } } });
    expect(await assign(A, body(P.lucia.id))).toMatchObject({
      status: 400,
      body: { error: 'Esa persona no está a cargo de un curso ni de una vía del colegio ese año.', code: 'not_a_cargo' },
    });
  });

  it('the act’s not_found after the door (a race): the one 404', async () => {
    signIn('ana', { errors: { diseno_contraparte_assign: { code: 'P0002', message: 'not_found' } } });
    expect(await assign(A, body(P.lucia.id))).toMatchObject(NOT_FOUND);
  });

  it('an unknown refusal or a throw: the general sentence, never the database text', async () => {
    signIn('ana', { errors: { diseno_contraparte_assign: { code: '23505', message: 'duplicate key value violates unique constraint' } } });
    const answer = await assign(A, body(P.lucia.id));
    expect(answer).toMatchObject({ status: 500, body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' } });
    expect(JSON.stringify(answer.body)).not.toMatch(/duplicate|constraint/);
    signIn('ana', { throws: ['diseno_contraparte_assign'] });
    expect((await assign(A, body(P.lucia.id))).status).toBe(500);
    signIn('ana', { answers: { diseno_contraparte_assign: 'no-es-un-id' } });
    expect((await assign(A, body(P.lucia.id))).status).toBe(500);
  });

  const doors: Array<[string, Who | null, unknown, Record<string, unknown>, number[]?]> = [
    ['signed out', null, A, body(P.lucia.id)],
    ['Sofía (consultor assigned: reads, never writes)', 'sofia', A, body(P.lucia.id)],
    ['Marta (docente)', 'marta', A, body(P.lucia.id)],
    ['Lucía (lider_comunidad)', 'lucia', A, body(P.lucia.id)],
    ['Hugo (school B)', 'hugo', A, body(P.lucia.id)],
    ['Mario (consultor of school B only)', 'mario', A, body(P.lucia.id)],
    ['Ana, school A switched off', 'ana', A, body(P.lucia.id), []],
    ['Nora, school B (off)', 'nora', String(SCHOOL_B), body(P.lucia.id)],
    ['Nora, a school that does not exist', 'nora', '999', body(P.lucia.id)],
    ['Ana, a person who is not a cargo', 'ana', A, { year: 2027, realizadorId: P.irene.id, contraparteId: P.lucia.id }],
    ['Ana, a person who exists nowhere', 'ana', A, { year: 2027, realizadorId: NOBODY, contraparteId: P.lucia.id }],
    ['Ana, a year the component does not have', 'ana', A, body(P.lucia.id, { year: 2026 })],
  ];
  for (const [label, who, schoolId, sent, on] of doors) {
    it(`${label}: the one 404, no act called, nothing written`, async () => {
      if (on) world = newContrapartesWorld({ on });
      signIn(who);
      expect(await assign(schoolId, sent)).toMatchObject(NOT_FOUND);
      if (session) expect(actsCalled(session)).toEqual([]);
      expect(world.writes).toEqual([]);
    });
  }

  it.each([['abc'], ['0'], ['-1'], ['1.5'], ['2147483648'], [''], [[A, '2']]])(
    'a malformed school id (%j): 404, nobody asked',
    async (schoolId) => {
      signIn('ana');
      expect(await assign(schoolId, body(P.lucia.id))).toMatchObject(NOT_FOUND);
      expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
      expect(session!.rpc).not.toHaveBeenCalled();
    }
  );

  it.each([
    [undefined],
    [{}],
    ['texto'],
    [[P.marta.id]],
    [{ year: 2027, realizadorId: P.marta.id }],
    [{ year: 2027, realizadorId: P.marta.id, contraparteId: undefined }],
    [{ year: 2027, realizadorId: 'marta', contraparteId: P.lucia.id }],
    [{ year: 2027, realizadorId: P.marta.id, contraparteId: 'lucia' }],
    [{ year: 2027, realizadorId: P.marta.id, contraparteId: 5 }],
    [{ year: 'dos mil', realizadorId: P.marta.id, contraparteId: P.lucia.id }],
    [{ year: 2027.5, realizadorId: P.marta.id, contraparteId: P.lucia.id }],
    [{ year: 27, realizadorId: P.marta.id, contraparteId: P.lucia.id }],
  ])('a body that does not validate (%j): 400 with a sentence, no database call', async (sent) => {
    signIn('ana');
    expect(await assign(A, sent)).toMatchObject({
      status: 400,
      body: { error: 'Indica la persona a cargo y la contraparte que quieres asignar, o ninguna para quitarla.' },
    });
    expect(session!.rpc).not.toHaveBeenCalled();
  });
});

describe('GET: the tab «Contrapartes»', () => {
  it('Ana, Sofía and Nora read it, with the function’s keys; asked with their own session for the design year', async () => {
    world = newContrapartesWorld({ leaders: ['lucia'] });
    for (const who of ['ana', 'sofia', 'nora'] as Who[]) {
      signIn(who);
      const answer = await board(A);
      expect(answer.status).toBe(200);
      expect(answer.headers['cache-control']).toBe('private, no-store');
      expect(session!.rpc).toHaveBeenCalledWith('diseno_design_year');
      expect(session!.rpc).toHaveBeenCalledWith('diseno_contrapartes_school', { p_school_id: SCHOOL_A, p_year: 2027 });
      expect(answer.body).toEqual({
        school_id: SCHOOL_A,
        year: 2027,
        people: [
          {
            person_id: P.ana.id,
            person_name: 'Ana Fuentes',
            waits: false,
            assignment: null,
            subjects: [
              { diseno_id: D_LID, subject_kind: 'via', subject_label: 'Liderazgo', contraparte_id: null, contraparte_name: null, how: 'choice_pending' },
            ],
          },
          {
            person_id: P.marta.id,
            person_name: 'Marta Ríos',
            waits: false,
            assignment: null,
            subjects: [
              { diseno_id: D_5A, subject_kind: 'course', subject_label: '5° A', contraparte_id: P.lucia.id, contraparte_name: 'Lucía Mena', how: 'leader' },
            ],
          },
        ],
      });
    }
  });

  it('a named year is passed as given; no year asks the design year', async () => {
    signIn('ana');
    await board(A, '2028');
    expect(session!.rpc).toHaveBeenCalledWith('diseno_contrapartes_school', { p_school_id: SCHOOL_A, p_year: 2028 });
    expect(session!.rpc).not.toHaveBeenCalledWith('diseno_design_year');
  });

  it('passes only the known keys', async () => {
    signIn('ana', {
      answers: {
        diseno_contrapartes_school: {
          school_id: SCHOOL_A,
          year: 2027,
          secret: 'x',
          people: [{ person_id: P.marta.id, person_name: 'Marta Ríos', waits: true, assignment: null, subjects: [], registro: 'x' }],
        },
      },
    });
    const answer = await board(A);
    expect(answer.body).toEqual({
      school_id: SCHOOL_A,
      year: 2027,
      people: [{ person_id: P.marta.id, person_name: 'Marta Ríos', waits: true, assignment: null, subjects: [] }],
    });
  });

  const refusals: Array<[string, Who | null, unknown, number[]?]> = [
    ['signed out', null, A],
    ['Marta (docente)', 'marta', A],
    ['Lucía (lider_comunidad)', 'lucia', A],
    ['Hugo (school B)', 'hugo', A],
    ['Mario (consultor of school B only)', 'mario', A],
    ['Ana, school A switched off', 'ana', A, []],
    ['Nora, school B (off)', 'nora', String(SCHOOL_B)],
    ['Nora, a school that does not exist', 'nora', '999'],
  ];
  for (const [label, who, schoolId, on] of refusals) {
    it(`${label}: the one 404`, async () => {
      if (on) world = newContrapartesWorld({ on });
      signIn(who);
      expect(await board(schoolId)).toMatchObject(NOT_FOUND);
    });
  }

  it('a year the component does not have: the function’s NULL, the one 404', async () => {
    signIn('ana');
    expect(await board(A, '2026')).toMatchObject(NOT_FOUND);
  });

  it.each([['dos mil'], ['27'], ['2027.0'], [['2027', '2028']]])('a year that is not a year (%j): 400, nothing asked', async (year) => {
    signIn('ana');
    expect(await board(A, year)).toMatchObject({ status: 400, body: { error: 'Ese año no es válido.' } });
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it.each([['abc'], ['0'], [''], [[A, '2']]])('a malformed school id (%j): 404, nobody asked', async (schoolId) => {
    signIn('ana');
    expect(await board(schoolId)).toMatchObject(NOT_FOUND);
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
  });

  it('a failed read: 500 with a sentence', async () => {
    signIn('ana', { errors: { diseno_contrapartes_school: { code: '57014', message: 'timeout' } } });
    expect(await board(A)).toMatchObject({ status: 500, body: { error: 'No se pudo cargar la lista de contrapartes. Inténtalo de nuevo.' } });
    signIn('ana', { throws: ['diseno_contrapartes_school'] });
    expect((await board(A)).status).toBe(500);
    signIn('ana', { answers: { diseno_contrapartes_school: [] } });
    expect((await board(A)).status).toBe(500);
    signIn('ana', { errors: { diseno_design_year: { code: '57014', message: 'timeout' } } });
    expect((await board(A)).status).toBe(500);
  });
});

describe('GET …/candidatos: who may be named', () => {
  it('Ana: every person with an active role at the school but Marta, with their roles, in the database’s order', async () => {
    signIn('ana');
    const answer = await candidates(A, P.marta.id.toUpperCase());
    expect(answer.status).toBe(200);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_contraparte_candidates', {
      p_school_id: SCHOOL_A,
      p_year: 2027,
      p_realizador_id: P.marta.id,
    });
    expect(answer.body).toEqual({
      candidates: [
        { person_id: P.ana.id, name: 'Ana Fuentes', roles: ['equipo_directivo'] },
        { person_id: P.irene.id, name: 'Irene Soto', roles: ['docente'] },
        { person_id: P.lucia.id, name: 'Lucía Mena', roles: ['lider_comunidad'] },
        { person_id: P.pablo.id, name: 'Pablo Rey', roles: ['equipo_directivo'] },
      ],
    });
  });

  it('Nora (FNE admin) reads it; a named year is passed as given', async () => {
    signIn('nora');
    expect((await candidates(A, P.marta.id, '2027')).status).toBe(200);
    expect(session!.rpc).not.toHaveBeenCalledWith('diseno_design_year');
  });

  const refusals: Array<[string, Who | null, unknown, unknown, number[]?]> = [
    ['signed out', null, A, P.marta.id],
    ['Sofía (consultor: no writer)', 'sofia', A, P.marta.id],
    ['Marta', 'marta', A, P.marta.id],
    ['Hugo', 'hugo', A, P.marta.id],
    ['Mario', 'mario', A, P.marta.id],
    ['Ana, school switched off', 'ana', A, P.marta.id, []],
    ['Ana, a person who is not a cargo', 'ana', A, P.irene.id],
    ['Ana, a person who exists nowhere', 'ana', A, NOBODY],
    ['Nora, a school that does not exist', 'nora', '999', P.marta.id],
  ];
  for (const [label, who, schoolId, realizador, on] of refusals) {
    it(`${label}: the one 404`, async () => {
      if (on) world = newContrapartesWorld({ on });
      signIn(who);
      expect(await candidates(schoolId, realizador)).toMatchObject(NOT_FOUND);
    });
  }

  it.each([[undefined], ['marta'], [''], [[P.marta.id, P.ana.id]]])('a malformed realizador (%j): 404, nobody asked', async (realizador) => {
    signIn('ana');
    expect(await candidates(A, realizador)).toMatchObject(NOT_FOUND);
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
  });

  it('a year that is not a year: 400; a failed read: 500 with a sentence', async () => {
    signIn('ana');
    expect(await candidates(A, P.marta.id, 'x')).toMatchObject({ status: 400, body: { error: 'Ese año no es válido.' } });
    signIn('ana', { errors: { diseno_contraparte_candidates: { code: '57014', message: 'timeout' } } });
    expect(await candidates(A, P.marta.id)).toMatchObject({
      status: 500,
      body: { error: 'No se pudo cargar la lista de personas. Inténtalo de nuevo.' },
    });
  });
});

describe('other methods', () => {
  it.each([['PUT'], ['PATCH'], ['DELETE']])('the school address, %s: 405 with Allow, nothing asked', async (method) => {
    signIn('ana');
    const answer = await call(schoolHandler, method, { schoolId: A }, { year: 2027, realizadorId: P.marta.id, contraparteId: null });
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('GET, POST');
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it.each([['POST'], ['PUT'], ['DELETE']])('candidatos, %s: 405 with Allow, nothing asked', async (method) => {
    signIn('ana');
    const answer = await call(candidatesHandler, method, { schoolId: A, realizador: P.marta.id });
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('GET');
    expect(session!.rpc).not.toHaveBeenCalled();
  });
});
