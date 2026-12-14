// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: one thread of comments (`Conversacion`) with `fetch` faked by address (PRD 8.7; S8, S9,
 * S19b). The two threads' addresses and titles; order, author, day, text, answers; a deleted comment's text is not in
 * the document; «Resuelto» in words; write, answer, edit, delete (after a confirmation) and resolve only where the
 * answer says; the route's sentences; a 404 renders nothing. Invented people.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Conversacion, { sobreText } from '../../../../../components/gestor-nuevo/diseno/conversacion/Conversacion';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const PROMESA = '0d5a0000-0000-4000-8000-000000000001';
const HITO = '0e5a0000-0000-4000-8000-000000000004';
const C1 = '0c5a0000-0000-4000-8000-000000000001';
const C2 = '0c5a0000-0000-4000-8000-000000000002';
const C3 = '0c5a0000-0000-4000-8000-000000000003';
const C4 = '0c5a0000-0000-4000-8000-000000000004';

type Answer = { status: number; body: unknown; wait?: Promise<void> } | 'throw';
let routes: Record<string, Answer[]>;
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const key = `${init?.method ?? 'GET'} ${url}`;
  const list = routes[key];
  const next = list && list.length > 1 ? list.shift()! : list?.[0] ?? { status: 404, body: { error: 'No encontrado' } };
  if (next === 'throw') throw new Error('network');
  if (next.wait) await next.wait;
  return { status: next.status, json: async () => next.body } as Response;
});

const COURSE_URL = `/api/diseno/cursos/${DISENO}/comentarios`;
const PROMESA_URL = `${COURSE_URL}?promesa=${PROMESA}`;

const comment = (id: string, extra: Record<string, unknown> = {}) => ({
  comment_id: id,
  author_name: 'Irene Soto',
  mine: false,
  body: `Texto ${id.slice(-1)}`,
  deleted: false,
  part: null,
  part_key: null,
  reply_to: null,
  created_at: '2026-12-12T15:00:00Z',
  edited_at: null,
  resolved_at: null,
  resolved_by_name: null,
  ...extra,
});

const thread = (extra: Record<string, unknown> = {}) => ({
  diseno_id: DISENO,
  promesa_id: null,
  can_write: false,
  can_resolve: false,
  comments: [
    comment(C1, { part: 'hito', part_key: HITO, resolved_at: '2026-12-13T15:00:00Z', resolved_by_name: 'Marta Ríos' }),
    comment(C2, { author_name: 'Marta Ríos', reply_to: C1, body: 'Gracias, Irene.' }),
    comment(C3, { author_name: 'Bruno Lagos', deleted: true, body: null }),
    comment(C4, { mine: true, body: 'Mi comentario' }),
  ],
  ...extra,
});

async function show(props: Partial<React.ComponentProps<typeof Conversacion>> = {}) {
  let container!: HTMLElement;
  await act(async () => {
    ({ container } = render(<Conversacion disenoId={DISENO} {...props} />));
  });
  return container;
}

const item = (id: string) => screen.getAllByTestId('comentario').find((c) => c.getAttribute('data-comment-id') === id)!;

beforeEach(() => {
  routes = {};
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Conversacion', () => {
  it('«Conversación del curso» reads the course thread once, in order, with author, day and text', async () => {
    routes[`GET ${COURSE_URL}`] = [{ status: 200, body: thread() }];
    await show();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(COURSE_URL);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('Conversación del curso');
    const all = screen.getAllByTestId('comentario').map((c) => c.getAttribute('data-comment-id'));
    expect(all).toEqual([C1, C2, C3, C4]);
    expect(within(item(C1)).getAllByTestId('comentario-autor')[0].textContent).toBe('Irene Soto');
    expect(within(item(C1)).getAllByTestId('comentario-dia')[0].textContent).toBe('12 de diciembre de 2026');
    expect(within(item(C1)).getAllByTestId('comentario-texto')[0].textContent).toBe('Texto 1');
    // The answer sits under the comment it answers.
    expect(within(item(C1)).getByText('Gracias, Irene.')).toBeTruthy();
  });

  it('the thread without a promesa is «Conversación de la vía» on a school vía; a course keeps its title', async () => {
    routes[`GET ${COURSE_URL}`] = [{ status: 200, body: thread() }];
    await show({ subjectKind: 'via' });
    const heading = screen.getByRole('heading', { level: 2 }).textContent;
    expect(heading).toContain('Conversación de la vía');
    expect(heading).not.toContain('curso');
    cleanup();
    routes[`GET ${COURSE_URL}`] = [{ status: 200, body: thread() }];
    await show({ subjectKind: 'course' });
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('Conversación del curso');
  });

  it('a promesa thread reads ?promesa= and is titled «Comentarios»; «Sobre» uses the page labels', async () => {
    routes[`GET ${PROMESA_URL}`] = [{ status: 200, body: thread({ promesa_id: PROMESA }) }];
    await show({ promesaId: PROMESA, partes: [{ part: 'hito', partKey: HITO, label: 'Hito 4' }] });
    expect(fetchMock.mock.calls[0][0]).toBe(PROMESA_URL);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('Comentarios');
    expect(within(item(C1)).getByTestId('comentario-sobre').textContent).toBe('Sobre: Hito 4');
    expect(sobreText({ part: 'hito', part_key: HITO })).toBe('Sobre: Un hito');
    expect(sobreText({ part: 'niveles', part_key: null })).toBe('Sobre: Niveles');
    expect(sobreText({ part: null, part_key: null })).toBeNull();
  });

  it('a deleted comment shows «Comentario eliminado» and its text is not in the document', async () => {
    routes[`GET ${COURSE_URL}`] = [
      { status: 200, body: thread({ comments: [comment(C3, { author_name: 'Bruno Lagos', deleted: true, body: 'NO DEBE VERSE' })] }) },
    ];
    const container = await show();
    expect(within(item(C3)).getByTestId('comentario-eliminado').textContent).toBe('Comentario eliminado');
    expect(within(item(C3)).getByTestId('comentario-autor').textContent).toBe('Bruno Lagos');
    expect(container.textContent).not.toContain('NO DEBE VERSE');
    expect(within(item(C3)).queryAllByRole('button')).toHaveLength(0);
  });

  it('a resolved comment says «Resuelto» in words, and who marked it', async () => {
    routes[`GET ${COURSE_URL}`] = [{ status: 200, body: thread() }];
    await show();
    expect(within(item(C1)).getByTestId('comentario-resuelto').textContent).toBe('Resuelto');
    expect(within(item(C1)).getByTestId('comentario-resuelto-por').textContent).toBe(
      'Marcado como resuelto por Marta Ríos el 13 de diciembre de 2026.'
    );
  });

  it('a reader who may not write (Sofía, S19b): no field and no button but on their own comments', async () => {
    routes[`GET ${COURSE_URL}`] = [{ status: 200, body: thread({ comments: [comment(C1)] }) }];
    await show();
    expect(screen.queryByTestId('conversacion-escribir')).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('a writer (Irene, S8): the field, «Responder»; «Editar» and «Eliminar» only on her own; no «Marcar como resuelto»', async () => {
    routes[`GET ${COURSE_URL}`] = [{ status: 200, body: thread({ can_write: true }) }];
    await show();
    expect(screen.getByTestId('conversacion-escribir')).toBeTruthy();
    expect(screen.getByLabelText('Escribe un comentario')).toBeTruthy();
    expect(within(screen.getByTestId('conversacion-escribir')).getByRole('button').textContent).toBe('Comentar');
    expect(screen.getAllByTestId('comentario-editar')).toHaveLength(1);
    expect(within(item(C4)).getByTestId('comentario-editar')).toBeTruthy();
    expect(screen.getAllByTestId('comentario-eliminar')).toHaveLength(1);
    expect(screen.queryByTestId('comentario-resolver')).toBeNull();
    expect(within(item(C1)).getAllByTestId('comentario-responder')).toHaveLength(1);
  });

  it('the person a cargo resolves an open comment (S8)', async () => {
    routes[`GET ${COURSE_URL}`] = [
      { status: 200, body: thread({ can_write: true, can_resolve: true }) },
      {
        status: 200,
        body: thread({ can_write: true, can_resolve: true, comments: [comment(C4, { mine: true, resolved_at: '2026-12-13T15:00:00Z', resolved_by_name: 'Marta Ríos' })] }),
      },
    ];
    routes[`POST /api/diseno/comentarios/${C4}/resolver`] = [
      { status: 200, body: { comment_id: C4, resolved_at: '2026-12-13T15:00:00Z', resolved_by_name: 'Marta Ríos' } },
    ];
    await show();
    // Already resolved: no button there.
    expect(within(item(C1)).queryByTestId('comentario-resolver')).toBeNull();
    const button = within(item(C4)).getByTestId('comentario-resolver');
    expect(button.textContent).toBe('Marcar como resuelto');
    await act(async () => {
      fireEvent.click(button);
    });
    expect(fetchMock.mock.calls.some((c) => c[0] === `/api/diseno/comentarios/${C4}/resolver`)).toBe(true);
    expect(within(item(C4)).getByTestId('comentario-resuelto').textContent).toBe('Resuelto');
  });

  it('writing: empty is refused at home; a refusal shows the route sentence; success reads again', async () => {
    routes[`GET ${PROMESA_URL}`] = [
      { status: 200, body: thread({ promesa_id: PROMESA, can_write: true, comments: [] }) },
      { status: 200, body: thread({ promesa_id: PROMESA, can_write: true, comments: [comment(C1, { mine: true, body: 'Hola' })] }) },
    ];
    routes[`POST ${COURSE_URL}`] = [
      { status: 400, body: { error: 'Tu comentario es demasiado largo: puede tener hasta 4000 caracteres.', code: 'body_too_long' } },
      { status: 200, body: { comment_id: C1 } },
    ];
    await show({ promesaId: PROMESA, partes: [{ part: 'hito', partKey: HITO, label: 'Hito 4' }] });
    expect(screen.getByTestId('conversacion-vacia').textContent).toBe('Aún no hay comentarios.');
    await act(async () => {
      fireEvent.click(screen.getByTestId('conversacion-escribir-enviar'));
    });
    expect(screen.getByText('Escribe tu comentario antes de enviarlo.')).toBeTruthy();
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(false);

    fireEvent.change(screen.getByTestId('conversacion-escribir-texto'), { target: { value: '  largo  ' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('conversacion-escribir-enviar'));
    });
    expect(screen.getByText('Tu comentario es demasiado largo: puede tener hasta 4000 caracteres.')).toBeTruthy();

    fireEvent.change(screen.getByTestId('conversacion-escribir-texto'), { target: { value: 'Hola' } });
    fireEvent.change(screen.getByTestId('conversacion-escribir-sobre'), { target: { value: '0' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('conversacion-escribir-enviar'));
    });
    const posts = fetchMock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST');
    expect(JSON.parse((posts[0][1] as RequestInit).body as string)).toEqual({
      promesaId: PROMESA,
      part: null,
      partKey: null,
      body: 'largo',
      replyTo: null,
    });
    expect(JSON.parse((posts[1][1] as RequestInit).body as string)).toEqual({
      promesaId: PROMESA,
      part: 'hito',
      partKey: HITO,
      body: 'Hola',
      replyTo: null,
    });
    expect(within(item(C1)).getByTestId('comentario-texto').textContent).toBe('Hola');
  });

  it('answering sends replyTo', async () => {
    routes[`GET ${COURSE_URL}`] = [{ status: 200, body: thread({ can_write: true }) }];
    routes[`POST ${COURSE_URL}`] = [{ status: 200, body: { comment_id: C2 } }];
    await show();
    fireEvent.click(within(item(C4)).getByTestId('comentario-responder'));
    expect(screen.getByLabelText('Responde a Irene Soto')).toBeTruthy();
    fireEvent.change(screen.getByTestId('comentario-respuesta-form-texto'), { target: { value: 'De acuerdo' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('comentario-respuesta-form-enviar'));
    });
    const post = fetchMock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST')!;
    expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({
      promesaId: null,
      part: null,
      partKey: null,
      body: 'De acuerdo',
      replyTo: C4,
    });
  });

  it('editing one\'s own comment PATCHes the new text', async () => {
    routes[`GET ${COURSE_URL}`] = [{ status: 200, body: thread({ can_write: true }) }];
    routes[`PATCH /api/diseno/comentarios/${C4}`] = [{ status: 200, body: { comment_id: C4, edited_at: '2026-12-13T10:00:00Z' } }];
    await show();
    fireEvent.click(within(item(C4)).getByTestId('comentario-editar'));
    const box = screen.getByTestId('comentario-editar-form-texto') as HTMLTextAreaElement;
    expect(box.value).toBe('Mi comentario');
    fireEvent.change(box, { target: { value: 'Mi comentario corregido' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('comentario-editar-form-enviar'));
    });
    const patch = fetchMock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'PATCH')!;
    expect(JSON.parse((patch[1] as RequestInit).body as string)).toEqual({ body: 'Mi comentario corregido' });
  });

  it('deleting asks first in the kit window, never the browser', async () => {
    routes[`GET ${COURSE_URL}`] = [
      { status: 200, body: thread({ can_write: true }) },
      { status: 200, body: thread({ can_write: true, comments: [comment(C4, { mine: true, deleted: true, body: null })] }) },
    ];
    routes[`DELETE /api/diseno/comentarios/${C4}`] = [{ status: 200, body: { comment_id: C4, deleted_at: '2026-12-13T10:00:00Z' } }];
    const confirmSpy = vi.spyOn(window, 'confirm');
    await show();
    fireEvent.click(within(item(C4)).getByTestId('comentario-eliminar'));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('conversacion-eliminar').textContent).toContain('¿Eliminar tu comentario?');
    await act(async () => {
      fireEvent.click(screen.getByTestId('conversacion-eliminar-confirm'));
    });
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'DELETE')).toBe(true);
    expect(within(item(C4)).getByTestId('comentario-eliminado').textContent).toBe('Comentario eliminado');
    expect(screen.queryByText('Mi comentario')).toBeNull();
  });

  it('a refused act shows the route sentence', async () => {
    routes[`GET ${COURSE_URL}`] = [{ status: 200, body: thread({ can_write: true, can_resolve: true }) }];
    routes[`POST /api/diseno/comentarios/${C4}/resolver`] = [
      { status: 409, body: { error: 'Ese comentario fue eliminado, así que ya no se puede cambiar.', code: 'comment_deleted' } },
    ];
    await show();
    await act(async () => {
      fireEvent.click(within(item(C4)).getByTestId('comentario-resolver'));
    });
    expect(screen.getByTestId('conversacion-rechazo').textContent).toBe('Ese comentario fue eliminado, así que ya no se puede cambiar.');
  });

  it('while a comment is sent and the thread read again, the field and «Sobre» are held; what was typed stays until then', async () => {
    let answerPost!: () => void;
    let answerRead!: () => void;
    const postAnswered = new Promise<void>((resolve) => (answerPost = resolve));
    const readAnswered = new Promise<void>((resolve) => (answerRead = resolve));
    routes[`GET ${PROMESA_URL}`] = [
      { status: 200, body: thread({ promesa_id: PROMESA, can_write: true, comments: [] }) },
      {
        status: 200,
        body: thread({ promesa_id: PROMESA, can_write: true, comments: [comment(C1, { mine: true, body: 'Hola' })] }),
        wait: readAnswered,
      },
    ];
    routes[`POST ${COURSE_URL}`] = [{ status: 200, body: { comment_id: C1 }, wait: postAnswered }];
    await show({ promesaId: PROMESA, partes: [{ part: 'hito', partKey: HITO, label: 'Hito 4' }] });
    const box = () => screen.getByTestId('conversacion-escribir-texto') as HTMLTextAreaElement;
    const sobre = () => screen.getByTestId('conversacion-escribir-sobre') as HTMLSelectElement;
    fireEvent.change(box(), { target: { value: 'Hola' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('conversacion-escribir-enviar'));
    });
    // The request is under way: nothing can be typed or chosen.
    expect(box().disabled).toBe(true);
    expect(sobre().disabled).toBe(true);
    expect(box().value).toBe('Hola');
    await act(async () => {
      answerPost();
    });
    // The thread is being read again: still held.
    expect(fetchMock.mock.calls.filter((c) => c[0] === PROMESA_URL)).toHaveLength(2);
    expect(box().disabled).toBe(true);
    expect(sobre().disabled).toBe(true);
    await act(async () => {
      answerRead();
    });
    expect(box().disabled).toBe(false);
    expect(sobre().disabled).toBe(false);
    expect(box().value).toBe('');
    expect(within(item(C1)).getByTestId('comentario-texto').textContent).toBe('Hola');
  });

  it('an answer and an edit being sent hold their own field', async () => {
    let answerPost!: () => void;
    let answerPatch!: () => void;
    const postAnswered = new Promise<void>((resolve) => (answerPost = resolve));
    const patchAnswered = new Promise<void>((resolve) => (answerPatch = resolve));
    routes[`GET ${COURSE_URL}`] = [{ status: 200, body: thread({ can_write: true }) }];
    routes[`POST ${COURSE_URL}`] = [{ status: 200, body: { comment_id: C2 }, wait: postAnswered }];
    routes[`PATCH /api/diseno/comentarios/${C4}`] = [
      { status: 200, body: { comment_id: C4, edited_at: '2026-12-13T10:00:00Z' }, wait: patchAnswered },
    ];
    await show();
    fireEvent.click(within(item(C1)).getByTestId('comentario-responder'));
    fireEvent.change(screen.getByTestId('comentario-respuesta-form-texto'), { target: { value: 'De acuerdo' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('comentario-respuesta-form-enviar'));
    });
    expect((screen.getByTestId('comentario-respuesta-form-texto') as HTMLTextAreaElement).disabled).toBe(true);
    await act(async () => {
      answerPost();
    });
    expect(screen.queryByTestId('comentario-respuesta-form')).toBeNull();

    fireEvent.click(within(item(C4)).getByTestId('comentario-editar'));
    fireEvent.change(screen.getByTestId('comentario-editar-form-texto'), { target: { value: 'Corregido' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('comentario-editar-form-enviar'));
    });
    expect((screen.getByTestId('comentario-editar-form-texto') as HTMLTextAreaElement).disabled).toBe(true);
    await act(async () => {
      answerPatch();
    });
    expect(screen.queryByTestId('comentario-editar-form')).toBeNull();
  });

  it('a 404 (audience, equipo directivo, consultores) renders nothing at all: no title, no box', async () => {
    routes[`GET ${PROMESA_URL}`] = [{ status: 404, body: { error: 'No encontrado' } }];
    const container = await show({ promesaId: PROMESA });
    expect(container.innerHTML).toBe('');
  });

  it('loading first; a failure with «Reintentar» reads again', async () => {
    routes[`GET ${COURSE_URL}`] = ['throw', { status: 200, body: thread() }];
    render(<Conversacion disenoId={DISENO} />);
    expect(screen.getByRole('status').textContent).toContain('Cargando los comentarios');
    await act(async () => {});
    expect(screen.getByTestId('conversacion-error-carga').textContent).toContain('No se pudieron cargar los comentarios.');
    await act(async () => {
      fireEvent.click(screen.getByTestId('conversacion-reintentar'));
    });
    expect(screen.getByTestId('conversacion')).toBeTruthy();
  });
});
