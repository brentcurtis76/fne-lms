// @vitest-environment node
/**
 * Diseño 2027, release 3: /api/diseno/cursos/[id]/promesas (PRD 6, 8.1, 3.2, 3.3). GET: the promesas the caller may
 * read (`diseno_promesas_of`, passed through); `?formulario=1` (`diseno_promesa_form`); `?buscar=` the people who may
 * be named in a condición (`diseno_promesa_people`). POST: a new draft (`diseno_promesa_save` without a promesa id or
 * a revision), reached only after the form (the person a cargo's door); with no contraparte the equipo directivo is
 * told once. The invented people of SCENARIOS.md, in a fake world that answers as the migration does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import {
  D_5A,
  D_NONE,
  P,
  callsOf,
  newPromesasWorld,
  promesasSession,
  seedPromesa,
  writesCalled,
  type FakeSession,
  type PromesasWorld,
  type SessionOptions,
  type Who,
} from '../../lib/diseno/promesas/fakePromesas';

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

import handler from '../../../pages/api/diseno/cursos/[id]/promesas';

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };

let world: PromesasWorld;
let session: FakeSession | null;

function signIn(who: Who | null, options: SessionOptions = {}) {
  session = who ? promesasSession(world, who, options) : null;
  mocks.requireVerifiedCaller.mockResolvedValue(
    who ? { user: { id: P[who].id }, status: null, body: null } : { user: null, status: 401, body: { error: 'No autorizado' } }
  );
  mocks.createApiSupabaseClient.mockImplementation(async () => {
    if (!session) throw new Error('no session');
    return session;
  });
}

async function call(id: unknown, method = 'GET', body?: unknown, query: Record<string, unknown> = {}) {
  const { req, res } = createMocks({ method: method as any, query: { id, ...query } as any, body: body as any });
  await handler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData(), headers: res._getHeaders() };
}

let errorLog: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  world = newPromesasWorld();
  mocks.createServiceRoleClient.mockImplementation(() => {
    throw new Error('the promesa routes use no service client');
  });
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('GET: the promesas of a diseño', () => {
  it('Marta reads her drafts and her made promesas, with state and revision, asked once with her own session', async () => {
    const a = seedPromesa(world, { state: 'borrador', revision: 3 });
    const b = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia', revision: 7 });
    signIn('marta');
    const answer = await call(D_5A);
    expect(answer.status).toBe(200);
    expect(answer.headers['cache-control']).toBe('private, no-store');
    expect(answer.body.diseno_id).toBe(D_5A);
    expect(answer.body.promesas.map((p: any) => [p.promesa_id, p.state, p.revision])).toEqual([
      [a.id, 'borrador', 3],
      [b.id, 'prometida', 7],
    ]);
    expect(session!.rpc).toHaveBeenCalledTimes(1);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_promesas_of', { p_diseno_id: D_5A });
  });

  it('S29: Ana, Sofía and Nora get no draft, only what the database gives; the route adds nothing', async () => {
    seedPromesa(world, { state: 'borrador' });
    const made = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia' });
    for (const who of ['ana', 'sofia', 'nora'] as Who[]) {
      signIn(who);
      const answer = await call(D_5A);
      expect(answer.status).toBe(200);
      expect(answer.body.promesas.map((p: any) => p.promesa_id)).toEqual([made.id]);
    }
  });

  it('S29: the route passes the database’s list as it is: it neither drops nor adds a promesa', async () => {
    const raw = {
      diseno_id: D_5A,
      subject_kind: 'course',
      subject_label: '5 BASICO A',
      promesas: ['borrador', 'propuesta', 'prometida'].map((state, i) => ({
        promesa_id: `0e0e0e0e-0000-4000-8000-00000000000${i + 1}`,
        practica_key: `ev-${i}`,
        state,
        area: 'evaluacion',
        via_name: 'Evaluación',
        proceso_name: null,
        practica_name: 'Rúbricas',
        nivel_partida: 1,
        nivel_prometido: 2,
        fecha: null,
        evidencia: null,
        condiciones: [],
        realizador_name: 'Marta Ríos',
        contraparte_name: null,
        proposal_round: 0,
        revision: 1,
        made_at: null,
        plazo_vencido: false,
        necesita_contraparte: false,
        en_apoyo_de: null,
      })),
    };
    for (const who of ['ana', 'sofia', 'nora'] as Who[]) {
      signIn(who, { answers: { diseno_promesas_of: raw } });
      expect((await call(D_5A)).body).toEqual(raw);
    }
    signIn('ana', { answers: { diseno_promesas_of: { ...raw, promesas: [] } } });
    expect((await call(D_5A)).body.promesas).toEqual([]);
  });

  it('S10: Carla reads Marta’s promesa only once it is «Prometida»', async () => {
    const p = seedPromesa(world, { state: 'propuesta', round: 1, contraparte: 'lucia' });
    world.contraparte = 'lucia';
    signIn('carla');
    expect(await call(D_5A)).toMatchObject(NOT_FOUND);
    p.state = 'prometida';
    expect((await call(D_5A)).body.promesas.map((x: any) => x.promesa_id)).toEqual([p.id]);
  });

  it('Irene (collaborator) reads the drafts', async () => {
    const p = seedPromesa(world, { state: 'borrador' });
    signIn('irene');
    expect((await call(D_5A)).body.promesas.map((x: any) => x.promesa_id)).toEqual([p.id]);
  });

  const refusals: Array<[string, Who | null, string, number[]?]> = [
    ['signed out', null, D_5A],
    ['S11b: Diego (another community)', 'diego', D_5A],
    ['S11b: Hugo (school B)', 'hugo', D_5A],
    ['S11b: Mario (consultor of school B only)', 'mario', D_5A],
    ['a diseño that does not exist', 'marta', D_NONE],
    ['Marta, school A switched off', 'marta', D_5A, []],
  ];
  for (const [label, who, id, on] of refusals) {
    it(`${label}: the one 404 body`, async () => {
      if (on) world = newPromesasWorld({ on });
      seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia' });
      signIn(who);
      expect(await call(id)).toMatchObject(NOT_FOUND);
    });
  }

  it.each([['abc'], [''], ['0d0d0d0d-0000-4000-8000-00000000000Z'], [[D_5A, D_NONE]]])('a malformed id (%j): 404, nobody asked', async (id) => {
    signIn('marta');
    expect(await call(id)).toMatchObject(NOT_FOUND);
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('a failed read: 500 with a sentence, never the database text', async () => {
    signIn('marta', { errors: { diseno_promesas_of: { code: '57014', message: 'canceling statement due to statement timeout' } } });
    expect(await call(D_5A)).toMatchObject({ status: 500, body: { error: 'No se pudieron cargar las promesas. Inténtalo de nuevo.' } });
    signIn('marta', { throws: ['diseno_promesas_of'] });
    expect((await call(D_5A)).status).toBe(500);
    signIn('marta', { answers: { diseno_promesas_of: { diseno_id: 'x' } } });
    expect((await call(D_5A)).status).toBe(500);
  });
});

describe('GET ?formulario=1: what the form needs', () => {
  it('Marta: the contraparte’s status, the audience, the prácticas taken', async () => {
    const p = seedPromesa(world, { state: 'borrador', revision: 2 });
    signIn('marta');
    const answer = await call(D_5A, 'GET', undefined, { formulario: '1' });
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({
      diseno_id: D_5A,
      contraparte: { status: 'resolved', name: 'Lucía Mena' },
      audiencia: { count: 6 },
      ocupadas: [{ practica_key: p.practicaKey, promesa_id: p.id, state: 'borrador', revision: 2 }],
    });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_promesa_form', { p_diseno_id: D_5A });
    expect(callsOf(session!, 'diseno_promesas_of')).toEqual([]);
  });

  it('anyone but the person a cargo (the database answers NULL): 404', async () => {
    for (const who of ['irene', 'ana', 'sofia', 'nora', 'hugo'] as Who[]) {
      signIn(who);
      expect(await call(D_5A, 'GET', undefined, { formulario: '1' })).toMatchObject(NOT_FOUND);
    }
  });

  it('a failed read: 500 with its sentence', async () => {
    signIn('marta', { errors: { diseno_promesa_form: { code: 'XX000', message: 'x' } } });
    expect(await call(D_5A, 'GET', undefined, { formulario: '1' })).toMatchObject({
      status: 500,
      body: { error: 'No se pudo cargar lo que necesita el formulario. Inténtalo de nuevo.' },
    });
  });
});

describe('GET ?buscar=: the people who may be named in a condición', () => {
  it('Marta searches «rau»: Raúl, never an email; at most 100 characters are sent', async () => {
    signIn('marta');
    const answer = await call(D_5A, 'GET', undefined, { buscar: 'rau' });
    expect(answer).toMatchObject({ status: 200, body: { people: [{ person_id: P.raul.id, name: 'Raúl Pinto', role: 'docente' }] } });
    await call(D_5A, 'GET', undefined, { buscar: 'a'.repeat(300) });
    expect(callsOf(session!, 'diseno_promesa_people')[1]).toEqual({ p_diseno_id: D_5A, p_query: 'a'.repeat(100) });
  });

  it('a search holding a NUL character (U+0000): 400 with the list’s sentence only, before the database', async () => {
    signIn('marta');
    for (const buscar of ['ra\u0000u', '\u0000', `${'a'.repeat(99)}\u0000`]) {
      const answer = await call(D_5A, 'GET', undefined, { buscar });
      expect(answer.status).toBe(400);
      expect(answer.body).toEqual({ error: 'No se pudo cargar la lista de personas. Inténtalo de nuevo.' });
    }
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('fewer than two letters: an empty list (the database’s answer)', async () => {
    signIn('marta');
    expect((await call(D_5A, 'GET', undefined, { buscar: 'r' })).body).toEqual({ people: [] });
  });

  it('anyone but the person a cargo: 404', async () => {
    for (const who of ['irene', 'sofia', 'hugo'] as Who[]) {
      signIn(who);
      expect(await call(D_5A, 'GET', undefined, { buscar: 'rau' })).toMatchObject(NOT_FOUND);
    }
  });

  it('a failed read: 500 with its sentence', async () => {
    signIn('marta', { throws: ['diseno_promesa_people'] });
    expect(await call(D_5A, 'GET', undefined, { buscar: 'rau' })).toMatchObject({
      status: 500,
      body: { error: 'No se pudo cargar la lista de personas. Inténtalo de nuevo.' },
    });
  });
});

describe('POST: a new draft', () => {
  it('Marta creates a draft: 201 { promesa_id, revision: 1 }; no revision is sent; nobody is told (a contraparte resolves)', async () => {
    signIn('marta');
    const answer = await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-1', nivel_partida: 1 } });
    expect(answer.status).toBe(201);
    const created = [...world.promesas.values()][0];
    expect(answer.body).toEqual({ promesa_id: created.id, revision: 1 });
    expect(created.revision).toBe(1);
    expect(callsOf(session!, 'diseno_promesa_save')).toEqual([
      { p_diseno_id: D_5A, p_promesa_id: null, p_expected_state: null, p_fields: { practica_key: 'ev-1-1', nivel_partida: 1 } },
    ]);
    expect(callsOf(session!, 'diseno_contraparte_waiting')).toEqual([]);
    expect(world.writes).toEqual([`create:${created.id}`]);
  });

  it('S13: Marta with no contraparte saves a draft; the equipo directivo is told once (once per diseño)', async () => {
    world = newPromesasWorld({ contraparte: null });
    signIn('marta');
    const first = await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-1' } });
    expect(first.status).toBe(201);
    expect(callsOf(session!, 'diseno_contraparte_waiting')).toEqual([{ p_diseno_id: D_5A }]);
    expect(world.writes.filter((w) => w.startsWith('waiting:'))).toEqual([`waiting:${D_5A}:ana`, `waiting:${D_5A}:pablo`]);
    await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-2' } });
    expect(callsOf(session!, 'diseno_contraparte_waiting')).toHaveLength(2);
    expect(world.writes.filter((w) => w.startsWith('waiting:'))).toHaveLength(2);
  });

  it('a choice pending is not "no contraparte": nobody is told', async () => {
    world = newPromesasWorld({ contraparte: 'choice_pending' });
    signIn('marta');
    expect((await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-1' } })).status).toBe(201);
    expect(callsOf(session!, 'diseno_contraparte_waiting')).toEqual([]);
  });

  it('S13: a failed telling never fails the creation; it is only logged', async () => {
    world = newPromesasWorld({ contraparte: null });
    for (const options of [{ errors: { diseno_contraparte_waiting: { code: 'XX000', message: 'x' } } }, { throws: ['diseno_contraparte_waiting'] }]) {
      signIn('marta', options);
      const answer = await call(D_5A, 'POST', { fields: { practica_key: PRACTICA_FREE() } });
      expect(answer.status).toBe(201);
    }
    expect(errorLog).toHaveBeenCalledWith('[diseno-promesas] step failed', { step: 'waiting', kind: 'error' });
  });

  it('the database’s refusals become their sentences', async () => {
    signIn('marta');
    await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-1' } });
    expect(await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-1' } })).toMatchObject({
      status: 409,
      body: { error: 'Esta práctica ya tiene una promesa abierta en este diseño. Ábrela desde la pestaña «Promesas».', code: 'practica_taken' },
    });
    expect(await call(D_5A, 'POST', { fields: { practica_key: 'otra' } })).toMatchObject({
      status: 400,
      body: { error: 'Esa práctica no está en la ruta de este diseño. Elige una de la lista.', code: 'unknown_practica' },
    });
    expect(await call(D_5A, 'POST', { fields: {} })).toMatchObject({ status: 400, body: { code: 'practica_required' } });
    expect(await call(D_5A, 'POST', { fields: { practica_key: 'ev-2-1', nivel_partida: 7 } })).toMatchObject({
      status: 400,
      body: { code: 'invalid_nivel' },
    });
  });

  it('S19b and others: Sofía, Irene, Ana, Lucía, Nora, Hugo, Mario reach no write: 404, nothing written', async () => {
    for (const who of ['sofia', 'irene', 'ana', 'lucia', 'nora', 'hugo', 'mario'] as Who[]) {
      signIn(who);
      expect(await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-1' } })).toMatchObject(NOT_FOUND);
      expect(writesCalled(session!)).toEqual([]);
    }
    expect(world.writes).toEqual([]);
  });

  it('school switched off, a diseño that does not exist, signed out: 404, no write', async () => {
    world = newPromesasWorld({ on: [] });
    signIn('marta');
    expect(await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-1' } })).toMatchObject(NOT_FOUND);
    expect(writesCalled(session!)).toEqual([]);
    world = newPromesasWorld();
    signIn('marta');
    expect(await call(D_NONE, 'POST', { fields: { practica_key: 'ev-1-1' } })).toMatchObject(NOT_FOUND);
    expect(writesCalled(session!)).toEqual([]);
    signIn(null);
    expect(await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-1' } })).toMatchObject(NOT_FOUND);
  });

  it.each([[undefined], [{}], [{ fields: [] }], [{ fields: { practica_key: 'ev-1-1', expected_revision: 0 } }], [{ fields: {}, expectedRevision: 1 }], ['texto']])(
    'a body that does not validate (%j): 400 with a sentence, no database call',
    async (body) => {
      signIn('marta');
      expect(await call(D_5A, 'POST', body)).toMatchObject({
        status: 400,
        body: { error: 'No se pudieron leer los cambios de la promesa. Vuelve a cargar la página e inténtalo de nuevo.' },
      });
      expect(session!.rpc).not.toHaveBeenCalled();
    }
  );

  it('a text field holding a NUL character (U+0000): the wrong kind’s 400, before the form and the write', async () => {
    for (const key of ['practica_key', 'fecha', 'evidencia', 'en_apoyo_de']) {
      signIn('marta');
      for (const value of ['a\u0000b', 3]) {
        const answer = await call(D_5A, 'POST', { fields: { ...(key === 'practica_key' ? {} : { practica_key: 'ev-1-1' }), [key]: value } });
        expect(answer.status, key).toBe(400);
        expect(answer.body, key).toEqual({ error: 'No se pudieron leer los cambios de la promesa. Vuelve a cargar la página e inténtalo de nuevo.' });
      }
      expect(session!.rpc, key).not.toHaveBeenCalled();
    }
    expect(world.writes).toEqual([]);
  });

  it('a failed door or write: 500 with the general sentence, never the database text', async () => {
    signIn('marta', { errors: { diseno_promesa_form: { code: '57014', message: 'timeout' } } });
    expect(await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-1' } })).toMatchObject({
      status: 500,
      body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' },
    });
    expect(writesCalled(session!)).toEqual([]);
    signIn('marta', { errors: { diseno_promesa_save: { code: 'XX000', message: 'internal detail' } } });
    const answer = await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-1' } });
    expect(answer.status).toBe(500);
    expect(JSON.stringify(answer.body)).not.toContain('internal');
    signIn('marta', { answers: { diseno_promesa_save: 'no-es-un-id' } });
    expect((await call(D_5A, 'POST', { fields: { practica_key: 'ev-1-1' } })).status).toBe(500);
  });
});

describe('other methods', () => {
  it.each([['PUT'], ['PATCH'], ['DELETE']])('%s: 405 with Allow, nothing asked', async (method) => {
    signIn('marta');
    const answer = await call(D_5A, method, { fields: {} });
    expect(answer.status).toBe(405);
    expect(answer.body).toEqual({ error: 'Método no permitido.' });
    expect(answer.headers.allow).toBe('GET, POST');
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
    expect(session!.rpc).not.toHaveBeenCalled();
  });
});

let free = 0;
function PRACTICA_FREE(): string {
  free += 1;
  return ['ev-1-1', 'ev-1-2', 'ev-2-1'][(free - 1) % 3];
}
