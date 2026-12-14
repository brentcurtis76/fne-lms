// @vitest-environment node
/**
 * Diseño 2027, release 3: `runColaboracionAct` (a closed union, one literal call per act) and the readers of
 * collaborators and comments, against the fake world that answers as the migration's text says.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createMocks } from 'node-mocks-http';
import { runColaboracionAct } from '../../../../lib/diseno/colaboracion/act';
import {
  readCanComment,
  readCollaboratorCandidates,
  readCommentCounts,
  readCommentThread,
  readDisenoPeople,
} from '../../../../lib/diseno/colaboracion/readers';
import { shapeAddAnswer } from '../../../../lib/diseno/colaboracion/shapes';
import {
  D_5A,
  D_NONE,
  P,
  PR_DRAFT,
  PR_MADE,
  colaboracionSession,
  newColaboracionWorld,
  seedComment,
  type ColaboracionWorld,
} from './fakeColaboracion';

let world: ColaboracionWorld;

beforeEach(() => {
  world = newColaboracionWorld({ collaborators: ['irene'] });
});

describe('runColaboracionAct', () => {
  async function run(act: string, session: unknown) {
    const { res } = createMocks();
    await runColaboracionAct(res as any, session as any, act as any, { p_diseno_id: D_5A, p_person_ids: [P.bruno.id] }, shapeAddAnswer);
    return { status: res._getStatusCode(), body: res._getJSONData() };
  }

  it('answers what the database returned, shaped', async () => {
    const answer = await run('diseno_collaborators_add', colaboracionSession(world, 'marta'));
    expect(answer).toEqual({ status: 200, body: { diseno_id: D_5A, added: [P.bruno.id], skipped: [] } });
    expect(world.writes).toEqual(['add:bruno']);
  });

  it('a refusal is mapped; a throw or an answer of another form is 500 with the general sentence', async () => {
    expect(await run('diseno_collaborators_add', colaboracionSession(world, 'irene'))).toEqual({
      status: 404,
      body: { error: 'No encontrado' },
    });
    const general = { error: 'No se pudo completar la acción. Inténtalo de nuevo.' };
    expect(await run('diseno_collaborators_add', colaboracionSession(world, 'marta', { throws: ['diseno_collaborators_add'] }))).toEqual({
      status: 500,
      body: general,
    });
    expect(
      await run('diseno_collaborators_add', colaboracionSession(world, 'marta', { answers: { diseno_collaborators_add: 'ok' } }))
    ).toEqual({ status: 500, body: general });
  });

  it('an act outside the closed union calls nothing and answers 500', async () => {
    const session = colaboracionSession(world, 'marta');
    expect(await run('diseno_people', session)).toEqual({
      status: 500,
      body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' },
    });
    expect(session.rpc).not.toHaveBeenCalled();
  });
});

describe('the readers', () => {
  it('ok, not_found for NULL, error for a failure, a throw or another form', async () => {
    expect((await readDisenoPeople(colaboracionSession(world, 'marta') as any, D_5A)).kind).toBe('ok');
    expect(await readDisenoPeople(colaboracionSession(world, 'carla') as any, D_5A)).toEqual({ kind: 'not_found' });
    expect(await readDisenoPeople(colaboracionSession(world, 'marta') as any, D_NONE)).toEqual({ kind: 'not_found' });
    const failing = colaboracionSession(world, 'marta', { errors: { diseno_people: { code: '57014' } } });
    expect(await readDisenoPeople(failing as any, D_5A)).toEqual({ kind: 'error' });
    expect(await readDisenoPeople(colaboracionSession(world, 'marta', { throws: ['diseno_people'] }) as any, D_5A)).toEqual({ kind: 'error' });
    expect(await readDisenoPeople(colaboracionSession(world, 'marta', { answers: { diseno_people: [] } }) as any, D_5A)).toEqual({ kind: 'error' });
  });

  it('the search, a thread, the door', async () => {
    const marta = colaboracionSession(world, 'marta');
    const found = await readCollaboratorCandidates(marta as any, D_5A, 'bru');
    expect(found).toEqual({ kind: 'ok', answer: { candidates: [{ person_id: P.bruno.id, name: 'Bruno Lagos', role: 'docente', group: 'colegio' }] } });
    expect(marta.rpc).toHaveBeenCalledWith('diseno_collaborator_candidates', { p_diseno_id: D_5A, p_query: 'bru' });
    expect(await readCommentThread(marta as any, D_5A, null)).toMatchObject({ kind: 'ok', answer: { promesa_id: null, can_resolve: true } });
    expect(marta.rpc).toHaveBeenCalledWith('diseno_comments', { p_diseno_id: D_5A, p_promesa_id: null });
    expect(await readCanComment(colaboracionSession(world, 'lucia') as any, D_5A, PR_DRAFT)).toBe('no');
    expect(await readCanComment(colaboracionSession(world, 'lucia') as any, D_5A, null)).toBe('yes');
    expect(await readCanComment(colaboracionSession(world, 'lucia', { throws: ['diseno_can_read_comments'] }) as any, D_5A, null)).toBe('error');
  });

  it('readCommentCounts: open comments per thread the caller reads, no text', async () => {
    seedComment(world, 'irene', 'uno', PR_DRAFT);
    seedComment(world, 'marta', 'dos');
    const counts = await readCommentCounts(colaboracionSession(world, 'irene') as any, D_5A);
    expect(counts).toEqual({
      kind: 'ok',
      answer: { diseno_id: D_5A, curso: 1, promesas: [{ promesa_id: PR_DRAFT, open: 1 }, { promesa_id: PR_MADE, open: 0 }] },
    });
    expect(await readCommentCounts(colaboracionSession(world, 'ana') as any, D_5A)).toEqual({ kind: 'not_found' });
  });
});
