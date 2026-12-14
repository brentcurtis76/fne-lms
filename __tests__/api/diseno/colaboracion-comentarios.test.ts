// @vitest-environment node
/**
 * Diseño 2027, release 3: comments (PRD 8.7). /api/diseno/cursos/[id]/comentarios (GET a thread, POST a comment),
 * /api/diseno/comentarios/[commentId] (PATCH edit, DELETE), /api/diseno/comentarios/[commentId]/resolver (POST).
 * The invented people of SCENARIOS.md in a fake world that answers as the migration's text says; S8's and S9's
 * server half, S10, S19b. Every answer of this file is checked to hold no email.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import {
  COND_1,
  D_5A,
  D_NONE,
  HITO_1,
  P,
  PR_DRAFT,
  PR_MADE,
  PR_NONE,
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

import threadHandler from '../../../pages/api/diseno/cursos/[id]/comentarios';
import commentHandler from '../../../pages/api/diseno/comentarios/[commentId]';
import resolveHandler from '../../../pages/api/diseno/comentarios/[commentId]/resolver';

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };
const GENERAL = 'No se pudo completar la acción. Inténtalo de nuevo.';
const BODY_REQUIRED = 'Escribe tu comentario antes de enviarlo.';
const BODY_TOO_LONG = 'Tu comentario es demasiado largo: puede tener hasta 4000 caracteres.';
const DELETED = 'Ese comentario fue eliminado, así que ya no se puede cambiar.';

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

const thread = (promesa?: unknown, id: unknown = D_5A) =>
  call(threadHandler, promesa === undefined ? { id } : { id, promesa });
const write = (body: unknown, id: unknown = D_5A) => call(threadHandler, { id }, 'POST', body);
const edit = (commentId: unknown, body: unknown) => call(commentHandler, { commentId }, 'PATCH', body);
const del = (commentId: unknown) => call(commentHandler, { commentId }, 'DELETE');
const resolve = (commentId: unknown) => call(resolveHandler, { commentId }, 'POST');

beforeEach(() => {
  vi.clearAllMocks();
  world = newColaboracionWorld({ collaborators: ['irene', 'bruno'] });
  mocks.createServiceRoleClient.mockImplementation(() => {
    throw new Error('the comment routes use no service client');
  });
});

describe('GET: a thread', () => {
  it('Marta reads «Conversación del curso» with her own session; she may resolve', async () => {
    const c = seedComment(world, 'irene', 'Buena idea');
    signIn('marta');
    const answer = await thread();
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({
      diseno_id: D_5A,
      promesa_id: null,
      can_write: true,
      can_resolve: true,
      comments: [
        {
          comment_id: c,
          author_name: 'Irene Soto',
          mine: false,
          body: 'Buena idea',
          deleted: false,
          part: null,
          part_key: null,
          reply_to: null,
          created_at: expect.any(String),
          edited_at: null,
          resolved_at: null,
          resolved_by_name: null,
        },
      ],
    });
    expect(session!.rpc).toHaveBeenCalledTimes(1);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_comments', { p_diseno_id: D_5A, p_promesa_id: null });
    expect(answer.headers['cache-control']).toBe('private, no-store');
    expect(mocks.createServiceRoleClient).not.toHaveBeenCalled();
  });

  it('Irene reads a draft’s thread (?promesa=) and may not resolve; her own comment is hers', async () => {
    seedComment(world, 'irene', 'Sobre el hito', PR_DRAFT);
    signIn('irene');
    const answer = await thread(PR_DRAFT.toUpperCase());
    expect(answer.body).toMatchObject({ promesa_id: PR_DRAFT, can_write: true, can_resolve: false, comments: [{ mine: true }] });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_comments', { p_diseno_id: D_5A, p_promesa_id: PR_DRAFT });
  });

  it('Lucía, the contraparte: the course thread and a made promesa’s thread, never a draft’s', async () => {
    signIn('lucia');
    expect((await thread()).status).toBe(200);
    expect((await thread(PR_MADE)).status).toBe(200);
    expect(await thread(PR_DRAFT)).toMatchObject(NOT_FOUND);
  });

  it('S10, S19b, S29: Carla, Diego, Ana, Sofía, Nora, Hugo, Mario read no thread, not even of a promesa made', async () => {
    for (const who of ['carla', 'diego', 'ana', 'sofia', 'nora', 'hugo', 'mario'] as Who[]) {
      signIn(who);
      for (const promesa of [undefined, PR_DRAFT, PR_MADE]) {
        expect(await thread(promesa)).toMatchObject(NOT_FOUND);
      }
    }
  });

  it('a promesa or diseño that does not exist, the school off, signed out: 404', async () => {
    signIn('marta');
    expect(await thread(PR_NONE)).toMatchObject(NOT_FOUND);
    expect(await thread(undefined, D_NONE)).toMatchObject(NOT_FOUND);
    world = newColaboracionWorld({ on: [], collaborators: ['irene'] });
    signIn('marta');
    expect(await thread()).toMatchObject(NOT_FOUND);
    signIn(null);
    expect(await thread()).toMatchObject(NOT_FOUND);
  });

  it.each([
    [D_5A, 'x'],
    [D_5A, ''],
    [D_5A, [PR_DRAFT, PR_MADE]],
    ['abc', undefined],
    [[D_5A, D_NONE], undefined],
  ])('a malformed id (%j, promesa %j): 404, nobody asked', async (id, promesa) => {
    signIn('marta');
    expect(await thread(promesa, id)).toMatchObject(NOT_FOUND);
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('passes only the known keys (an author id the database might add is dropped); a failed read is 500', async () => {
    signIn('marta', {
      answers: {
        diseno_comments: {
          diseno_id: D_5A,
          promesa_id: null,
          can_write: true,
          can_resolve: true,
          comments: [{ comment_id: PR_NONE, author_name: 'Irene Soto', author_id: P.irene.id, body: 'x', deleted: false }],
          school_id: 501,
        },
      },
    });
    const answer = await thread();
    expect(Object.keys(answer.body).sort()).toEqual(['can_resolve', 'can_write', 'comments', 'diseno_id', 'promesa_id']);
    expect(answer.body.comments[0]).not.toHaveProperty('author_id');
    const sentence = 'No se pudieron cargar los comentarios. Inténtalo de nuevo.';
    signIn('marta', { errors: { diseno_comments: { code: '57014', message: 'canceling statement' } } });
    expect(await thread()).toMatchObject({ status: 500, body: { error: sentence } });
    signIn('marta', { throws: ['diseno_comments'] });
    expect(await thread()).toMatchObject({ status: 500, body: { error: sentence } });
  });
});

describe('S8: Irene comments on a hito of a draft; Marta answers and resolves it; Irene cannot resolve', () => {
  it('the whole exchange, through the routes', async () => {
    signIn('irene');
    const written = await write({ promesaId: PR_DRAFT, part: 'hito', partKey: HITO_1.toUpperCase(), body: '  ¿Llegamos a marzo?  ' });
    expect(written.status).toBe(200);
    const irenes = written.body.comment_id as string;
    expect(written.body).toEqual({ comment_id: irenes });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_can_read_comments', { p_diseno_id: D_5A, p_promesa_id: PR_DRAFT });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_comment_write', {
      p_diseno_id: D_5A,
      p_promesa_id: PR_DRAFT,
      p_part: 'hito',
      p_part_key: HITO_1,
      p_body: '¿Llegamos a marzo?',
      p_reply_to: null,
    });

    signIn('marta');
    expect((await thread(PR_DRAFT)).body.comments).toEqual([
      expect.objectContaining({ comment_id: irenes, author_name: 'Irene Soto', part: 'hito', part_key: HITO_1, body: '¿Llegamos a marzo?' }),
    ]);
    const answer = await write({ promesaId: PR_DRAFT, body: 'Sí, lo ajusto.', replyTo: irenes });
    expect(answer.status).toBe(200);

    signIn('irene');
    expect(await resolve(irenes)).toMatchObject(NOT_FOUND);
    expect(world.writes.filter((w) => w.startsWith('resolve:'))).toEqual([]);

    signIn('marta');
    const resolved = await resolve(irenes.toUpperCase());
    expect(resolved).toMatchObject({
      status: 200,
      body: { comment_id: irenes, resolved_at: expect.any(String), resolved_by_name: 'Marta Ríos' },
    });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_comment_resolve', { p_comment_id: irenes });
    expect(resolved.headers['cache-control']).toBe('private, no-store');
    // Again changes nothing.
    expect((await resolve(irenes)).status).toBe(200);
    expect(world.writes.filter((w) => w.startsWith('resolve:'))).toEqual([`resolve:${irenes}`]);

    signIn('irene');
    expect((await thread(PR_DRAFT)).body.comments[0]).toMatchObject({ resolved_by_name: 'Marta Ríos' });
  });

  it('a part on a condición, niveles, fecha y evidencia; refused parts and replies keep their sentences', async () => {
    signIn('irene');
    expect((await write({ promesaId: PR_DRAFT, part: 'condicion', partKey: COND_1, body: 'a' })).status).toBe(200);
    expect((await write({ promesaId: PR_DRAFT, part: 'niveles', body: 'b' })).status).toBe(200);
    expect((await write({ promesaId: PR_DRAFT, part: 'fecha_evidencia', body: 'c' })).status).toBe(200);
    const part = { error: 'Esa parte de la promesa ya no está. Comenta la promesa completa o elige otra parte.', code: 'invalid_part' };
    expect(await write({ part: 'hito', partKey: HITO_1, body: 'd' })).toMatchObject({ status: 400, body: part });
    expect(await write({ promesaId: PR_DRAFT, part: 'hito', partKey: COND_1, body: 'd' })).toMatchObject({ status: 400, body: part });
    expect(await write({ promesaId: PR_DRAFT, part: 'hito', body: 'd' })).toMatchObject({ status: 400, body: part });
    const other = seedComment(world, 'marta', 'otro hilo');
    expect(await write({ promesaId: PR_DRAFT, body: 'e', replyTo: other })).toMatchObject({
      status: 400,
      body: { error: 'El comentario al que respondes no está en esta conversación.', code: 'invalid_reply' },
    });
  });
});

describe('POST: write', () => {
  it('Bruno and Lucía write in the course thread; Lucía in a made promesa’s thread, not in a draft’s', async () => {
    signIn('bruno');
    expect((await write({ body: 'Hola' })).status).toBe(200);
    signIn('lucia');
    expect((await write({ body: 'Hola' })).status).toBe(200);
    expect((await write({ promesaId: PR_MADE, body: 'Bien' })).status).toBe(200);
    expect(await write({ promesaId: PR_DRAFT, body: 'No' })).toMatchObject(NOT_FOUND);
    expect(actsCalled(session!)).toEqual(['diseno_comment_write', 'diseno_comment_write']);
  });

  it('S10, S19b: Carla, Diego, Ana, Sofía, Nora, Hugo, Mario reach no act on any thread: 404, nothing written', async () => {
    for (const who of ['carla', 'diego', 'ana', 'sofia', 'nora', 'hugo', 'mario'] as Who[]) {
      signIn(who);
      for (const promesaId of [undefined, PR_DRAFT, PR_MADE]) {
        expect(await write({ promesaId, body: 'Hola' })).toMatchObject(NOT_FOUND);
      }
      expect(actsCalled(session!)).toEqual([]);
    }
    expect(world.writes).toEqual([]);
  });

  it('a promesa or diseño that does not exist, the school off, signed out: 404, no act', async () => {
    signIn('marta');
    expect(await write({ promesaId: PR_NONE, body: 'Hola' })).toMatchObject(NOT_FOUND);
    expect(await write({ body: 'Hola' }, D_NONE)).toMatchObject(NOT_FOUND);
    expect(actsCalled(session!)).toEqual([]);
    world = newColaboracionWorld({ on: [], collaborators: ['irene'] });
    signIn('marta');
    expect(await write({ body: 'Hola' })).toMatchObject(NOT_FOUND);
    expect(actsCalled(session!)).toEqual([]);
    signIn(null);
    expect(await write({ body: 'Hola' })).toMatchObject(NOT_FOUND);
    expect(world.writes).toEqual([]);
  });

  it.each([
    [{ body: '   ' }, BODY_REQUIRED],
    [{}, BODY_REQUIRED],
    [{ body: 7 }, BODY_REQUIRED],
    [undefined, BODY_REQUIRED],
    [{ body: 'x'.repeat(4001) }, BODY_TOO_LONG],
    [{ body: 'Hola', promesaId: 'x' }, 'No se pudo leer tu comentario. Vuelve a abrir la conversación e inténtalo de nuevo.'],
    [{ body: 'Hola', part: 'titulo' }, 'No se pudo leer tu comentario. Vuelve a abrir la conversación e inténtalo de nuevo.'],
    [{ body: 'Hola', replyTo: 'x' }, 'No se pudo leer tu comentario. Vuelve a abrir la conversación e inténtalo de nuevo.'],
  ])('a body that does not validate (%j): 400 with a sentence, no database call', async (body, sentence) => {
    signIn('marta');
    expect(await write(body)).toMatchObject({ status: 400, body: { error: sentence } });
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('a text holding a NUL character (U+0000): the not-a-text 400, no database call', async () => {
    signIn('marta');
    const answer = await write({ body: 'Ho\u0000la' });
    expect(answer.status).toBe(400);
    expect(answer.body).toEqual({ error: BODY_REQUIRED });
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('4000 characters after trimming pass', async () => {
    signIn('marta');
    expect((await write({ body: `  ${'x'.repeat(4000)}  ` })).status).toBe(200);
  });

  it('a failed door or act: 500 with the general sentence, never the database text', async () => {
    signIn('marta', { errors: { diseno_can_read_comments: { code: '57014', message: 'timeout' } } });
    expect(await write({ body: 'Hola' })).toMatchObject({ status: 500, body: { error: GENERAL } });
    expect(actsCalled(session!)).toEqual([]);
    signIn('marta', { errors: { diseno_comment_write: { code: 'XX000', message: 'internal detail' } } });
    const answer = await write({ body: 'Hola' });
    expect(answer).toMatchObject({ status: 500, body: { error: GENERAL } });
    expect(JSON.stringify(answer.body)).not.toContain('internal');
    signIn('marta', { answers: { diseno_comment_write: { id: 'x' } } });
    expect(await write({ body: 'Hola' })).toMatchObject({ status: 500, body: { error: GENERAL } });
  });
});

describe('PATCH and DELETE: the author’s own comment', () => {
  let irenes: string;
  beforeEach(() => {
    irenes = seedComment(world, 'irene', 'Primera versión', PR_DRAFT);
  });

  it('Irene edits it (trimmed), then deletes it; the thread shows it deleted, without text', async () => {
    signIn('irene');
    const edited = await edit(irenes.toUpperCase(), { body: '  Segunda versión ' });
    expect(edited).toMatchObject({ status: 200, body: { comment_id: irenes, edited_at: expect.any(String) } });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_comment_edit', { p_comment_id: irenes, p_body: 'Segunda versión' });
    expect(edited.headers['cache-control']).toBe('private, no-store');
    const deleted = await del(irenes);
    expect(deleted).toMatchObject({ status: 200, body: { comment_id: irenes, deleted_at: expect.any(String) } });
    expect((await del(irenes)).status).toBe(200);
    signIn('marta');
    expect((await thread(PR_DRAFT)).body.comments).toEqual([expect.objectContaining({ comment_id: irenes, deleted: true, body: null })]);
    expect(world.writes).toEqual([`edit:${irenes}`, `delete:${irenes}`]);
  });

  it('the same text: the database writes nothing and edited_at stays null', async () => {
    signIn('irene');
    expect(await edit(irenes, { body: 'Primera versión' })).toMatchObject({ status: 200, body: { comment_id: irenes, edited_at: null } });
    expect(world.writes).toEqual([]);
  });

  it('a deleted comment cannot be edited or resolved: 409 with its sentence', async () => {
    signIn('irene');
    await del(irenes);
    expect(await edit(irenes, { body: 'otra' })).toMatchObject({ status: 409, body: { error: DELETED, code: 'comment_deleted' } });
    signIn('marta');
    expect(await resolve(irenes)).toMatchObject({ status: 409, body: { error: DELETED, code: 'comment_deleted' } });
  });

  it('Marta (not the author) and everyone else: 404 on edit and delete, nothing written', async () => {
    for (const who of ['marta', 'bruno', 'lucia', 'carla', 'ana', 'sofia', 'nora', 'hugo', 'mario'] as Who[]) {
      signIn(who);
      expect(await edit(irenes, { body: 'cambio' })).toMatchObject(NOT_FOUND);
      expect(await del(irenes)).toMatchObject(NOT_FOUND);
    }
    expect(world.writes).toEqual([]);
  });

  it('a body that does not validate: 400 with a sentence before any database call', async () => {
    signIn('irene');
    expect(await edit(irenes, { body: ' ' })).toMatchObject({ status: 400, body: { error: BODY_REQUIRED } });
    expect(await edit(irenes, {})).toMatchObject({ status: 400, body: { error: BODY_REQUIRED } });
    expect(await edit(irenes, { body: 'x'.repeat(4001) })).toMatchObject({ status: 400, body: { error: BODY_TOO_LONG } });
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('an edit holding a NUL character (U+0000): the not-a-text 400 before any database call', async () => {
    signIn('irene');
    const answer = await edit(irenes, { body: 'cam\u0000bio' });
    expect(answer.status).toBe(400);
    expect(answer.body).toEqual({ error: BODY_REQUIRED });
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('the database’s own text refusals map to their sentences (a race)', async () => {
    signIn('irene', { errors: { diseno_comment_edit: { code: '22023', message: 'body_too_long' } } });
    expect(await edit(irenes, { body: 'x' })).toMatchObject({ status: 400, body: { error: BODY_TOO_LONG, code: 'body_too_long' } });
    signIn('irene', { errors: { diseno_comment_edit: { code: '22023', message: 'body_required' } } });
    expect(await edit(irenes, { body: 'x' })).toMatchObject({ status: 400, body: { error: BODY_REQUIRED, code: 'body_required' } });
  });

  it.each([['x'], [''], [[PR_DRAFT, PR_MADE]], [undefined]])('a malformed comment id (%j): 404, nobody asked', async (commentId) => {
    signIn('irene');
    expect(await edit(commentId, { body: 'x' })).toMatchObject(NOT_FOUND);
    expect(await del(commentId)).toMatchObject(NOT_FOUND);
    expect(await resolve(commentId)).toMatchObject(NOT_FOUND);
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
  });

  it('a comment that does not exist, the school off, signed out: 404', async () => {
    signIn('irene');
    expect(await edit(PR_NONE, { body: 'x' })).toMatchObject(NOT_FOUND);
    expect(await del(PR_NONE)).toMatchObject(NOT_FOUND);
    world.on.clear();
    signIn('irene');
    expect(await edit(irenes, { body: 'x' })).toMatchObject(NOT_FOUND);
    expect(await del(irenes)).toMatchObject(NOT_FOUND);
    signIn(null);
    expect(await del(irenes)).toMatchObject(NOT_FOUND);
    expect(world.writes).toEqual([]);
  });
});

describe('POST /resolver: only the person a cargo', () => {
  it('S19b and others: nobody but Marta resolves; nothing written', async () => {
    const c = seedComment(world, 'lucia', 'Comentario de la contraparte');
    for (const who of ['irene', 'bruno', 'lucia', 'carla', 'ana', 'sofia', 'nora', 'hugo', 'mario'] as Who[]) {
      signIn(who);
      expect(await resolve(c)).toMatchObject(NOT_FOUND);
    }
    world.on.clear();
    signIn('marta');
    expect(await resolve(c)).toMatchObject(NOT_FOUND);
    expect(world.writes).toEqual([]);
  });

  it('a failed act: 500 with the general sentence', async () => {
    const c = seedComment(world, 'irene', 'x');
    signIn('marta', { throws: ['diseno_comment_resolve'] });
    expect(await resolve(c)).toMatchObject({ status: 500, body: { error: GENERAL } });
  });
});

describe('S9: Bruno, removed, reaches no comment route; his comments stay with his name', () => {
  it('404 on every thread, write, edit, delete, resolve', async () => {
    const his = seedComment(world, 'bruno', 'Mi aporte', PR_DRAFT);
    world.collaborators = world.collaborators.filter((w) => w !== 'bruno');
    signIn('bruno');
    expect(await thread()).toMatchObject(NOT_FOUND);
    expect(await thread(PR_DRAFT)).toMatchObject(NOT_FOUND);
    expect(await write({ body: 'Hola' })).toMatchObject(NOT_FOUND);
    expect(await write({ promesaId: PR_DRAFT, body: 'Hola' })).toMatchObject(NOT_FOUND);
    expect(await edit(his, { body: 'cambio' })).toMatchObject(NOT_FOUND);
    expect(await del(his)).toMatchObject(NOT_FOUND);
    expect(await resolve(his)).toMatchObject(NOT_FOUND);
    expect(world.writes).toEqual([]);
    signIn('marta');
    expect((await thread(PR_DRAFT)).body.comments).toEqual([
      expect.objectContaining({ comment_id: his, author_name: 'Bruno Lagos', body: 'Mi aporte', mine: false }),
    ]);
  });
});

describe('other methods', () => {
  it.each([['PUT'], ['PATCH'], ['DELETE']])('/comentarios %s: 405 with Allow, nothing asked', async (method) => {
    signIn('marta');
    const answer = await call(threadHandler, { id: D_5A }, method, { body: 'x' });
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('GET, POST');
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
  });

  it.each([['GET'], ['POST'], ['PUT']])('/comentarios/[commentId] %s: 405 with Allow', async (method) => {
    signIn('marta');
    const answer = await call(commentHandler, { commentId: PR_NONE }, method, { body: 'x' });
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('PATCH, DELETE');
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it.each([['GET'], ['PATCH'], ['DELETE']])('/comentarios/[commentId]/resolver %s: 405 with Allow', async (method) => {
    signIn('marta');
    const answer = await call(resolveHandler, { commentId: PR_NONE }, method);
    expect(answer).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
    expect(answer.headers.allow).toBe('POST');
    expect(session!.rpc).not.toHaveBeenCalled();
  });
});
