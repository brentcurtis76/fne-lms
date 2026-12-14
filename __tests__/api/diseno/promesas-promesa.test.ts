// @vitest-environment node
/**
 * Diseño 2027, release 3: /api/diseno/promesas/[id] (GET the view, PUT the save) and /api/diseno/promesas/[id]/acto
 * (POST one act of release 3; release 4's acts are taken by the route and refused by a release-3 database). PRD 6, 8.1, 8.2, 8.4 (revoke), 3.2, 3.3; scenarios S10, S12, S12b, S13, S15a, S19b,
 * S29, S30's server half. The invented people of SCENARIOS.md, in a fake world that answers as the migration does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import { TRANSITIONS } from '../../../lib/diseno/shared';
import { PROMESA_ROUTE_ACTS_R4 } from '../../../lib/diseno/promesas/requests';
import {
  D_5A,
  P,
  PR_NONE,
  callsOf,
  newPromesasWorld,
  promesasSession,
  seedPromesa,
  writesCalled,
  type FakePromesa,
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

import promesaHandler from '../../../pages/api/diseno/promesas/[id]';
import actoHandler from '../../../pages/api/diseno/promesas/[id]/acto';

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };
const STALE = 'Alguien cambió esta promesa mientras la tenías abierta. Vuelve a cargarla para ver lo último y repite lo que querías hacer.';
const REVISION_REQUIRED = 'Falta saber qué versión de la promesa tienes a la vista. Vuelve a cargar la página e inténtalo de nuevo.';
const ACT_BODY = 'No se pudo leer lo que quieres hacer con esta promesa. Vuelve a cargar la página e inténtalo de nuevo.';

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

async function run(handler: typeof promesaHandler, id: unknown, method: string, body?: unknown) {
  const { req, res } = createMocks({ method: method as any, query: { id } as any, body: body as any });
  await handler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData(), headers: res._getHeaders() };
}

const view = (id: unknown) => run(promesaHandler, id, 'GET');
const save = (id: unknown, body: unknown) => run(promesaHandler, id, 'PUT', body);
const act = (id: unknown, body: unknown) => run(actoHandler, id, 'POST', body);

/** The body of an act, built from what the screen read (the view's state, round, terms and revision). */
function actBody(p: FakePromesa, name: string, extra: Record<string, unknown> = {}) {
  return { act: name, expectedState: p.state, expectedRound: p.round, expectedTermsId: p.termsId, expectedRevision: p.revision, ...extra };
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

describe('GET /api/diseno/promesas/[id]: the view', () => {
  it('Marta: the realizador’s view and offers, as the database gives them, asked once with her own session', async () => {
    const p = seedPromesa(world);
    signIn('marta');
    const answer = await view(p.id.toUpperCase());
    expect(answer.status).toBe(200);
    expect(answer.headers['cache-control']).toBe('private, no-store');
    expect(answer.body).toMatchObject({
      promesa_id: p.id,
      state: 'borrador',
      revision: 1,
      terms_id: p.termsId,
      caller: { is_realizador: true, is_contraparte: false, is_provider: false },
      puede: [{ act: 'proponer' }, { act: 'eliminar' }, { act: 'editar' }],
      proponer_bloqueado: null,
    });
    expect(session!.rpc).toHaveBeenCalledTimes(1);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_promesa_view', { p_promesa_id: p.id });
  });

  it('Lucía (contraparte) and Raúl (provider) get their views; Irene (collaborator) a reader’s view with no offer', async () => {
    const p = seedPromesa(world, { state: 'propuesta', round: 1, contraparte: 'lucia', condiciones: [{ provider: 'raul' }] });
    signIn('lucia');
    expect((await view(p.id)).body).toMatchObject({
      caller: { is_realizador: false, is_contraparte: true, is_provider: false },
      puede: [{ act: 'aceptar' }, { act: 'devolver' }],
    });
    signIn('raul');
    expect((await view(p.id)).body).toMatchObject({
      caller: { is_provider: true },
      puede: [{ act: 'cuenta_conmigo', condicion_id: p.condiciones[0].id }, { act: 'no_puedo', condicion_id: p.condiciones[0].id }],
    });
    signIn('irene');
    expect((await view(p.id)).body).toMatchObject({ caller: { is_realizador: false, is_contraparte: false, is_provider: false }, puede: [] });
  });

  it('S29: Ana, Sofía and Nora cannot read a draft or a proposal by its address; from «Prometida» they read it', async () => {
    const p = seedPromesa(world, { state: 'borrador' });
    for (const state of ['borrador', 'propuesta', 'devuelta']) {
      p.state = state;
      p.contraparte = state === 'borrador' ? null : 'lucia';
      for (const who of ['ana', 'sofia', 'nora'] as Who[]) {
        signIn(who);
        expect(await view(p.id)).toMatchObject(NOT_FOUND);
      }
    }
    p.state = 'prometida';
    for (const who of ['ana', 'sofia', 'nora'] as Who[]) {
      signIn(who);
      expect((await view(p.id)).body).toMatchObject({ state: 'prometida', puede: [], caller: { is_realizador: false } });
    }
  });

  it('S29 exception: Ana named in a condición reads it from «Propuesta»', async () => {
    const p = seedPromesa(world, { state: 'propuesta', round: 1, contraparte: 'lucia', condiciones: [{ provider: 'ana' }] });
    signIn('ana');
    expect((await view(p.id)).status).toBe(200);
  });

  const refusals: Array<[string, Who | null, boolean, number[]?]> = [
    ['signed out', null, true],
    ['S11b: Diego', 'diego', true],
    ['S11b: Hugo', 'hugo', true],
    ['S11b: Mario', 'mario', true],
    ['a promesa that does not exist', 'marta', false],
    ['Marta, school A switched off', 'marta', true, []],
  ];
  for (const [label, who, exists, on] of refusals) {
    it(`${label}: the one 404 body`, async () => {
      if (on) world = newPromesasWorld({ on });
      const p = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia' });
      signIn(who);
      expect(await view(exists ? p.id : PR_NONE)).toMatchObject(NOT_FOUND);
    });
  }

  it.each([['abc'], [''], [[PR_NONE, PR_NONE]]])('a malformed id (%j): 404, nobody asked', async (id) => {
    signIn('marta');
    expect(await view(id)).toMatchObject(NOT_FOUND);
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
  });

  it('a failed read: 500 with its sentence', async () => {
    const p = seedPromesa(world);
    signIn('marta', { errors: { diseno_promesa_view: { code: '57014', message: 'timeout' } } });
    expect(await view(p.id)).toMatchObject({ status: 500, body: { error: 'No se pudo cargar la promesa. Inténtalo de nuevo.' } });
    signIn('marta', { answers: { diseno_promesa_view: { promesa_id: p.id } } });
    expect((await view(p.id)).status).toBe(500);
  });
});

describe('PUT /api/diseno/promesas/[id]: the save', () => {
  it('Marta saves her draft with the revision she read: the next revision; the database got expected_revision', async () => {
    const p = seedPromesa(world, { revision: 4 });
    signIn('marta');
    const answer = await save(p.id, { expectedState: 'borrador', expectedRevision: 4, fields: { evidencia: 'Otra evidencia.' } });
    expect(answer).toMatchObject({ status: 200, body: { promesa_id: p.id, revision: 5 } });
    expect(p.revision).toBe(5);
    expect(callsOf(session!, 'diseno_promesa_save')).toEqual([
      { p_diseno_id: D_5A, p_promesa_id: p.id, p_expected_state: 'borrador', p_fields: { evidencia: 'Otra evidencia.', expected_revision: 4 } },
    ]);
    expect(callsOf(session!, 'diseno_contraparte_waiting')).toEqual([]);
  });

  it('stale: someone saved meanwhile: 409 with its sentence, nothing written', async () => {
    const p = seedPromesa(world, { revision: 4 });
    signIn('marta');
    expect(await save(p.id, { expectedState: 'borrador', expectedRevision: 3, fields: { evidencia: 'x' } })).toMatchObject({
      status: 409,
      body: { error: STALE, code: 'stale' },
    });
    expect(await save(p.id, { expectedState: 'devuelta', expectedRevision: 4, fields: {} })).toMatchObject({ status: 409, body: { code: 'stale' } });
    expect(p.revision).toBe(4);
    expect(world.writes).toEqual([]);
  });

  it('a missing expectedRevision or expectedState: 400, no database call', async () => {
    const p = seedPromesa(world);
    signIn('marta');
    for (const body of [{ expectedState: 'borrador', fields: {} }, { expectedRevision: 1, fields: {} }, { expectedState: 'borrador', expectedRevision: null, fields: {} }]) {
      expect(await save(p.id, body)).toMatchObject({ status: 400, body: { error: REVISION_REQUIRED } });
    }
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('a body of another form: 400 with its sentence, no database call', async () => {
    const p = seedPromesa(world);
    signIn('marta');
    for (const body of ['x', [], { expectedState: 'borrador', expectedRevision: 1 }, { expectedState: 'borrador', expectedRevision: 1, fields: { state: 'prometida' } }]) {
      expect(await save(p.id, body)).toMatchObject({
        status: 400,
        body: { error: 'No se pudieron leer los cambios de la promesa. Vuelve a cargar la página e inténtalo de nuevo.' },
      });
    }
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('a text field holding a NUL character (U+0000): the wrong kind’s 400, before the view and the write', async () => {
    const p = seedPromesa(world);
    signIn('marta');
    for (const key of ['practica_key', 'fecha', 'evidencia', 'en_apoyo_de']) {
      for (const value of ['a\u0000b', 3]) {
        const answer = await save(p.id, { expectedState: 'borrador', expectedRevision: 1, fields: { [key]: value } });
        expect(answer.status, key).toBe(400);
        expect(answer.body, key).toEqual({ error: 'No se pudieron leer los cambios de la promesa. Vuelve a cargar la página e inténtalo de nuevo.' });
      }
    }
    expect(session!.rpc).not.toHaveBeenCalled();
    expect(p.revision).toBe(1);
    expect(world.writes).toEqual([]);
  });

  it('a returned promesa is saved too; a made one is not (the database refuses: 409)', async () => {
    const back = seedPromesa(world, { state: 'devuelta', round: 1, contraparte: 'lucia', revision: 6 });
    signIn('marta');
    expect(await save(back.id, { expectedState: 'devuelta', expectedRevision: 6, fields: { fecha: '2027-10-31' } })).toMatchObject({
      status: 200,
      body: { revision: 7 },
    });
    const made = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia', revision: 2 });
    expect(await save(made.id, { expectedState: 'prometida', expectedRevision: 2, fields: {} })).toMatchObject({
      status: 409,
      body: { code: 'invalid_transition' },
    });
  });

  it('S8 and S19b: Irene (collaborator), Sofía, Ana, Nora, Lucía: 404, no write called', async () => {
    const draft = seedPromesa(world);
    const made = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia' });
    for (const p of [draft, made]) {
      for (const who of ['irene', 'sofia', 'ana', 'nora', 'lucia', 'hugo', 'diego'] as Who[]) {
        signIn(who);
        expect(await save(p.id, { expectedState: p.state, expectedRevision: p.revision, fields: { evidencia: 'x' } })).toMatchObject(NOT_FOUND);
        expect(writesCalled(session!)).toEqual([]);
      }
    }
    expect(world.writes).toEqual([]);
  });

  it('S13: Marta with no contraparte saves; the equipo directivo is told once; a failure there never fails the save', async () => {
    world = newPromesasWorld({ contraparte: null });
    const p = seedPromesa(world, { revision: 1 });
    signIn('marta');
    expect(await save(p.id, { expectedState: 'borrador', expectedRevision: 1, fields: { evidencia: 'a' } })).toMatchObject({ status: 200 });
    expect(callsOf(session!, 'diseno_contraparte_waiting')).toEqual([{ p_diseno_id: D_5A }]);
    expect(world.writes.filter((w) => w.startsWith('waiting:'))).toEqual([`waiting:${D_5A}:ana`, `waiting:${D_5A}:pablo`]);
    signIn('marta', { errors: { diseno_contraparte_waiting: { code: 'XX000', message: 'x' } } });
    expect(await save(p.id, { expectedState: 'borrador', expectedRevision: 2, fields: { evidencia: 'b' } })).toMatchObject({
      status: 200,
      body: { revision: 3 },
    });
    expect(errorLog).toHaveBeenCalledWith('[diseno-promesas] step failed', { step: 'waiting', kind: 'error' });
  });

  it('switched off, a promesa that does not exist, a deleted one, signed out: 404, no write', async () => {
    const p = seedPromesa(world);
    world.on.clear();
    signIn('marta');
    expect(await save(p.id, { expectedState: 'borrador', expectedRevision: 1, fields: {} })).toMatchObject(NOT_FOUND);
    expect(writesCalled(session!)).toEqual([]);
    world.on.add(501);
    expect(await save(PR_NONE, { expectedState: 'borrador', expectedRevision: 1, fields: {} })).toMatchObject(NOT_FOUND);
    p.deleted = true;
    expect(await save(p.id, { expectedState: 'borrador', expectedRevision: 1, fields: {} })).toMatchObject(NOT_FOUND);
    expect(writesCalled(session!)).toEqual([]);
    signIn(null);
    expect(await save(p.id, { expectedState: 'borrador', expectedRevision: 1, fields: {} })).toMatchObject(NOT_FOUND);
  });

  it('the database’s refusals of a field become their sentences', async () => {
    const p = seedPromesa(world, { revision: 1 });
    signIn('marta');
    expect(await save(p.id, { expectedState: 'borrador', expectedRevision: 1, fields: { fecha: '2026-01-01' } })).toMatchObject({
      status: 400,
      body: { error: 'Indica una fecha dentro del año de este diseño.', code: 'invalid_fecha' },
    });
    expect(await save(p.id, { expectedState: 'borrador', expectedRevision: 1, fields: { condiciones: [{ texto: 'x', provider_id: P.hugo.id }] } })).toMatchObject({
      status: 400,
      body: { code: 'provider_not_eligible' },
    });
    expect(await save(p.id, { expectedState: 'borrador', expectedRevision: 1, fields: { practica_key: 'ev-2-1' } })).toMatchObject({
      status: 400,
      body: { code: 'practica_frozen' },
    });
  });
});

describe('POST /api/diseno/promesas/[id]/acto: the acts', () => {
  it('S12: Lucía accepts while Raúl has not answered: «Propuesta»; Raúl answers «Cuenta conmigo»: «Prometida»', async () => {
    const p = seedPromesa(world, { state: 'propuesta', round: 1, contraparte: 'lucia', revision: 3, condiciones: [{ provider: 'raul' }, { provider: 'elena' }] });
    p.condiciones[1].answer = 'cuenta_conmigo';
    signIn('lucia');
    const accepted = await act(p.id, actBody(p, 'aceptar', { comment: 'De acuerdo.' }));
    expect(accepted).toMatchObject({ status: 200, body: { promesa_id: p.id, state: 'propuesta', proposal_round: 1, revision: 4, deleted: false } });
    expect(callsOf(session!, 'diseno_promesa_act')).toEqual([
      {
        p_promesa_id: p.id,
        p_act: 'aceptar',
        p_expected_state: 'propuesta',
        p_expected_round: 1,
        p_expected_terms_id: p.termsId,
        p_payload: { expected_revision: 3, comment: 'De acuerdo.' },
      },
    ]);
    signIn('raul');
    const yes = await act(p.id, actBody(p, 'cuenta_conmigo', { condicionId: p.condiciones[0].id }));
    expect(yes).toMatchObject({ status: 200, body: { state: 'prometida', revision: 5 } });
  });

  it('S12b: Lucía returns it; Marta edits one condición and sends it again: Lucía answers again, Raúl is not asked again, Elena is', async () => {
    const p = seedPromesa(world, {
      state: 'propuesta',
      round: 1,
      contraparte: 'lucia',
      condiciones: [{ provider: 'raul' }, { provider: 'elena' }],
    });
    signIn('raul');
    expect((await act(p.id, actBody(p, 'cuenta_conmigo', { condicionId: p.condiciones[0].id }))).status).toBe(200);
    signIn('elena');
    expect((await act(p.id, actBody(p, 'cuenta_conmigo', { condicionId: p.condiciones[1].id }))).status).toBe(200);
    signIn('lucia');
    expect(await act(p.id, actBody(p, 'devolver'))).toMatchObject({
      status: 400,
      body: { error: 'Escribe un comentario: ayuda a ajustar la promesa.', code: 'comment_required' },
    });
    expect(await act(p.id, actBody(p, 'devolver', { comment: 'Precisa la condición de Elena.' }))).toMatchObject({
      status: 200,
      body: { state: 'devuelta' },
    });
    signIn('marta');
    const [raul, elena] = p.condiciones;
    expect(
      (
        await save(p.id, {
          expectedState: 'devuelta',
          expectedRevision: p.revision,
          fields: {
            condiciones: [
              { condicion_key: raul.key, texto: raul.texto, provider_id: P.raul.id },
              { condicion_key: elena.key, texto: 'Dos horas al mes de la UTP.', provider_id: P.elena.id },
            ],
          },
        })
      ).status
    ).toBe(200);
    world.writes.length = 0;
    expect(await act(p.id, actBody(p, 'proponer'))).toMatchObject({ status: 200, body: { state: 'propuesta', proposal_round: 2 } });
    expect(world.writes).toEqual([`propose:${p.id}:2`, 'ask:elena:2']);
    signIn('lucia');
    expect((await view(p.id)).body.puede).toEqual([{ act: 'aceptar' }, { act: 'devolver' }]);
  });

  it('S13: Marta saves but cannot propose without a contraparte: 409 with the sentence; the draft is kept', async () => {
    world = newPromesasWorld({ contraparte: null });
    const p = seedPromesa(world, { revision: 2 });
    signIn('marta');
    expect((await view(p.id)).body).toMatchObject({ proponer_bloqueado: 'no_contraparte', puede: [{ act: 'eliminar' }, { act: 'editar' }] });
    expect(await act(p.id, actBody(p, 'proponer'))).toMatchObject({
      status: 409,
      body: {
        error:
          'Tu colegio aún no te ha asignado una contraparte, o aún no la eliges. Tu borrador queda guardado; podrás proponer la promesa cuando tengas contraparte.',
        code: 'no_contraparte',
      },
    });
    expect(p.state).toBe('borrador');
    world.contraparte = 'lucia';
    expect(await act(p.id, actBody(p, 'proponer'))).toMatchObject({ status: 200, body: { state: 'propuesta' } });
  });

  it('proponer without expectedRevision: 400, no database call', async () => {
    const p = seedPromesa(world);
    signIn('marta');
    const { expectedRevision: _omit, ...body } = actBody(p, 'proponer');
    expect(await act(p.id, body)).toMatchObject({ status: 400, body: { error: REVISION_REQUIRED } });
    expect(await act(p.id, { ...body, expectedRevision: null })).toMatchObject({ status: 400, body: { error: REVISION_REQUIRED } });
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('stale: an act on what someone changed meanwhile: 409 with its sentence', async () => {
    const p = seedPromesa(world, { revision: 5 });
    signIn('marta');
    expect(await act(p.id, actBody(p, 'proponer', { expectedRevision: 4 }))).toMatchObject({ status: 409, body: { error: STALE, code: 'stale' } });
    expect(await act(p.id, actBody(p, 'eliminar', { expectedRevision: undefined, expectedRound: 3 }))).toMatchObject({ status: 409, body: { code: 'stale' } });
    expect(p.state).toBe('borrador');
    expect(p.deleted).toBe(false);
  });

  it('S15a: Marta revokes a «Prometida» promesa, with her reason; without one: 400', async () => {
    const p = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia', condiciones: [{ provider: 'raul', answer: 'cuenta_conmigo' }] });
    signIn('marta');
    expect(await act(p.id, actBody(p, 'revocar'))).toMatchObject({ status: 400, body: { error: 'Escribe por qué revocas la promesa.' } });
    expect(await act(p.id, actBody(p, 'revocar', { reason: 'Cambio de curso en junio.' }))).toMatchObject({
      status: 200,
      body: { state: 'revocada' },
    });
    expect(callsOf(session!, 'diseno_promesa_act')[0].p_payload).toEqual({ expected_revision: 1, reason: 'Cambio de curso en junio.' });
  });

  it('withdraw, delete, no puedo: what the database answered', async () => {
    const a = seedPromesa(world, { state: 'propuesta', round: 1, contraparte: 'lucia', condiciones: [{ provider: 'raul' }] });
    signIn('raul');
    expect(await act(a.id, actBody(a, 'no_puedo', { condicionId: a.condiciones[0].id }))).toMatchObject({
      status: 400,
      body: { code: 'comment_required' },
    });
    expect(await act(a.id, actBody(a, 'no_puedo', { condicionId: a.condiciones[0].id, comment: 'Ese mes no puedo.' }))).toMatchObject({
      status: 200,
      body: { state: 'devuelta' },
    });
    signIn('marta');
    expect(await act(a.id, actBody(a, 'retirar'))).toMatchObject({ status: 200, body: { state: 'borrador' } });
    expect(await act(a.id, actBody(a, 'eliminar'))).toMatchObject({ status: 200, body: { deleted: true } });
  });

  it('S30, server half: an act the database refuses for this person or state is its 409; the route decides nothing', async () => {
    const p = seedPromesa(world, { state: 'propuesta', round: 1, contraparte: 'lucia', condiciones: [{ provider: 'raul' }] });
    signIn('marta');
    expect(await act(p.id, actBody(p, 'aceptar'))).toMatchObject({ status: 409, body: { code: 'invalid_transition' } });
    expect(callsOf(session!, 'diseno_promesa_act')).toHaveLength(1);
    signIn('lucia');
    expect(await act(p.id, actBody(p, 'revocar', { reason: 'x' }))).toMatchObject({ status: 409, body: { code: 'invalid_transition' } });
    expect((await act(p.id, actBody(p, 'aceptar'))).status).toBe(200);
    expect(await act(p.id, actBody(p, 'aceptar'))).toMatchObject({
      status: 409,
      body: { error: 'Ya aceptaste esta propuesta; no hace falta aceptarla de nuevo.', code: 'already_accepted' },
    });
  });

  it('editar, a system act or an unknown act: 404, no database call', async () => {
    const p = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia' });
    signIn('marta');
    for (const name of ['editar', 'cambio_contraparte', 'cambio_a_cargo', 'borrar', 'reconocer', '', undefined]) {
      expect(await act(p.id, actBody(p, name as string))).toMatchObject(NOT_FOUND);
    }
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('release 4 (R4 contract, section 3): the route takes its acts and leaves the refusal to the database', async () => {
    const release4 = [...new Set(TRANSITIONS.filter((t) => t.release === 4 && t.actorKind !== 'system').map((t) => t.act))];
    const p = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia' });
    signIn('marta');
    // Without its keys and without expectedRevision: the body's 400 (or the revision's) where the act needs a key;
    // an act that needs none reaches the database, and this release-3 world refuses it (409). Never a 404, never a 500.
    const needsNothing = ['aceptar_renegociacion', 'retirar_renegociacion', 'aceptar_reparacion'];
    for (const name of release4) {
      const answer = await act(p.id, actBody(p, name, { expectedRevision: undefined }));
      if (needsNothing.includes(name)) expect(answer, name).toMatchObject({ status: 409, body: { code: 'invalid_transition' } });
      else expect(answer.status, name).toBe(400);
    }
    // With its keys it reaches the database; a database of release 3 refuses it (409), and the act's sentence is sent.
    expect(await act(p.id, actBody(p, 'avance', { texto: 'Primera sesión hecha.' }))).toMatchObject({
      status: 409,
      body: { code: 'invalid_transition' },
    });
    expect(await act(p.id, actBody(p, 'avance', { texto: 'x', hito_key: PR_NONE }))).toMatchObject({ status: 400 });
    const nulAvance = await act(p.id, actBody(p, 'avance', { texto: 'a\u0000b' }));
    expect(nulAvance.status).toBe(400);
    expect(nulAvance.body).toEqual({ error: ACT_BODY });
    expect(await act(p.id, actBody(p, 'renegociar', { expectedRevision: undefined, reason: 'x' }))).toMatchObject({
      status: 400,
      body: { error: 'Falta saber qué versión de la promesa tienes a la vista. Vuelve a cargar la página e inténtalo de nuevo.' },
    });
    expect(await act(p.id, actBody(p, 'abrir_reclamo', {}))).toMatchObject({
      status: 400,
      body: { code: 'texto_required' },
    });
    expect(world.writes).toEqual([]);
  });

  it('release 4: every act with a valid body reaches the database with exactly its arguments, and its answer is sent (200)', async () => {
    const p = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia' });
    const KEY = '08080808-0000-4000-8000-000000000001';
    const OTHER = '0a0a0a0a-0000-4000-8000-0000000000AA';
    const LINK = { url: 'https://example.org/evidencia', label: 'Fotos del taller' };
    const terms = {
      nivel_prometido: 3,
      fecha: '2027-11-30',
      evidencia: 'Las rúbricas que escribieron los cursos.',
      condiciones: [{ condicion_key: null, texto: 'Una hora de consejo al mes.', provider_id: P.raul.id }],
      hitos: [{ hito_key: KEY, nombre: 'Primer taller', mes_inicio: '2027-04-01', fecha_fin: '2027-05-31', evidencia: 'Las rúbricas.' }],
    };
    // [the body's own keys, the p_payload expected (without expected_revision)]
    const cases: Record<string, [Record<string, unknown>, Record<string, unknown>]> = {
      renegociar: [{ reason: 'Necesito otra fecha.', ...terms }, { reason: 'Necesito otra fecha.', ...terms }],
      aceptar_renegociacion: [{ comment: 'De acuerdo.' }, { comment: 'De acuerdo.' }],
      rechazar_renegociacion: [{ comment: 'Prefiero la fecha anterior.' }, { comment: 'Prefiero la fecha anterior.' }],
      retirar_renegociacion: [{}, {}],
      avance: [{ texto: 'Primera sesión hecha.', links: [LINK], hitoKey: KEY }, { texto: 'Primera sesión hecha.', links: [LINK], hito_key: KEY }],
      declarar_hito: [
        { hitoKey: KEY, note: 'Hicimos el taller.', links: [{ url: LINK.url }], peopleNamed: 'El equipo de quinto.' },
        { hito_key: KEY, note: 'Hicimos el taller.', links: [{ url: LINK.url }], people_named: 'El equipo de quinto.' },
      ],
      alerta_condicion: [{ condicionId: OTHER, comment: 'Aún no hay hora de consejo.' }, { condicion_id: OTHER.toLowerCase(), comment: 'Aún no hay hora de consejo.' }],
      dicha_ante_claustro: [{ fecha: '2027-04-15' }, { fecha: '2027-04-15' }],
      hito_satisfaccion: [{ hitoKey: KEY, reconocimiento: 'Muy buen taller.' }, { hito_key: KEY, reconocimiento: 'Muy buen taller.' }],
      hito_devolver: [{ hitoKey: KEY, comment: 'Falta la evidencia.' }, { hito_key: KEY, comment: 'Falta la evidencia.' }],
      responder_avance: [{ avanceId: OTHER, comment: 'Gracias por contarlo.' }, { avance_id: OTHER.toLowerCase(), comment: 'Gracias por contarlo.' }],
      responder_alerta: [{ condicionId: OTHER, resuelta: true }, { condicion_id: OTHER.toLowerCase(), resuelta: true }],
      declarar_cumplimiento: [
        { nivelAlcanzado: 3, evidenceLinks: [LINK], materialLegado: [LINK], queFunciono: 'a', queNoFunciono: 'b', queRecomiendo: 'c' },
        { nivel_alcanzado: 3, evidence_links: [LINK], material_legado: [LINK], que_funciono: 'a', que_no_funciono: 'b', que_recomiendo: 'c' },
      ],
      abrir_reclamo: [{ texto: 'Esperaba el taller en mayo.' }, { texto: 'Esperaba el taller en mayo.' }],
      declarar_satisfaccion: [{ reconocimiento: 'Se cumplió.' }, { reconocimiento: 'Se cumplió.' }],
      proponer_reparacion: [{ texto: 'Haré el taller en junio.', nuevaPromesaFollows: false }, { texto: 'Haré el taller en junio.', nueva_promesa_follows: false }],
      aceptar_reparacion: [{}, {}],
      devolver_reparacion: [{ comment: 'Junio es tarde.' }, { comment: 'Junio es tarde.' }],
      nueva_promesa: [{}, {}],
    };
    expect(Object.keys(cases).sort()).toEqual([...PROMESA_ROUTE_ACTS_R4].sort());
    const answer = { promesa_id: p.id, state: 'prometida', proposal_round: 1, terms_id: p.termsId, revision: p.revision + 1, deleted: false, nueva_promesa_id: null };
    for (const [name, [own, payload]] of Object.entries(cases)) {
      signIn('marta', { answers: { diseno_promesa_act: answer } });
      const sent = await act(p.id, actBody(p, name, own));
      expect(sent, name).toEqual({ status: 200, body: { ...answer }, headers: expect.anything() });
      expect(callsOf(session!, 'diseno_promesa_act'), name).toEqual([
        {
          p_promesa_id: p.id,
          p_act: name,
          p_expected_state: 'prometida',
          p_expected_round: 1,
          p_expected_terms_id: p.termsId,
          p_payload: { ...payload, expected_revision: p.revision },
        },
      ]);
    }
  });

  it('release 4, row 25: a person with no part gets the 404 unless the view offers that very act', async () => {
    const p = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia' });
    signIn('irene');
    expect(await act(p.id, actBody(p, 'nueva_promesa'))).toMatchObject(NOT_FOUND);
    expect(writesCalled(session!)).toEqual([]);
  });

  it('release 4, row 25, the positive case: no part at all, but the view offers nueva_promesa: the act is sent on', async () => {
    const p = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia' });
    signIn('irene');
    const own = (await session!.rpc('diseno_promesa_view', { p_promesa_id: p.id })).data as Record<string, unknown>;
    expect(own.caller).toEqual({ is_realizador: false, is_contraparte: false, is_provider: false });
    const NEW_ID = '0e0e0e0e-0000-4000-8000-000000000077';
    const answer = { promesa_id: p.id, state: 'prometida', proposal_round: 1, terms_id: p.termsId, revision: p.revision + 1, deleted: false, nueva_promesa_id: NEW_ID };
    signIn('irene', { answers: { diseno_promesa_view: { ...own, puede: [{ act: 'nueva_promesa' }] }, diseno_promesa_act: answer } });
    expect(await act(p.id, actBody(p, 'nueva_promesa'))).toMatchObject({ status: 200, body: { promesa_id: p.id, nueva_promesa_id: NEW_ID } });
    expect(callsOf(session!, 'diseno_promesa_act')).toEqual([
      {
        p_promesa_id: p.id,
        p_act: 'nueva_promesa',
        p_expected_state: 'prometida',
        p_expected_round: 1,
        p_expected_terms_id: p.termsId,
        p_payload: { expected_revision: p.revision },
      },
    ]);
    // The same view offering another act lets nothing through.
    signIn('irene', { answers: { diseno_promesa_view: { ...own, puede: [{ act: 'avance' }] }, diseno_promesa_act: answer } });
    expect(await act(p.id, actBody(p, 'nueva_promesa'))).toMatchObject(NOT_FOUND);
    expect(writesCalled(session!)).toEqual([]);
  });

  it('S19b: Sofía has no act that writes: 404 for every act, nothing that writes is called', async () => {
    const draft = seedPromesa(world);
    const proposed = seedPromesa(world, { state: 'propuesta', round: 1, contraparte: 'lucia', condiciones: [{ provider: 'raul' }] });
    const made = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia' });
    signIn('sofia');
    for (const p of [draft, proposed, made]) {
      for (const name of ['proponer', 'eliminar', 'aceptar', 'devolver', 'cuenta_conmigo', 'no_puedo', 'retirar', 'revocar']) {
        const extra = { comment: 'x', reason: 'x', condicionId: p.condiciones[0]?.id ?? PR_NONE };
        const keys: Record<string, string[]> = {
          proponer: [],
          eliminar: [],
          aceptar: ['comment'],
          devolver: ['comment'],
          cuenta_conmigo: ['condicionId'],
          no_puedo: ['condicionId', 'comment'],
          retirar: ['comment'],
          revocar: ['reason'],
        };
        const own = Object.fromEntries(keys[name].map((k) => [k, (extra as Record<string, string>)[k]]));
        expect(await act(p.id, actBody(p, name, own))).toMatchObject(NOT_FOUND);
      }
    }
    expect(writesCalled(session!)).toEqual([]);
    expect(world.writes).toEqual([]);
  });

  it('Irene (collaborator), Ana, Nora and Carla (audience) reach no act either', async () => {
    const draft = seedPromesa(world);
    const made = seedPromesa(world, { state: 'prometida', round: 1, contraparte: 'lucia' });
    for (const who of ['irene', 'ana', 'nora', 'carla', 'diego', 'hugo'] as Who[]) {
      signIn(who);
      expect(await act(draft.id, actBody(draft, 'proponer'))).toMatchObject(NOT_FOUND);
      expect(await act(made.id, actBody(made, 'revocar', { reason: 'x' }))).toMatchObject(NOT_FOUND);
      expect(writesCalled(session!)).toEqual([]);
    }
  });

  it('switched off, a promesa that does not exist, a malformed id, signed out: 404, no write', async () => {
    const p = seedPromesa(world);
    world.on.clear();
    signIn('marta');
    expect(await act(p.id, actBody(p, 'eliminar'))).toMatchObject(NOT_FOUND);
    world.on.add(501);
    expect(await act(PR_NONE, actBody(p, 'eliminar'))).toMatchObject(NOT_FOUND);
    expect(writesCalled(session!)).toEqual([]);
    expect(await act('abc', actBody(p, 'eliminar'))).toMatchObject(NOT_FOUND);
    signIn(null);
    expect(await act(p.id, actBody(p, 'eliminar'))).toMatchObject(NOT_FOUND);
    expect(p.deleted).toBe(false);
  });

  it('a body of another form: 400 with its sentence, no database call', async () => {
    const p = seedPromesa(world, { state: 'propuesta', round: 1, contraparte: 'lucia', condiciones: [{ provider: 'raul' }] });
    signIn('lucia');
    for (const body of [
      'aceptar',
      [actBody(p, 'aceptar')],
      { ...actBody(p, 'aceptar'), reason: 'x' },
      { ...actBody(p, 'aceptar'), expectedTermsId: undefined },
      { ...actBody(p, 'aceptar'), expectedState: 'aceptada' },
      { ...actBody(p, 'aceptar'), comment: 3 },
    ]) {
      expect(await act(p.id, body)).toMatchObject({ status: 400, body: { error: ACT_BODY } });
    }
    const nulComment = await act(p.id, { ...actBody(p, 'aceptar'), comment: 'a\u0000b' });
    expect(nulComment.status).toBe(400);
    expect(nulComment.body).toEqual({ error: ACT_BODY });
    expect(await act(p.id, actBody(p, 'aceptar', { expectedRevision: 'x' }))).toMatchObject({ status: 400, body: { error: REVISION_REQUIRED } });
    signIn('raul');
    expect(await act(p.id, actBody(p, 'cuenta_conmigo'))).toMatchObject({ status: 400, body: { error: 'Indica a qué condición respondes.' } });
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('a failed door or act: 500 with the general sentence, never the database text', async () => {
    const p = seedPromesa(world);
    signIn('marta', { errors: { diseno_promesa_view: { code: '57014', message: 'timeout' } } });
    expect(await act(p.id, actBody(p, 'eliminar'))).toMatchObject({ status: 500, body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' } });
    expect(writesCalled(session!)).toEqual([]);
    signIn('marta', { errors: { diseno_promesa_act: { code: 'XX000', message: 'internal detail' } } });
    const answer = await act(p.id, actBody(p, 'eliminar'));
    expect(answer.status).toBe(500);
    expect(JSON.stringify(answer.body)).not.toContain('internal');
    signIn('marta', { throws: ['diseno_promesa_act'] });
    expect((await act(p.id, actBody(p, 'eliminar'))).status).toBe(500);
    signIn('marta', { answers: { diseno_promesa_act: { promesa_id: p.id } } });
    expect((await act(p.id, actBody(p, 'eliminar'))).status).toBe(500);
  });
});

describe('other methods', () => {
  it.each([['POST'], ['PATCH'], ['DELETE']])('/promesas/[id] %s: 405 with Allow', async (method) => {
    signIn('marta');
    const answer = await run(promesaHandler, PR_NONE, method, {});
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('GET, PUT');
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
  });

  it.each([['GET'], ['PUT'], ['DELETE']])('/promesas/[id]/acto %s: 405 with Allow', async (method) => {
    signIn('marta');
    const answer = await run(actoHandler, PR_NONE, method, {});
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('POST');
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
  });
});
