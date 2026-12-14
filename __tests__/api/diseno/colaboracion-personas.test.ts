// @vitest-environment node
/**
 * Diseño 2027, release 3: the people of a diseño (PRD 8.7). /api/diseno/cursos/[id]/personas (GET, POST),
 * /api/diseno/cursos/[id]/personas/[personId] (DELETE: «Quitar» or «Salir de este curso»), and
 * /api/diseno/cursos/[id]/personas/buscar (the search of «Agregar personas»). The invented people of SCENARIOS.md
 * in a fake world that answers as the migration's text says; S7's and S9's server half, S19b. Every answer of this
 * file is checked to hold no email.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import {
  D_5A,
  D_NONE,
  NOBODY,
  P,
  actsCalled,
  colaboracionSession,
  newColaboracionWorld,
  seedComment,
  type ColaboracionWorld,
  type FakeSession,
  type SessionOptions,
  type Who,
} from '../../lib/diseno/colaboracion/fakeColaboracion';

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

import peopleHandler from '../../../pages/api/diseno/cursos/[id]/personas';
import removeHandler from '../../../pages/api/diseno/cursos/[id]/personas/[personId]';
import searchHandler from '../../../pages/api/diseno/cursos/[id]/personas/buscar';
import commentsHandler from '../../../pages/api/diseno/cursos/[id]/comentarios';

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };
const GENERAL = 'No se pudo completar la acción. Inténtalo de nuevo.';

let world: ColaboracionWorld;
let session: FakeSession | null;

function signIn(who: Who | null, options: SessionOptions = {}) {
  session = who ? colaboracionSession(world, who, options) : null;
  mocks.requireVerifiedCaller.mockResolvedValue(
    who ? { user: { id: P[who].id }, status: null, body: null } : { user: null, status: 401, body: { error: 'No autorizado' } }
  );
  mocks.createApiSupabaseClient.mockImplementation(async () => {
    if (!session) throw new Error('no session');
    return session;
  });
}

type Handler = (req: any, res: any) => Promise<unknown>;

async function call(handler: Handler, query: Record<string, unknown>, method = 'GET', body?: unknown) {
  const { req, res } = createMocks({ method: method as any, query: query as any, body: body as any });
  await handler(req, res);
  const answer = { status: res._getStatusCode(), body: res._getJSONData(), headers: res._getHeaders() };
  // No email ever leaves these routes.
  expect(JSON.stringify(answer.body)).not.toContain('@');
  return answer;
}

const people = (id: unknown = D_5A, method = 'GET', body?: unknown) => call(peopleHandler, { id }, method, body);
const remove = (personId: unknown, id: unknown = D_5A, method = 'DELETE') => call(removeHandler, { id, personId }, method);
const search = (q: unknown, id: unknown = D_5A, method = 'GET') =>
  call(searchHandler, q === undefined ? { id } : { id, q }, method);
const add = (...who: Who[]) => people(D_5A, 'POST', { personIds: who.map((w) => P[w].id) });

beforeEach(() => {
  vi.clearAllMocks();
  world = newColaboracionWorld();
  mocks.createServiceRoleClient.mockImplementation(() => {
    throw new Error('the collaborator routes use no service client');
  });
});

describe('GET /personas: the people of a diseño', () => {
  it('Marta reads them with her own session: a cargo, contraparte, collaborators, may manage', async () => {
    world = newColaboracionWorld({ collaborators: ['irene'] });
    signIn('marta');
    const answer = await people();
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({
      diseno_id: D_5A,
      subject_kind: 'course',
      subject_label: '5° A',
      a_cargo: { person_id: P.marta.id, name: 'Marta Ríos', role: 'docente' },
      contraparte: { person_id: P.lucia.id, name: 'Lucía Mena', role: 'lider_comunidad' },
      collaborators: [{ person_id: P.irene.id, name: 'Irene Soto', role: 'docente', added_at: '2027-03-02T12:00:00+00:00' }],
      can_manage: true,
      can_leave: false,
    });
    expect(session!.rpc).toHaveBeenCalledTimes(1);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_people', { p_diseno_id: D_5A });
    expect(answer.headers['cache-control']).toBe('private, no-store');
    expect(mocks.createServiceRoleClient).not.toHaveBeenCalled();
  });

  it('Irene, a collaborator, may leave; Lucía, Ana, Sofía and Nora read the people without managing', async () => {
    world = newColaboracionWorld({ collaborators: ['irene'] });
    signIn('irene');
    expect((await people()).body).toMatchObject({ can_manage: false, can_leave: true });
    for (const who of ['lucia', 'ana', 'sofia', 'nora'] as Who[]) {
      signIn(who);
      expect(await people()).toMatchObject({ status: 200, body: { can_manage: false, can_leave: false } });
    }
  });

  it('passes only the function’s known keys (an email the database might add is dropped)', async () => {
    signIn('marta', {
      answers: {
        diseno_people: {
          diseno_id: D_5A,
          subject_kind: 'course',
          subject_label: '5° A',
          a_cargo: { person_id: P.marta.id, name: 'Marta Ríos', role: 'docente', email: P.marta.email },
          contraparte: null,
          collaborators: [{ person_id: P.irene.id, name: 'Irene Soto', role: 'docente', added_at: 'x', email: P.irene.email }],
          can_manage: true,
          can_leave: false,
          school_name: 'Colegio Los Aromos',
        },
      },
    });
    const answer = await people();
    expect(Object.keys(answer.body).sort()).toEqual(
      ['a_cargo', 'can_leave', 'can_manage', 'collaborators', 'contraparte', 'diseno_id', 'subject_kind', 'subject_label'].sort()
    );
  });

  const refusals: Array<[string, Who | null, string, number[]?]> = [
    ['signed out', null, D_5A],
    ['Carla (same community, not a collaborator)', 'carla', D_5A],
    ['Diego (another community)', 'diego', D_5A],
    ['Hugo (school B)', 'hugo', D_5A],
    ['Mario (consultor of school B only)', 'mario', D_5A],
    ['a diseño that does not exist', 'nora', D_NONE],
    ['Marta, school A switched off', 'marta', D_5A, []],
  ];
  for (const [label, who, id, on] of refusals) {
    it(`${label}: the one 404 body`, async () => {
      if (on) world = newColaboracionWorld({ on });
      signIn(who);
      expect(await people(id)).toMatchObject(NOT_FOUND);
    });
  }

  it.each([['abc'], [''], ['0d0d0d0d-0000-4000-8000-00000000000Z'], [[D_5A, D_NONE]]])(
    'a malformed id (%j): 404, nobody asked',
    async (id) => {
      signIn('marta');
      expect(await people(id)).toMatchObject(NOT_FOUND);
      expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
      expect(session!.rpc).not.toHaveBeenCalled();
    }
  );

  it('a session that cannot be read: 404', async () => {
    signIn('marta');
    mocks.createApiSupabaseClient.mockRejectedValue(new Error('cookie rota'));
    expect(await people()).toMatchObject(NOT_FOUND);
  });

  it('a failed read: 500 with a sentence, never the database text', async () => {
    const sentence = 'No se pudo cargar a las personas del curso. Inténtalo de nuevo.';
    signIn('marta', { errors: { diseno_people: { code: '57014', message: 'canceling statement due to statement timeout' } } });
    expect(await people()).toMatchObject({ status: 500, body: { error: sentence } });
    signIn('marta', { throws: ['diseno_people'] });
    expect(await people()).toMatchObject({ status: 500, body: { error: sentence } });
    signIn('marta', { answers: { diseno_people: { diseno_id: 'x' } } });
    expect(await people()).toMatchObject({ status: 500, body: { error: sentence } });
  });
});

describe('POST /personas: «Agregar al curso»', () => {
  it('S7: Marta adds Irene and Bruno; both then read the people of the course and may leave', async () => {
    signIn('marta');
    const answer = await people(D_5A, 'POST', { personIds: [P.irene.id.toUpperCase(), P.bruno.id] });
    expect(answer).toMatchObject({ status: 200, body: { diseno_id: D_5A, added: [P.irene.id, P.bruno.id], skipped: [] } });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_is_a_cargo', { p_diseno_id: D_5A });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_collaborators_add', { p_diseno_id: D_5A, p_person_ids: [P.irene.id, P.bruno.id] });
    expect(world.writes).toEqual(['add:irene', 'add:bruno']);
    for (const who of ['irene', 'bruno'] as Who[]) {
      signIn(who);
      expect(await people()).toMatchObject({ status: 200, body: { can_leave: true } });
    }
  });

  it('adding again is harmless: the database skips who already is one', async () => {
    world = newColaboracionWorld({ collaborators: ['irene'] });
    signIn('marta');
    expect((await add('irene', 'bruno')).body).toEqual({ diseno_id: D_5A, added: [P.bruno.id], skipped: [P.irene.id] });
    expect(world.writes).toEqual(['add:bruno']);
  });

  it('S7: Hugo cannot be added, also by a forged request; one refusal refuses the whole list, nothing written', async () => {
    signIn('marta');
    const sentence =
      'Una de las personas que elegiste no se puede agregar: necesita un rol activo en tu colegio. Elige solo personas de la lista.';
    expect(await add('hugo')).toMatchObject({ status: 400, body: { error: sentence, code: 'person_not_eligible' } });
    expect(await add('irene', 'hugo')).toMatchObject({ status: 400, body: { code: 'person_not_eligible' } });
    expect(await people(D_5A, 'POST', { personIds: [NOBODY] })).toMatchObject({ status: 400, body: { code: 'person_not_eligible' } });
    expect(world.writes).toEqual([]);
    expect(world.collaborators).toEqual([]);
  });

  it('Marta herself, or her contraparte: their own sentences, nothing written', async () => {
    signIn('marta');
    expect(await add('marta')).toMatchObject({
      status: 400,
      body: { error: 'Ya estás a cargo de este curso, así que no necesitas agregarte.', code: 'cannot_add_self' },
    });
    expect(await add('lucia', 'irene')).toMatchObject({
      status: 400,
      body: {
        error: 'Una de las personas que elegiste es tu contraparte: ya ve el curso y comenta como contraparte. Quítala de la selección.',
        code: 'already_contraparte',
      },
    });
    expect(world.writes).toEqual([]);
  });

  it('S7: Irene, a collaborator, cannot add: 404 and no act', async () => {
    world = newColaboracionWorld({ collaborators: ['irene'] });
    signIn('irene');
    expect(await add('bruno')).toMatchObject(NOT_FOUND);
    expect(actsCalled(session!)).toEqual([]);
    expect(world.writes).toEqual([]);
  });

  it('S7 and S19b: Hugo, Sofía, Ana, Nora, Lucía, Carla, Mario reach no act: 404, nothing written', async () => {
    for (const who of ['hugo', 'sofia', 'ana', 'nora', 'lucia', 'carla', 'mario'] as Who[]) {
      signIn(who);
      expect(await add('bruno')).toMatchObject(NOT_FOUND);
      expect(actsCalled(session!)).toEqual([]);
    }
    expect(world.writes).toEqual([]);
  });

  it('school switched off, a diseño that does not exist, signed out: 404, no act', async () => {
    world = newColaboracionWorld({ on: [] });
    signIn('marta');
    expect(await add('irene')).toMatchObject(NOT_FOUND);
    expect(actsCalled(session!)).toEqual([]);
    world = newColaboracionWorld();
    signIn('marta');
    expect(await people(D_NONE, 'POST', { personIds: [P.irene.id] })).toMatchObject(NOT_FOUND);
    expect(actsCalled(session!)).toEqual([]);
    signIn(null);
    expect(await add('irene')).toMatchObject(NOT_FOUND);
    expect(world.writes).toEqual([]);
  });

  it('the database refuses after the door (a race): its not_found is the one 404; its list codes keep their sentences', async () => {
    signIn('marta', { errors: { diseno_collaborators_add: { code: 'P0002', message: 'not_found' } } });
    expect(await add('irene')).toMatchObject(NOT_FOUND);
    signIn('marta', { errors: { diseno_collaborators_add: { code: '22023', message: 'too_many_people' } } });
    expect(await add('irene')).toMatchObject({
      status: 400,
      body: { error: 'Puedes agregar hasta 100 personas a la vez.', code: 'too_many_people' },
    });
    signIn('marta', { errors: { diseno_collaborators_add: { code: '22023', message: 'no_people' } } });
    expect(await add('irene')).toMatchObject({ status: 400, body: { error: 'Elige al menos a una persona para agregar.', code: 'no_people' } });
  });

  it.each([
    [undefined],
    [{}],
    [{ personIds: [] }],
    [{ personIds: ['irene'] }],
    [{ personIds: [P.irene.id, P.irene.id.toUpperCase()] }],
    [{ personIds: Array.from({ length: 101 }, (_, i) => `0c0c0c0c-0000-4000-8000-${String(i + 1).padStart(12, '0')}`) }],
    [[P.irene.id]],
    ['texto'],
  ])('a body that does not validate (%j): 400 with a sentence, no database call', async (body) => {
    signIn('marta');
    expect(await people(D_5A, 'POST', body)).toMatchObject({
      status: 400,
      body: { error: 'Elige entre 1 y 100 personas de la lista, sin repetir ninguna.' },
    });
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('a failed door or act: 500 with the general sentence, never the database text', async () => {
    signIn('marta', { errors: { diseno_is_a_cargo: { code: '57014', message: 'timeout' } } });
    expect(await add('irene')).toMatchObject({ status: 500, body: { error: GENERAL } });
    expect(actsCalled(session!)).toEqual([]);
    signIn('marta', { errors: { diseno_collaborators_add: { code: 'XX000', message: 'internal detail' } } });
    const answer = await add('irene');
    expect(answer).toMatchObject({ status: 500, body: { error: GENERAL } });
    expect(JSON.stringify(answer.body)).not.toContain('internal');
    signIn('marta', { throws: ['diseno_collaborators_add'] });
    expect((await add('irene')).status).toBe(500);
  });
});

describe('DELETE /personas/[personId]: «Quitar» and «Salir de este curso»', () => {
  beforeEach(() => {
    world = newColaboracionWorld({ collaborators: ['irene', 'bruno'] });
  });

  it('Marta removes Bruno: «removed», decided by the database', async () => {
    signIn('marta');
    const answer = await remove(P.bruno.id.toUpperCase());
    expect(answer).toMatchObject({ status: 200, body: { diseno_id: D_5A, person_id: P.bruno.id, removal: 'removed' } });
    expect(session!.rpc).toHaveBeenCalledTimes(1);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_collaborator_remove', { p_diseno_id: D_5A, p_person_id: P.bruno.id });
    expect(world.writes).toEqual(['remove:bruno:removed']);
    expect(answer.headers['cache-control']).toBe('private, no-store');
  });

  it('Irene leaves by herself: «left»', async () => {
    signIn('irene');
    expect(await remove(P.irene.id)).toMatchObject({ status: 200, body: { person_id: P.irene.id, removal: 'left' } });
    expect(world.collaborators).toEqual(['bruno']);
  });

  it('Irene cannot remove Bruno; Sofía, Ana, Nora, Lucía, Carla, Hugo cannot remove anyone: 404, nothing written', async () => {
    for (const who of ['irene', 'sofia', 'ana', 'nora', 'lucia', 'carla', 'hugo'] as Who[]) {
      signIn(who);
      expect(await remove(P.bruno.id)).toMatchObject(NOT_FOUND);
    }
    expect(world.writes).toEqual([]);
  });

  it('someone who is not a collaborator, a diseño that does not exist, the school off, signed out: 404', async () => {
    signIn('marta');
    expect(await remove(P.carla.id)).toMatchObject(NOT_FOUND);
    expect(await remove(NOBODY)).toMatchObject(NOT_FOUND);
    expect(await remove(P.bruno.id, D_NONE)).toMatchObject(NOT_FOUND);
    world = newColaboracionWorld({ on: [], collaborators: ['irene', 'bruno'] });
    signIn('marta');
    expect(await remove(P.bruno.id)).toMatchObject(NOT_FOUND);
    signIn(null);
    expect(await remove(P.bruno.id)).toMatchObject(NOT_FOUND);
    expect(world.writes).toEqual([]);
  });

  it.each([
    ['abc', P.bruno.id],
    [D_5A, 'bruno'],
    [D_5A, [P.bruno.id, P.irene.id]],
  ])('malformed ids (%j, %j): 404, nobody asked', async (id, personId) => {
    signIn('marta');
    expect(await remove(personId, id)).toMatchObject(NOT_FOUND);
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('an act that fails: 500 with the general sentence', async () => {
    signIn('marta', { errors: { diseno_collaborator_remove: { code: '40001', message: 'serialization failure' } } });
    expect(await remove(P.bruno.id)).toMatchObject({ status: 500, body: { error: GENERAL } });
  });
});

describe('GET /personas/buscar: the search of «Agregar personas»', () => {
  it('Marta finds by name, accents ignored: «Tu comunidad» first, then «Tu colegio», as the database gives them', async () => {
    signIn('marta');
    const answer = await search('  a ');
    expect(answer).toEqual(expect.objectContaining({ status: 200, body: { candidates: [] } }));
    expect(session!.rpc).toHaveBeenCalledWith('diseno_collaborator_candidates', { p_diseno_id: D_5A, p_query: 'a' });

    const found = await search(' NU ');
    expect(found.status).toBe(200);
    expect(found.body).toEqual({ candidates: [{ person_id: P.carla.id, name: 'Carla Núñez', role: 'docente', group: 'comunidad' }] });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_collaborator_candidates', { p_diseno_id: D_5A, p_query: 'NU' });
    expect(found.headers['cache-control']).toBe('private, no-store');
  });

  it('a search by email finds people and never returns an email; Marta, her contraparte and Hugo are never in it', async () => {
    signIn('marta');
    const answer = await search('aromos');
    const names = answer.body.candidates.map((c: { name: string }) => c.name);
    expect(names).toEqual(['Carla Núñez', 'Irene Soto', 'Ana Fuentes', 'Bruno Lagos', 'Diego Lara']);
    expect(answer.body.candidates.map((c: { group: string }) => c.group)).toEqual(['comunidad', 'comunidad', 'colegio', 'colegio', 'colegio']);
    for (const q of ['hugo', 'maiten', 'marta', 'lucia']) {
      expect((await search(q)).body).toEqual({ candidates: [] });
    }
  });

  it('an active collaborator is not offered again', async () => {
    world = newColaboracionWorld({ collaborators: ['irene'] });
    signIn('marta');
    expect((await search('irene')).body).toEqual({ candidates: [] });
  });

  it('drops an email the database might add', async () => {
    signIn('marta', {
      answers: {
        diseno_collaborator_candidates: [{ person_id: P.irene.id, name: 'Irene Soto', role: 'docente', group: 'comunidad', email: P.irene.email }],
      },
    });
    expect((await search('ir')).body).toEqual({
      candidates: [{ person_id: P.irene.id, name: 'Irene Soto', role: 'docente', group: 'comunidad' }],
    });
  });

  it('Irene, Lucía, Sofía, Ana, Nora, Carla, Hugo, Mario search nothing: 404', async () => {
    world = newColaboracionWorld({ collaborators: ['irene'] });
    for (const who of ['irene', 'lucia', 'sofia', 'ana', 'nora', 'carla', 'hugo', 'mario'] as Who[]) {
      signIn(who);
      expect(await search('bruno')).toMatchObject(NOT_FOUND);
    }
  });

  it('a diseño that does not exist, the school off, signed out, a malformed id: 404', async () => {
    signIn('marta');
    expect(await search('bruno', D_NONE)).toMatchObject(NOT_FOUND);
    expect(await search('bruno', 'abc')).toMatchObject(NOT_FOUND);
    world = newColaboracionWorld({ on: [] });
    signIn('marta');
    expect(await search('bruno')).toMatchObject(NOT_FOUND);
    signIn(null);
    expect(await search('bruno')).toMatchObject(NOT_FOUND);
  });

  // An absent, an empty and a one-character q: the database decides who may search before any answer.
  const shortQueries: Array<[string, unknown]> = [
    ['absent', undefined],
    ['empty', ''],
    ['one character', ' b '],
  ];

  it.each(shortQueries)('Marta, the person a cargo, with an %s q: 200 and no candidates, asked of the database', async (_label, q) => {
    signIn('marta');
    const answer = await search(q);
    expect(answer).toMatchObject({ status: 200, body: { candidates: [] } });
    expect(session!.rpc).toHaveBeenCalledTimes(1);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_collaborator_candidates', {
      p_diseno_id: D_5A,
      p_query: typeof q === 'string' ? q.trim() : '',
    });
  });

  it.each(shortQueries)('Carla, Diego, Hugo and Mario, not of the course, with an %s q: the one 404', async (_label, q) => {
    for (const who of ['carla', 'diego', 'hugo', 'mario'] as Who[]) {
      signIn(who);
      expect(await search(q)).toEqual(expect.objectContaining(NOT_FOUND));
      expect(session!.rpc).toHaveBeenCalledWith('diseno_collaborator_candidates', expect.anything());
    }
  });

  it.each(shortQueries)('Bruno, a removed collaborator, with an %s q: the one 404', async (_label, q) => {
    world = newColaboracionWorld({ collaborators: ['bruno'] });
    signIn('marta');
    expect((await remove(P.bruno.id)).status).toBe(200);
    signIn('bruno');
    expect(await search(q)).toEqual(expect.objectContaining(NOT_FOUND));
  });

  it.each(shortQueries)('a course that does not exist, with an %s q: the one 404', async (_label, q) => {
    signIn('marta');
    expect(await search(q, D_NONE)).toEqual(expect.objectContaining(NOT_FOUND));
  });

  it.each(shortQueries)('Marta at a school switched off, with an %s q: the one 404', async (_label, q) => {
    world = newColaboracionWorld({ on: [] });
    signIn('marta');
    expect(await search(q)).toEqual(expect.objectContaining(NOT_FOUND));
  });

  it('two values of q: 400 with a sentence; a failed read: 500 with a sentence', async () => {
    signIn('marta');
    expect(await search(['bruno', 'irene'])).toMatchObject({ status: 400, body: { error: 'Escribe un nombre o un correo para buscar.' } });
    expect(session!.rpc).not.toHaveBeenCalled();
    signIn('marta', { errors: { diseno_collaborator_candidates: { code: '57014', message: 'timeout' } } });
    expect(await search('bruno')).toMatchObject({ status: 500, body: { error: 'No se pudo buscar a las personas. Inténtalo de nuevo.' } });
  });
});

describe('GET /personas/buscar: a NUL character (U+0000)', () => {
  it('a q holding it: the two-values 400, no database call', async () => {
    signIn('marta');
    for (const q of ['bru\u0000no', '\u0000']) {
      const answer = await search(q);
      expect(answer.status).toBe(400);
      expect(answer.body).toEqual({ error: 'Escribe un nombre o un correo para buscar.' });
    }
    expect(session!.rpc).not.toHaveBeenCalled();
  });
});

describe('S9: Bruno, removed, reaches nothing of this part; his comments stay with his name', () => {
  it('every route answers him the one 404 and writes nothing', async () => {
    world = newColaboracionWorld({ collaborators: ['irene', 'bruno'] });
    const his = seedComment(world, 'bruno', 'Propongo revisar el hito');
    signIn('marta');
    expect((await remove(P.bruno.id)).status).toBe(200);
    world.writes = [];

    signIn('bruno');
    expect(await people()).toMatchObject(NOT_FOUND);
    expect(await add('diego')).toMatchObject(NOT_FOUND);
    expect(await remove(P.bruno.id)).toMatchObject(NOT_FOUND);
    expect(await search('diego')).toMatchObject(NOT_FOUND);
    expect(world.writes).toEqual([]);

    signIn('marta');
    const thread = await call(commentsHandler, { id: D_5A });
    expect(thread.body.comments).toEqual([expect.objectContaining({ comment_id: his, author_name: 'Bruno Lagos', body: 'Propongo revisar el hito' })]);
  });
});

describe('other methods', () => {
  it.each([['PUT'], ['PATCH'], ['DELETE']])('/personas %s: 405 with Allow, nothing asked', async (method) => {
    signIn('marta');
    const answer = await people(D_5A, method, { personIds: [P.irene.id] });
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('GET, POST');
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
  });

  it.each([['GET'], ['POST'], ['PATCH']])('/personas/[personId] %s: 405 with Allow', async (method) => {
    signIn('marta');
    const answer = await remove(P.irene.id, D_5A, method);
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('DELETE');
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it.each([['POST'], ['DELETE']])('/personas/buscar %s: 405 with Allow', async (method) => {
    signIn('marta');
    const answer = await search('bruno', D_5A, method);
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('GET');
    expect(session!.rpc).not.toHaveBeenCalled();
  });
});
