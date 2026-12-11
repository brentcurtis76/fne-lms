/**
 * Diseño 2027, release 3: the browser's fetchers of the people and comments routes
 * (`lib/diseno/colaboracion/client.ts`) with `fetch` faked: each route, each status, a network failure, and the search's
 * two-character floor. Invented ids and names.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addPeople,
  deleteComment,
  editComment,
  fetchComments,
  fetchPeople,
  removePerson,
  resolveComment,
  searchCandidates,
  writeComment,
} from '../../../../lib/diseno/colaboracion/client';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const PROMESA = '0d5a0000-0000-4000-8000-000000000001';
const MARTA = '0b5a0000-0000-4000-8000-000000000001';
const IRENE = '0b5a0000-0000-4000-8000-000000000002';
const BRUNO = '0b5a0000-0000-4000-8000-000000000003';
const COMMENT = '0c5a0000-0000-4000-8000-000000000001';

let next: { status: number; body?: unknown } | 'throw';
const fetchMock = vi.fn(async (..._args: unknown[]) => {
  void _args;
  if (next === 'throw') throw new Error('network');
  const answer = next;
  return {
    status: answer.status,
    json: async () => {
      if (answer.body === undefined) throw new Error('no json');
      return answer.body;
    },
  } as Response;
});

const call = (i = 0) => ({ url: fetchMock.mock.calls[i][0] as string, init: fetchMock.mock.calls[i][1] as RequestInit });
const sent = (i = 0) => JSON.parse(call(i).init.body as string);

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

/** Every act: 404 not_found, a 500 failed, a throw failed. */
async function commonFailures(run: () => Promise<unknown>) {
  next = { status: 404, body: { error: 'No encontrado' } };
  expect(await run()).toEqual({ kind: 'not_found' });
  next = { status: 500, body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' } };
  expect(await run()).toEqual({ kind: 'failed', message: 'No se pudo completar la acción. Inténtalo de nuevo.' });
  next = { status: 200, body: 'nada' };
  expect(await run()).toEqual({ kind: 'failed' });
  next = 'throw';
  expect(await run()).toEqual({ kind: 'failed' });
}

const PEOPLE = {
  diseno_id: DISENO,
  subject_kind: 'course',
  subject_label: '5 BASICO A',
  a_cargo: { person_id: MARTA, name: 'Marta Ríos', role: 'docente' },
  contraparte: null,
  collaborators: [{ person_id: IRENE, name: 'Irene Soto', role: 'docente', added_at: '2026-12-11T10:00:00Z', email: 'no@ejemplo.cl' }],
  can_manage: true,
  can_leave: false,
};

describe('people', () => {
  it('fetchPeople GETs the people route and keeps only the known keys (never an email)', async () => {
    next = { status: 200, body: PEOPLE };
    const result = await fetchPeople(DISENO);
    expect(call().url).toBe(`/api/diseno/cursos/${DISENO}/personas`);
    expect(call().init.method).toBe('GET');
    expect(result.kind).toBe('ok');
    expect(JSON.stringify(result)).not.toContain('ejemplo.cl');
    if (result.kind === 'ok') {
      expect(result.data.collaborators).toEqual([{ person_id: IRENE, name: 'Irene Soto', role: 'docente', added_at: '2026-12-11T10:00:00Z' }]);
      expect(result.data.can_manage).toBe(true);
    }
    await commonFailures(() => fetchPeople(DISENO));
  });

  it('addPeople POSTs { personIds }; a 400 is the route sentence', async () => {
    next = { status: 200, body: { diseno_id: DISENO, added: [IRENE], skipped: [BRUNO] } };
    expect(await addPeople(DISENO, [IRENE, BRUNO])).toEqual({ kind: 'ok', data: { diseno_id: DISENO, added: [IRENE], skipped: [BRUNO] } });
    expect(call().init.method).toBe('POST');
    expect(sent()).toEqual({ personIds: [IRENE, BRUNO] });
    next = {
      status: 400,
      body: { error: 'Una de las personas que elegiste no se puede agregar: necesita un rol activo en tu colegio. Elige solo personas de la lista.', code: 'person_not_eligible' },
    };
    expect(await addPeople(DISENO, [IRENE])).toEqual({
      kind: 'refused',
      status: 400,
      code: 'person_not_eligible',
      message: 'Una de las personas que elegiste no se puede agregar: necesita un rol activo en tu colegio. Elige solo personas de la lista.',
    });
    await commonFailures(() => addPeople(DISENO, [IRENE]));
  });

  it('removePerson DELETEs the person address and tells «removed» from «left»', async () => {
    next = { status: 200, body: { diseno_id: DISENO, person_id: BRUNO, removal: 'removed' } };
    expect(await removePerson(DISENO, BRUNO)).toEqual({ kind: 'ok', data: { diseno_id: DISENO, person_id: BRUNO, removal: 'removed' } });
    expect(call().url).toBe(`/api/diseno/cursos/${DISENO}/personas/${BRUNO}`);
    expect(call().init.method).toBe('DELETE');
    expect(call().init.body).toBeUndefined();
    next = { status: 200, body: { diseno_id: DISENO, person_id: IRENE, removal: 'gone' } };
    expect(await removePerson(DISENO, IRENE)).toEqual({ kind: 'failed' });
    await commonFailures(() => removePerson(DISENO, BRUNO));
  });

  it('searchCandidates asks nothing under two characters and encodes the query', async () => {
    expect(await searchCandidates(DISENO, ' i ')).toEqual({ kind: 'ok', data: { candidates: [] } });
    expect(fetchMock).not.toHaveBeenCalled();
    next = {
      status: 200,
      body: { candidates: [{ person_id: IRENE, name: 'Irene Soto', role: 'docente', group: 'comunidad' }, { person_id: BRUNO, name: 'Bruno Lagos', role: null, group: 'otro' }] },
    };
    const result = await searchCandidates(DISENO, ' ir é ');
    expect(call().url).toBe(`/api/diseno/cursos/${DISENO}/personas/buscar?q=${encodeURIComponent('ir é')}`);
    expect(result).toEqual({ kind: 'ok', data: { candidates: [{ person_id: IRENE, name: 'Irene Soto', role: 'docente', group: 'comunidad' }] } });
    next = { status: 400, body: { error: 'Escribe un nombre o un correo para buscar.' } };
    expect(await searchCandidates(DISENO, 'ire')).toEqual({ kind: 'refused', status: 400, message: 'Escribe un nombre o un correo para buscar.' });
    await commonFailures(() => searchCandidates(DISENO, 'ire'));
  });
});

describe('comments', () => {
  const THREAD = {
    diseno_id: DISENO,
    promesa_id: null,
    can_write: true,
    can_resolve: false,
    comments: [
      {
        comment_id: COMMENT,
        author_name: 'Bruno Lagos',
        mine: false,
        body: 'texto que no debe quedar',
        deleted: true,
        part: 'hito',
        part_key: PROMESA,
        reply_to: null,
        created_at: '2026-12-12T10:00:00Z',
        edited_at: null,
        resolved_at: null,
        resolved_by_name: null,
      },
    ],
  };

  it('fetchComments reads the course thread, or a promesa thread with ?promesa=; a deleted text is never kept', async () => {
    next = { status: 200, body: THREAD };
    const result = await fetchComments(DISENO);
    expect(call().url).toBe(`/api/diseno/cursos/${DISENO}/comentarios`);
    expect(result.kind === 'ok' && result.data.comments[0].body).toBeNull();
    expect(JSON.stringify(result)).not.toContain('texto que no debe quedar');
    next = { status: 200, body: { ...THREAD, promesa_id: PROMESA } };
    await fetchComments(DISENO, PROMESA);
    expect(call(1).url).toBe(`/api/diseno/cursos/${DISENO}/comentarios?promesa=${PROMESA}`);
    await commonFailures(() => fetchComments(DISENO));
  });

  it('writeComment POSTs the whole body with nulls; a 400 is the route sentence', async () => {
    next = { status: 200, body: { comment_id: COMMENT } };
    expect(await writeComment(DISENO, { promesaId: PROMESA, part: 'hito', partKey: PROMESA, body: 'Hola' })).toEqual({
      kind: 'ok',
      data: { comment_id: COMMENT },
    });
    expect(call().url).toBe(`/api/diseno/cursos/${DISENO}/comentarios`);
    expect(sent()).toEqual({ promesaId: PROMESA, part: 'hito', partKey: PROMESA, body: 'Hola', replyTo: null });
    next = { status: 400, body: { error: 'Tu comentario es demasiado largo: puede tener hasta 4000 caracteres.', code: 'body_too_long' } };
    expect(await writeComment(DISENO, { body: 'x' })).toEqual({
      kind: 'refused',
      status: 400,
      code: 'body_too_long',
      message: 'Tu comentario es demasiado largo: puede tener hasta 4000 caracteres.',
    });
    await commonFailures(() => writeComment(DISENO, { body: 'x' }));
  });

  it('editComment PATCHes { body }; a 409 is the route sentence', async () => {
    next = { status: 200, body: { comment_id: COMMENT, edited_at: '2026-12-12T11:00:00Z' } };
    expect(await editComment(COMMENT, 'Nuevo')).toEqual({ kind: 'ok', data: { comment_id: COMMENT, edited_at: '2026-12-12T11:00:00Z' } });
    expect(call().url).toBe(`/api/diseno/comentarios/${COMMENT}`);
    expect(call().init.method).toBe('PATCH');
    expect(sent()).toEqual({ body: 'Nuevo' });
    next = { status: 409, body: { error: 'Ese comentario fue eliminado, así que ya no se puede cambiar.', code: 'comment_deleted' } };
    expect(await editComment(COMMENT, 'x')).toMatchObject({ kind: 'refused', status: 409 });
    await commonFailures(() => editComment(COMMENT, 'x'));
  });

  it('deleteComment DELETEs the comment address', async () => {
    next = { status: 200, body: { comment_id: COMMENT, deleted_at: '2026-12-12T11:00:00Z' } };
    expect(await deleteComment(COMMENT)).toEqual({ kind: 'ok', data: { comment_id: COMMENT, deleted_at: '2026-12-12T11:00:00Z' } });
    expect(call().init.method).toBe('DELETE');
    await commonFailures(() => deleteComment(COMMENT));
  });

  it('resolveComment POSTs to /resolver with no body', async () => {
    next = { status: 200, body: { comment_id: COMMENT, resolved_at: '2026-12-12T11:00:00Z', resolved_by_name: 'Marta Ríos' } };
    expect(await resolveComment(COMMENT)).toEqual({
      kind: 'ok',
      data: { comment_id: COMMENT, resolved_at: '2026-12-12T11:00:00Z', resolved_by_name: 'Marta Ríos' },
    });
    expect(call().url).toBe(`/api/diseno/comentarios/${COMMENT}/resolver`);
    expect(call().init.method).toBe('POST');
    expect(call().init.body).toBeUndefined();
    next = { status: 409, body: { error: 'Ese comentario fue eliminado, así que ya no se puede cambiar.', code: 'comment_deleted' } };
    expect(await resolveComment(COMMENT)).toMatchObject({ kind: 'refused', status: 409 });
    await commonFailures(() => resolveComment(COMMENT));
  });
});
