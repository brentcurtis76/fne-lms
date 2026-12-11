// @vitest-environment node
/**
 * Diseño 2027, release 3: /api/diseno/cursos/[id]/contraparte (PRD 3.2). GET: who the contraparte of one diseño
 * is, through `diseno_contraparte_view` with the caller's own session; POST `{ personId }`: the person a cargo
 * chooses (`diseno_contraparte_choose`), reached only after `diseno_is_a_cargo`. The invented people of
 * SCENARIOS.md, in a fake world that answers as the migration does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import {
  D_5A,
  D_LID,
  D_NONE,
  NOBODY,
  P,
  SCHOOL_A,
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

import handler from '../../../pages/api/diseno/cursos/[id]/contraparte';

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };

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

async function call(id: unknown, method = 'GET', body?: unknown) {
  const { req, res } = createMocks({ method: method as any, query: { id } as any, body: body as any });
  await handler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData(), headers: res._getHeaders() };
}

beforeEach(() => {
  vi.clearAllMocks();
  world = newContrapartesWorld();
  mocks.createServiceRoleClient.mockImplementation(() => {
    throw new Error('the contraparte routes use no service client');
  });
});

describe('GET: who the contraparte is', () => {
  it('S13: Marta has no contraparte and nobody to choose: the view says none, asked with her own session', async () => {
    signIn('marta');
    const answer = await call(D_5A);
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({
      diseno_id: D_5A,
      subject_kind: 'course',
      subject_label: '5° A',
      contraparte_name: null,
      caller_is_contraparte: false,
      caller_is_a_cargo: true,
      must_choose: false,
      candidates: [],
    });
    expect(session!.rpc).toHaveBeenCalledTimes(1);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_contraparte_view', { p_diseno_id: D_5A });
    expect(answer.headers['cache-control']).toBe('private, no-store');
  });

  it('two leaders: Marta must choose, among the database’s candidates in its order', async () => {
    world = newContrapartesWorld({ leaders: ['lucia', 'irene'] });
    signIn('marta');
    const answer = await call(D_5A);
    expect(answer.body.must_choose).toBe(true);
    expect(answer.body.candidates).toEqual([
      { person_id: P.irene.id, name: 'Irene Soto' },
      { person_id: P.lucia.id, name: 'Lucía Mena' },
    ]);
  });

  it('one leader: Lucía is named without a choice; Lucía reads it as the contraparte', async () => {
    world = newContrapartesWorld({ leaders: ['lucia'] });
    signIn('marta');
    expect((await call(D_5A)).body).toMatchObject({ contraparte_name: 'Lucía Mena', must_choose: false });
    signIn('lucia');
    expect((await call(D_5A)).body).toMatchObject({ contraparte_name: 'Lucía Mena', caller_is_contraparte: true, caller_is_a_cargo: false });
  });

  it('Ana, Sofía and Nora (overseers) read it; they are never asked to choose', async () => {
    world = newContrapartesWorld({ leaders: ['lucia', 'irene'] });
    for (const who of ['ana', 'sofia', 'nora'] as Who[]) {
      signIn(who);
      const answer = await call(D_5A);
      expect(answer.status).toBe(200);
      expect(answer.body).toMatchObject({ caller_is_a_cargo: false, must_choose: false, candidates: [] });
    }
  });

  it('passes only the function’s known keys', async () => {
    signIn('marta', {
      answers: {
        diseno_contraparte_view: {
          diseno_id: D_5A,
          subject_kind: 'course',
          subject_label: '5° A',
          contraparte_name: null,
          caller_is_contraparte: false,
          caller_is_a_cargo: true,
          must_choose: false,
          candidates: [],
          how: 'none',
          contraparte_id: NOBODY,
        },
      },
    });
    const answer = await call(D_5A);
    expect(Object.keys(answer.body).sort()).toEqual([
      'caller_is_a_cargo',
      'caller_is_contraparte',
      'candidates',
      'contraparte_name',
      'diseno_id',
      'must_choose',
      'subject_kind',
      'subject_label',
    ]);
  });

  const refusals: Array<[string, Who | null, string, number[]?]> = [
    ['signed out', null, D_5A],
    ['Irene (no tie to this diseño)', 'irene', D_5A],
    ['Hugo (school B)', 'hugo', D_5A],
    ['Mario (consultor of school B only)', 'mario', D_5A],
    ['a diseño that does not exist', 'nora', D_NONE],
    ['Marta, school A switched off', 'marta', D_5A, []],
  ];
  for (const [label, who, id, on] of refusals) {
    it(`${label}: the one 404 body`, async () => {
      if (on) world = newContrapartesWorld({ on });
      signIn(who);
      expect(await call(id)).toMatchObject(NOT_FOUND);
    });
  }

  it.each([['abc'], [''], ['0d0d0d0d-0000-4000-8000-00000000000Z'], [[D_5A, D_LID]]])(
    'a malformed id (%j): 404, nobody asked',
    async (id) => {
      signIn('marta');
      expect(await call(id)).toMatchObject(NOT_FOUND);
      expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
      expect(session!.rpc).not.toHaveBeenCalled();
    }
  );

  it('a session that cannot be read: 404', async () => {
    signIn('marta');
    mocks.createApiSupabaseClient.mockRejectedValue(new Error('cookie rota'));
    expect(await call(D_5A)).toMatchObject(NOT_FOUND);
  });

  it('a failed read: 500 with a sentence, never the database text', async () => {
    signIn('marta', { errors: { diseno_contraparte_view: { code: '57014', message: 'canceling statement due to statement timeout' } } });
    expect(await call(D_5A)).toMatchObject({ status: 500, body: { error: 'No se pudo cargar la contraparte. Inténtalo de nuevo.' } });
    signIn('marta', { throws: ['diseno_contraparte_view'] });
    expect((await call(D_5A)).status).toBe(500);
    signIn('marta', { answers: { diseno_contraparte_view: { diseno_id: 'x' } } });
    expect((await call(D_5A)).status).toBe(500);
  });
});

describe('POST: the person a cargo chooses', () => {
  beforeEach(() => {
    world = newContrapartesWorld({ leaders: ['lucia', 'irene'] });
  });

  it('Marta chooses Lucía: the function’s answer; the view then names her', async () => {
    signIn('marta');
    const answer = await call(D_5A, 'POST', { personId: P.lucia.id.toUpperCase() });
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({ diseno_id: D_5A, contraparte_id: P.lucia.id, contraparte_name: 'Lucía Mena' });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_is_a_cargo', { p_diseno_id: D_5A });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_contraparte_choose', { p_diseno_id: D_5A, p_person_id: P.lucia.id });
    expect(world.writes).toEqual([`choose:${D_5A}`]);
    expect((await call(D_5A)).body).toMatchObject({ contraparte_name: 'Lucía Mena', must_choose: false });
  });

  it('a second choice: 409 with its sentence; nothing written again', async () => {
    signIn('marta');
    await call(D_5A, 'POST', { personId: P.lucia.id });
    const answer = await call(D_5A, 'POST', { personId: P.irene.id });
    expect(answer).toMatchObject({
      status: 409,
      body: { error: 'Ya elegiste tu contraparte. Esa elección vale para todas las promesas de este diseño.', code: 'already_chosen' },
    });
    expect(world.writes).toEqual([`choose:${D_5A}`]);
  });

  it('an assignment names the contraparte: 409 contraparte_assigned', async () => {
    world.assignments.push({ id: 'a1', school: SCHOOL_A, year: 2027, realizador: 'marta', contraparte: 'pablo', by: 'ana', ended: false });
    signIn('marta');
    expect(await call(D_5A, 'POST', { personId: P.lucia.id })).toMatchObject({
      status: 409,
      body: { error: 'Tu colegio ya te asignó una contraparte, así que no necesitas elegir.', code: 'contraparte_assigned' },
    });
  });

  it('someone who is not a candidate (herself included): 400 not_a_candidate', async () => {
    signIn('marta');
    for (const personId of [P.hugo.id, P.marta.id, NOBODY]) {
      expect(await call(D_5A, 'POST', { personId })).toMatchObject({
        status: 400,
        body: { error: 'Esa persona no está entre quienes puedes elegir. Elige a alguien de la lista.', code: 'not_a_candidate' },
      });
    }
    expect(world.writes).toEqual([]);
  });

  it('S19b and others: Sofía, Ana, Lucía, Hugo, Mario and Nora reach no act: 404, nothing written', async () => {
    for (const who of ['sofia', 'ana', 'lucia', 'hugo', 'mario', 'nora'] as Who[]) {
      signIn(who);
      expect(await call(D_5A, 'POST', { personId: P.lucia.id })).toMatchObject(NOT_FOUND);
      expect(actsCalled(session!)).toEqual([]);
    }
    expect(world.writes).toEqual([]);
  });

  it('school switched off, a diseño that does not exist, signed out: 404, no act', async () => {
    world = newContrapartesWorld({ on: [], leaders: ['lucia', 'irene'] });
    signIn('marta');
    expect(await call(D_5A, 'POST', { personId: P.lucia.id })).toMatchObject(NOT_FOUND);
    expect(actsCalled(session!)).toEqual([]);
    world = newContrapartesWorld({ leaders: ['lucia', 'irene'] });
    signIn('marta');
    expect(await call(D_NONE, 'POST', { personId: P.lucia.id })).toMatchObject(NOT_FOUND);
    expect(actsCalled(session!)).toEqual([]);
    signIn(null);
    expect(await call(D_5A, 'POST', { personId: P.lucia.id })).toMatchObject(NOT_FOUND);
  });

  it('the database refuses after the door (a race): its not_found is the one 404', async () => {
    signIn('marta', { errors: { diseno_contraparte_choose: { code: 'P0002', message: 'not_found' } } });
    expect(await call(D_5A, 'POST', { personId: P.lucia.id })).toMatchObject(NOT_FOUND);
  });

  it.each([[undefined], [{}], [{ personId: 'lucia' }], [{ personId: null }], [{ personId: 7 }], [[P.lucia.id]], ['texto']])(
    'a body that does not validate (%j): 400 with a sentence, no database call',
    async (body) => {
      signIn('marta');
      expect(await call(D_5A, 'POST', body)).toMatchObject({ status: 400, body: { error: 'Elige a una persona de la lista.' } });
      expect(session!.rpc).not.toHaveBeenCalled();
    }
  );

  it('a failed door or act: 500 with the general sentence, never the database text', async () => {
    signIn('marta', { errors: { diseno_is_a_cargo: { code: '57014', message: 'timeout' } } });
    expect(await call(D_5A, 'POST', { personId: P.lucia.id })).toMatchObject({
      status: 500,
      body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' },
    });
    expect(actsCalled(session!)).toEqual([]);
    signIn('marta', { errors: { diseno_contraparte_choose: { code: 'XX000', message: 'internal detail' } } });
    const answer = await call(D_5A, 'POST', { personId: P.lucia.id });
    expect(answer.status).toBe(500);
    expect(JSON.stringify(answer.body)).not.toContain('internal');
    signIn('marta', { throws: ['diseno_contraparte_choose'] });
    expect((await call(D_5A, 'POST', { personId: P.lucia.id })).status).toBe(500);
  });
});

describe('other methods', () => {
  it.each([['PUT'], ['PATCH'], ['DELETE']])('%s: 405 with Allow, nothing asked', async (method) => {
    signIn('marta');
    const answer = await call(D_5A, method, { personId: P.lucia.id });
    expect(answer.status).toBe(405);
    expect(answer.body).toEqual({ error: 'Método no permitido.' });
    expect(answer.headers.allow).toBe('GET, POST');
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
    expect(session!.rpc).not.toHaveBeenCalled();
  });
});
