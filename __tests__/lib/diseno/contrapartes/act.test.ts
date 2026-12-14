// @vitest-environment node
/**
 * Diseño 2027, release 3: `tellDirectivoWaiting` (for the promesa save's route: event 21 `sincontraparte`, S13's
 * "the equipo directivo is told") and `runContraparteAct`. The fake world answers as the migration does.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createMocks } from 'node-mocks-http';
import { runContraparteAct, tellDirectivoWaiting } from '../../../../lib/diseno/contrapartes/act';
import { shapeAssignAnswer } from '../../../../lib/diseno/contrapartes/shapes';
import {
  D_5A,
  D_NONE,
  P,
  SCHOOL_A,
  contrapartesSession,
  newContrapartesWorld,
  type ContrapartesWorld,
} from './fakeContrapartes';

let world: ContrapartesWorld;

beforeEach(() => {
  world = newContrapartesWorld();
});

describe('tellDirectivoWaiting', () => {
  it('S13: Marta has no contraparte: Ana and Pablo are told once, with Marta’s own session', async () => {
    const session = contrapartesSession(world, 'marta');
    expect(await tellDirectivoWaiting(session as any, D_5A.toUpperCase())).toEqual({ kind: 'ok', written: 2 });
    expect(session.rpc).toHaveBeenCalledTimes(1);
    expect(session.rpc).toHaveBeenCalledWith('diseno_contraparte_waiting', { p_diseno_id: D_5A });
    expect(world.writes).toEqual([`waiting:${D_5A}:ana`, `waiting:${D_5A}:pablo`]);
    expect(await tellDirectivoWaiting(session as any, D_5A)).toEqual({ kind: 'ok', written: 0 });
  });

  it('a contraparte resolves, or a choice is pending: nothing to tell (0)', async () => {
    world.assignments.push({ id: 'a1', school: SCHOOL_A, year: 2027, realizador: 'marta', contraparte: 'lucia', by: 'ana', ended: false });
    expect(await tellDirectivoWaiting(contrapartesSession(world, 'marta') as any, D_5A)).toEqual({ kind: 'ok', written: 0 });
    world = newContrapartesWorld({ leaders: ['lucia', 'irene'] });
    expect(await tellDirectivoWaiting(contrapartesSession(world, 'marta') as any, D_5A)).toEqual({ kind: 'ok', written: 0 });
    expect(world.writes).toEqual([]);
  });

  it('anyone but the person a cargo, a diseño that does not exist, a school that is off: not_found, nothing written', async () => {
    for (const who of ['ana', 'sofia', 'lucia', 'hugo', 'nora'] as const) {
      expect(await tellDirectivoWaiting(contrapartesSession(world, who) as any, D_5A)).toEqual({ kind: 'not_found' });
    }
    expect(await tellDirectivoWaiting(contrapartesSession(world, 'marta') as any, D_NONE)).toEqual({ kind: 'not_found' });
    world = newContrapartesWorld({ on: [] });
    expect(await tellDirectivoWaiting(contrapartesSession(world, 'marta') as any, D_5A)).toEqual({ kind: 'not_found' });
    expect(world.writes).toEqual([]);
  });

  it('a malformed id: not_found, nothing asked', async () => {
    const session = contrapartesSession(world, 'marta');
    for (const id of ['', 'abc', undefined, 7]) {
      expect(await tellDirectivoWaiting(session as any, id as any)).toEqual({ kind: 'not_found' });
    }
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it('a failure, a throw or an answer of another form: error, never a throw', async () => {
    const failing = contrapartesSession(world, 'marta', { errors: { diseno_contraparte_waiting: { code: '57014', message: 'x' } } });
    expect(await tellDirectivoWaiting(failing as any, D_5A)).toEqual({ kind: 'error' });
    const throwing = contrapartesSession(world, 'marta', { throws: ['diseno_contraparte_waiting'] });
    expect(await tellDirectivoWaiting(throwing as any, D_5A)).toEqual({ kind: 'error' });
    for (const answer of [null, -1, 1.5, '2']) {
      const odd = contrapartesSession(world, 'marta', { answers: { diseno_contraparte_waiting: answer } });
      expect(await tellDirectivoWaiting(odd as any, D_5A)).toEqual({ kind: 'error' });
    }
  });
});

describe('runContraparteAct', () => {
  async function run(act: string, session: unknown) {
    const { req: _req, res } = createMocks();
    await runContraparteAct(
      res as any,
      session as any,
      act as any,
      { p_school_id: SCHOOL_A, p_year: 2027, p_realizador_id: P.marta.id, p_contraparte_id: P.lucia.id },
      shapeAssignAnswer
    );
    return { status: res._getStatusCode(), body: res._getJSONData() };
  }

  it('answers what the database returned, shaped', async () => {
    const answer = await run('diseno_contraparte_assign', contrapartesSession(world, 'ana'));
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({ ok: true, assignment_id: world.assignments[0].id });
  });

  it('an act outside the closed union calls nothing and answers 500', async () => {
    const session = contrapartesSession(world, 'ana');
    expect(await run('diseno_contraparte_view', session)).toEqual({
      status: 500,
      body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' },
    });
    expect(session.rpc).not.toHaveBeenCalled();
  });
});
