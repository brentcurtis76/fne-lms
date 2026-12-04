// @vitest-environment jsdom
/**
 * Release 6, the screen: the people picker with filters, the box for the page in view, the control for everyone
 * found, the button that names what it will do, the yes above the ask-again number, the ceiling, adding in groups
 * with a progress line, the summed result with the people left out, and a stop halfway (answered or lost).
 *
 * The server is a fake that answers the shapes of `lib/correos/people-wire.ts`. Invented people only
 * (addresses under example.test).
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';

import { PickPeople } from '../../components/correos/PickPeople';
import { isGroupAnswer, stopFor } from '../../components/correos/people-run';
import { NOUNS } from '../../lib/correos/labels';
import type { PeopleGroupAnswer, PeopleSetupAnswer } from '../../lib/correos/people-wire';

interface Row {
  id: string;
  email: string;
  grupo: 'a' | 'b';
}

interface Call {
  url: URL;
  method: string;
  body: Record<string, unknown> | undefined;
}

type Reply = Response | Promise<Response>;

const LISTS = [
  { id: '10000000-0000-4000-8000-000000000001', name: 'Lista Uno', archived_at: null },
  { id: '10000000-0000-4000-8000-000000000002', name: 'Lista Dos', archived_at: null },
];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function people(count: number): Row[] {
  return Array.from({ length: count }, (_, index) => {
    const n = String(index + 1).padStart(12, '0');
    return { id: `00000000-0000-4000-8000-${n}`, email: `persona${index + 1}@example.test`, grupo: index % 2 === 0 ? 'a' : 'b' };
  });
}

function setupOf(overrides: Partial<PeopleSetupAnswer['limits']> = {}, withFilters = true): PeopleSetupAnswer {
  return {
    filters: withFilters
      ? [{ key: 'grupo', label: 'Grupo', options: [{ value: 'a', label: 'Grupo A' }, { value: 'b', label: 'Grupo B' }] }]
      : [],
    limits: { groupSize: 250, ceiling: null, confirmAbove: 200, ...overrides },
  };
}

function matching(world: Row[], url: URL): Row[] {
  const q = url.searchParams.get('q') ?? '';
  const grupo = url.searchParams.get('f.grupo');
  return world.filter((row) => (!q || row.email.includes(q)) && (!grupo || row.grupo === grupo));
}

function countsFor(n: number, extra: Partial<PeopleGroupAnswer['counts']> = {}) {
  return { total: n, accepted: n, duplicate: 0, blocked: 0, left: 0, invalid: 0, contacts_created: n, memberships_created: n, ...extra };
}

/**
 * A fake route. `setup`, `step` (collect step size), and per-kind overrides that may answer later (a promise).
 * Every call is recorded.
 */
function serve({
  world,
  setup = setupOf(),
  step = 500,
  collect,
  post,
}: {
  world: Row[];
  setup?: PeopleSetupAnswer;
  step?: number;
  collect?: (call: Call, index: number) => Reply | undefined;
  post?: (call: Call, index: number) => Reply | undefined;
}) {
  const calls: Call[] = [];
  let collects = 0;
  let posts = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: { method?: string; body?: string }) => {
      const url = new URL(String(input), 'http://localhost');
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
      const call = { url, method, body };
      if (url.pathname === '/api/admin/correos/listas') return json({ lists: LISTS });
      calls.push(call);
      if (method === 'POST') {
        const custom = post?.(call, posts++);
        if (custom) return custom;
        const ids = (body?.user_ids ?? body?.lead_ids) as string[];
        return json({ counts: countsFor(ids.length), left_out: 0, asked: ids.length });
      }
      const view = url.searchParams.get('view');
      if (view === 'setup') return json(setup);
      if (view === 'collect') {
        const custom = collect?.(call, collects++);
        if (custom) return custom;
        const all = matching(world, url);
        const after = url.searchParams.get('after');
        const rest = after ? all.filter((row) => row.id > after) : all;
        const taken = rest.slice(0, step);
        if (taken.length === 0) return json({ ids: [], next: null, done: true, found: after ? null : all.length, read: 0 });
        return json({ ids: taken.map((row) => row.id), next: taken[taken.length - 1].id, done: false, found: after ? null : all.length, read: taken.length });
      }
      const all = matching(world, url);
      const page = Number(url.searchParams.get('page') ?? '1');
      return json({ items: all.slice((page - 1) * 25, page * 25), hidden: 0, total: all.length, page, pageSize: 25 });
    })
  );
  return calls;
}

function deferred() {
  let resolve!: (value: Response) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Response>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function renderUsers() {
  return render(
    <PickPeople<Row>
      api="/api/admin/correos/usuarios"
      idsField="user_ids"
      testPrefix="p"
      columns={[{ header: 'Correo', cell: (row) => row.email, primary: true }]}
      noun={NOUNS.usuario}
      searchLabel="Buscar usuarios"
      emptyTitle="Nadie"
      emptyDescription="Nadie coincide"
      rowLabel={(row) => row.email}
    />
  );
}

const counter = () => screen.getByTestId('p-elegidas').textContent;
const posts = (calls: Call[]) => calls.filter((call) => call.method === 'POST');
const collects = (calls: Call[]) => calls.filter((call) => call.url.searchParams.get('view') === 'collect');

async function ready(rows = 1) {
  await waitFor(() => expect(screen.getAllByTestId('p-fila')).toHaveLength(rows));
  await waitFor(() => expect(screen.getByTestId('p-todos')).toBeEnabled());
}

async function fillForm(prefix = 'p', basis = 'manual_verified', lists = ['Lista Uno']) {
  await waitFor(() => expect(screen.getAllByTestId(`${prefix}-lista`).length).toBeGreaterThan(0));
  for (const name of lists) {
    const box = screen.getAllByTestId(`${prefix}-lista`).find((element) => element.getAttribute('data-list-name') === name)!;
    fireEvent.click(box);
  }
  fireEvent.click(screen.getByTestId(`${prefix}-motivo-${basis}`));
  fireEvent.change(screen.getByTestId(`${prefix}-nota`), { target: { value: 'Nota inventada para la prueba.' } });
}

async function everyone() {
  fireEvent.click(screen.getByTestId('p-todos'));
  await waitFor(() => expect(screen.getByTestId('p-reuniendo').textContent).toBe(''));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the box at the top of the tick column', () => {
  it('ticks and unticks the page in view, and shows "partly" when only some are ticked', async () => {
    serve({ world: people(30) });
    renderUsers();
    await ready(25);
    const box = screen.getByTestId('p-todos-pagina') as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(box.indeterminate).toBe(false);

    fireEvent.click(screen.getAllByTestId('p-elegir')[0]);
    expect(counter()).toBe('Marcaste 1 persona.');
    expect(box.checked).toBe(false);
    expect(box.indeterminate).toBe(true);

    fireEvent.click(box);
    expect(counter()).toBe('Marcaste 25 personas.');
    expect(box.checked).toBe(true);
    expect(box.indeterminate).toBe(false);

    fireEvent.click(box);
    expect(counter()).toBe('Todavía no marcaste a nadie.');
  });
});

describe('the control for everyone found', () => {
  it('names the count found and ticks everyone over several collecting steps', async () => {
    const calls = serve({ world: people(30), step: 10 });
    renderUsers();
    await ready(25);
    expect(screen.getByTestId('p-todos')).toHaveTextContent('Marcar a todas las personas encontradas (30)');
    await everyone();
    expect(counter()).toBe('Marcaste 30 personas.');
    const steps = collects(calls);
    expect(steps).toHaveLength(4);
    expect(steps[0].url.searchParams.get('after')).toBeNull();
    expect(steps[0].url.searchParams.get('given')).toBeNull();
    expect(steps[1].url.searchParams.get('after')).toBe(people(30)[9].id);
    // Every later step says how many ids this collecting was given so far (the server's ceiling counts them).
    expect(steps.slice(1).map((step) => step.url.searchParams.get('given'))).toEqual(['10', '20', '30']);
    // Rows already seen show as ticked.
    expect((screen.getByTestId('p-todos-pagina') as HTMLInputElement).checked).toBe(true);
  });

  it('ticks add up across two filters, without counting anyone twice', async () => {
    const calls = serve({ world: people(30), step: 7 });
    renderUsers();
    await ready(25);
    fireEvent.change(screen.getByTestId('p-filtro-grupo'), { target: { value: 'a' } });
    await ready(15);
    await everyone();
    expect(counter()).toBe('Marcaste 15 personas.');
    expect(collects(calls).every((call) => call.url.searchParams.get('f.grupo') === 'a')).toBe(true);

    fireEvent.change(screen.getByTestId('p-filtro-grupo'), { target: { value: 'b' } });
    await ready(15);
    await everyone();
    expect(counter()).toBe('Marcaste 30 personas.');
    await everyone();
    expect(counter()).toBe('Marcaste 30 personas.');
  });

  it('a filter change gives the collecting up: its late answer ticks nobody', async () => {
    const late = deferred();
    serve({ world: people(30), collect: (_call, index) => (index === 0 ? late.promise : undefined) });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos'));
    await waitFor(() => expect(screen.getByTestId('p-reuniendo')).toHaveTextContent('Reuniendo a las personas… 0 hasta ahora'));

    fireEvent.change(screen.getByTestId('p-filtro-grupo'), { target: { value: 'b' } });
    expect(screen.getByTestId('p-reuniendo').textContent).toBe('');
    await act(async () => late.resolve(json({ ids: people(30).map((row) => row.id), next: null, done: true, found: 30, read: 30 })));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(counter()).toBe('Todavía no marcaste a nadie.');
  });

  it('a failed step keeps the ticks of before and offers to try again', async () => {
    serve({
      world: people(30),
      step: 10,
      collect: (_call, index) => (index === 1 ? json({ error: 'No se pudo revisar a quién se puede escribir.', code: 'check_failed' }, 503) : undefined),
    });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getAllByTestId('p-elegir')[3]);
    fireEvent.click(screen.getByTestId('p-todos'));
    await waitFor(() => expect(screen.getByTestId('p-reuniendo-error')).toHaveTextContent('No se pudo revisar a quién se puede escribir.'));
    expect(counter()).toBe('Marcaste 1 persona.');
    fireEvent.click(screen.getByTestId('p-todos-reintentar'));
    await waitFor(() => expect(counter()).toBe('Marcaste 30 personas.'));
  });

  it('a step refused for the ceiling ticks nobody and offers no retry', async () => {
    serve({
      world: people(30),
      step: 10,
      collect: (_call, index) =>
        index === 1
          ? json({ error: 'Hay más de 15 personas que se pueden agregar.', code: 'over_ceiling', written: 'nothing', found: 20, ceiling: 15 }, 422)
          : undefined,
    });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos'));
    await waitFor(() => expect(screen.getByTestId('p-reuniendo-error')).toHaveTextContent('Hay más de 15 personas que se pueden agregar.'));
    expect(counter()).toBe('Todavía no marcaste a nadie.');
    expect(screen.queryByTestId('p-todos-reintentar')).toBeNull();
  });

  it('the reason is never filled in after either select all', async () => {
    serve({ world: people(30) });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    await everyone();
    expect(counter()).toBe('Marcaste 30 personas.');
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
    expect(screen.getByTestId('p-nota')).toHaveValue('');
    expect(screen.getByTestId('p-permiso-para')).toHaveTextContent('Este permiso se registrará para las 30 personas marcadas.');
  });

  it('«Quitar todas las marcas» removes every tick', async () => {
    serve({ world: people(30) });
    renderUsers();
    await ready(25);
    await everyone();
    fireEvent.click(screen.getByTestId('p-quitar-marcas'));
    expect(counter()).toBe('Todavía no marcaste a nadie.');
  });
});

describe('the box for the page at phone width', () => {
  it('a copy with its words shown sits above the list, shown only under the kit\'s breakpoint, the header box only above it', async () => {
    serve({ world: people(30) });
    renderUsers();
    await ready(25);
    const narrow = screen.getByTestId('p-todos-pagina-movil') as HTMLInputElement;
    const wide = screen.getByTestId('p-todos-pagina') as HTMLInputElement;
    // Exactly one of the two is displayed (and so in the tab order) at any width: display none, not sr-only.
    expect(screen.getByTestId('p-todos-pagina-movil-caja').className.split(' ')).toEqual(['hidden', 'max-[760px]:block']);
    expect(screen.getByTestId('p-todos-pagina-caja').className.split(' ')).toEqual(['max-[760px]:hidden']);
    // The narrow one is labelled with visible words (not hidden for screen readers only), above the table.
    const label = narrow.closest('label')!;
    expect(label).toHaveTextContent('Marcar a todas las personas de esta página');
    expect(label.querySelector('.sr-only')).toBeNull();
    // Both carry the same name (jsdom applies no style sheet, so it sees both; a browser shows one at a time).
    expect(screen.getAllByRole('checkbox', { name: 'Marcar a todas las personas de esta página' })).toEqual([narrow, wide]);
    const table = screen.getAllByTestId('p-fila')[0].closest('table')!;
    expect(narrow.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(table.contains(narrow)).toBe(false);

    // The same three states and the same behaviour as the header box, kept in step with it.
    expect([narrow.checked, narrow.indeterminate]).toEqual([false, false]);
    fireEvent.click(screen.getAllByTestId('p-elegir')[0]);
    expect([narrow.checked, narrow.indeterminate]).toEqual([false, true]);
    expect([wide.checked, wide.indeterminate]).toEqual([false, true]);
    fireEvent.click(narrow);
    expect(counter()).toBe('Marcaste 25 personas.');
    expect([narrow.checked, narrow.indeterminate]).toEqual([true, false]);
    expect([wide.checked, wide.indeterminate]).toEqual([true, false]);
    fireEvent.click(narrow);
    expect(counter()).toBe('Todavía no marcaste a nadie.');
    expect(wide.checked).toBe(false);
  });

  it('is frozen with the rest while an add runs', async () => {
    const answer = deferred();
    serve({ world: people(30), post: () => answer.promise });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos-pagina-movil'));
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));
    await waitFor(() => expect(screen.getByTestId('p-todos-pagina-movil')).toBeDisabled());
    await act(async () => answer.resolve(json({ counts: countsFor(25), left_out: 0, asked: 25 })));
    await waitFor(() => expect(screen.getByTestId('correos-resultado-total')).toHaveTextContent('25'));
  });
});

describe('a group answer is trusted only when its numbers hold together', () => {
  const good = (size: number) => ({ counts: countsFor(size), left_out: 0, asked: size });

  it('a well-formed answer for the group sent passes', () => {
    expect(isGroupAnswer(good(250), 250)).toBe(true);
    expect(isGroupAnswer({ counts: countsFor(240, { accepted: 230, duplicate: 5, blocked: 2, left: 2, invalid: 1 }), left_out: 10, asked: 250 }, 250)).toBe(true);
    expect(isGroupAnswer({ counts: countsFor(0, { contacts_created: 0, memberships_created: 0 }), left_out: 3, asked: 3 }, 3)).toBe(true);
  });

  const bad: Array<[string, unknown]> = [
    ['asked 1 for a group of 250', { counts: countsFor(1), left_out: 0, asked: 1 }],
    ['asked larger than the group', { counts: countsFor(251), left_out: 0, asked: 251 }],
    ['a fraction in the counts', { counts: countsFor(250, { accepted: 249.5, duplicate: 0.5 }), left_out: 0, asked: 250 }],
    ['a fraction in left_out', { counts: countsFor(249.5), left_out: 0.5, asked: 250 }],
    ['total + left_out not equal to asked', { counts: countsFor(200), left_out: 10, asked: 250 }],
    ['the parts not adding up to the total', { counts: countsFor(250, { accepted: 100 }), left_out: 0, asked: 250 }],
    ['parts larger than the total', { counts: countsFor(250, { duplicate: 5 }), left_out: 0, asked: 250 }],
    ['a negative number', { counts: countsFor(250, { accepted: 251, invalid: -1 }), left_out: 0, asked: 250 }],
    ['a number as text', { counts: countsFor(250, { accepted: '250' as unknown as number }), left_out: 0, asked: 250 }],
    ['contacts_created missing', { counts: { ...countsFor(250), contacts_created: undefined }, left_out: 0, asked: 250 }],
    ['an unsafe integer', { counts: countsFor(2 ** 53), left_out: 0, asked: 2 ** 53 }],
    ['no counts', { left_out: 0, asked: 250 }],
    ['not an object', 'listo'],
  ];
  for (const [label, body] of bad) {
    it(`${label}: refused`, () => {
      expect(isGroupAnswer(body, label === 'an unsafe integer' ? 2 ** 53 : 250)).toBe(false);
    });
  }

  it('on the screen: a 200 with wrong numbers stops as "not known", and none of its numbers are taken', async () => {
    serve({
      world: people(30),
      setup: setupOf({ groupSize: 10 }),
      post: (_call, index) => (index === 1 ? json({ counts: countsFor(1), left_out: 0, asked: 1 }) : undefined),
    });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));
    await waitFor(() => expect(screen.getByTestId('p-detenido')).toBeInTheDocument());
    expect(screen.getByTestId('p-detenido')).toHaveTextContent('No se sabe qué pasó con un grupo de 10 personas.');
    expect(screen.getByTestId('p-progreso')).toHaveTextContent('Agregando: 10 de 25 personas');
    fireEvent.click(screen.getByTestId('p-dejar'));
    expect(screen.getByTestId('p-hasta-aqui')).toHaveTextContent('Se detuvo: se procesaron 10 de 25 personas.');
    expect(screen.getByTestId('p-hasta-aqui')).toHaveTextContent('No se sabe qué pasó con un grupo de 10 personas.');
    expect(screen.getByTestId('correos-resultado-total')).toHaveTextContent('10');
    expect(screen.getByTestId('correos-resultado-aceptadas')).toHaveTextContent('10');
  });
});

describe('an error answer: nothing written, or not known', () => {
  const answered = (status: number, body: unknown) => stopFor({ status, body }, 10);

  it('an error raised before the add (written: nothing) means the group was not added and may be sent again', () => {
    for (const code of ['bad_request', 'bad_filter', 'over_ceiling', 'check_failed', 'read_failed', 'add_refused']) {
      expect(answered(code === 'check_failed' ? 503 : 400, { error: 'No se agregó (inventado).', code, written: 'nothing' })).toEqual({
        kind: 'answered',
        message: 'No se agregó (inventado).',
        size: 10,
      });
    }
  });

  it('a failure of the add itself, or any error the screen does not know, is "not known"', () => {
    const lost = { kind: 'lost', size: 10 };
    expect(answered(500, { error: 'No se pudo agregar (inventado).', code: 'add_failed', written: 'unknown' })).toEqual(lost);
    // A refusal not known to have written nothing stays "not known", even with a 400.
    expect(answered(400, { error: 'La base no aceptó el grupo (inventado).', code: 'add_failed', written: 'unknown' })).toEqual(lost);
    // No `written` at all: an older route, the admin wrapper, a proxy.
    expect(answered(500, { error: 'Algo falló.', code: 'add_failed' })).toEqual(lost);
    expect(answered(401, { error: 'No autorizado.' })).toEqual(lost);
    expect(answered(502, { error: 'Bad gateway', written: 'maybe' })).toEqual(lost);
    expect(answered(503, null)).toEqual(lost);
    expect(answered(0, null)).toEqual(lost);
    expect(answered(200, { error: 'raro', written: 'nothing' })).toEqual(lost);
  });

  it('a list archived meanwhile (add_refused, written: nothing) means the group was not added (release 7)', () => {
    expect(answered(400, { error: 'La lista está archivada (inventado).', code: 'add_refused', written: 'nothing' })).toEqual({
      kind: 'answered',
      message: 'La lista está archivada (inventado).',
      size: 10,
    });
  });

  it('on the screen: a group refused whole (add_refused) says it was not added, never «No se sabe qué pasó…»', async () => {
    serve({
      world: people(30),
      setup: setupOf({ groupSize: 10 }),
      post: (_call, index) =>
        index === 1
          ? json({ error: 'Una de las listas elegidas ya no existe o está archivada (inventado).', code: 'add_refused', written: 'nothing' }, 400)
          : undefined,
    });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));
    await waitFor(() => expect(screen.getByTestId('p-detenido')).toBeInTheDocument());
    const stop = screen.getByTestId('p-detenido');
    expect(stop).toHaveTextContent('Se detuvo: se procesaron 10 de 25 personas.');
    expect(stop).toHaveTextContent('Una de las listas elegidas ya no existe o está archivada (inventado).');
    expect(stop).not.toHaveTextContent('No se sabe qué pasó');
  });

  it('on the screen: an add_failed group shows «No se sabe qué pasó…» and is never counted as not added', async () => {
    const calls = serve({
      world: people(30),
      setup: setupOf({ groupSize: 10 }),
      post: (_call, index) => {
        if (index === 1) return json({ error: 'No se pudo agregar a este grupo (inventado).', code: 'add_failed', written: 'unknown' }, 500);
        if (index === 2) return json({ counts: countsFor(10, { accepted: 0, duplicate: 10 }), left_out: 0, asked: 10 });
        return undefined;
      },
    });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));
    await waitFor(() => expect(screen.getByTestId('p-detenido')).toBeInTheDocument());
    const stop = screen.getByTestId('p-detenido');
    expect(stop).toHaveTextContent(
      'No se sabe qué pasó con un grupo de 10 personas. Si continúas, quienes ya habían entrado aparecerán como "ya estaban en la lista".'
    );
    expect(stop).not.toHaveTextContent('no se agregó');
    expect(screen.queryByTestId('correos-resultado')).toBeNull();

    fireEvent.click(screen.getByTestId('p-continuar'));
    await waitFor(() => expect(screen.getByTestId('correos-resultado-total')).toHaveTextContent('25'));
    expect(posts(calls)[2].body!.user_ids).toEqual(posts(calls)[1].body!.user_ids);
    expect(screen.getByTestId('correos-resultado-repetidas')).toHaveTextContent('10');
  });
});

describe('the button and the yes above the ask-again number', () => {
  it('names how many people and how many lists', async () => {
    serve({ world: people(30) });
    renderUsers();
    await ready(25);
    const button = screen.getByTestId('p-agregar');
    expect(button).toHaveTextContent('Agregar a las listas');
    fireEvent.click(screen.getAllByTestId('p-elegir')[0]);
    await fillForm('p', 'manual_verified', ['Lista Uno']);
    expect(button).toHaveTextContent('Agregar 1 persona a 1 lista');
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    fireEvent.click(screen.getAllByTestId('p-lista').find((box) => box.getAttribute('data-list-name') === 'Lista Dos')!);
    expect(button).toHaveTextContent('Agregar 25 personas a 2 listas');
  });

  it('with 200 people the add starts at the first click', async () => {
    const calls = serve({ world: people(200) });
    renderUsers();
    await ready(25);
    await everyone();
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));
    await waitFor(() => expect(screen.getByTestId('correos-resultado')).toBeInTheDocument());
    expect(posts(calls)).toHaveLength(1);
  });

  it('above 200 asks once more: «No, volver» changes nothing, «Sí, agregar» adds', async () => {
    const calls = serve({ world: people(201) });
    renderUsers();
    await ready(25);
    await everyone();
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(
      'Vas a agregar 201 personas a 1 lista. Todavía no existe una pantalla para quitar personas de una lista. ¿Continuar?'
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'No, volver' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(posts(calls)).toHaveLength(0);
    expect(counter()).toBe('Marcaste 201 personas.');
    expect(screen.getByTestId('p-nota')).toHaveValue('Nota inventada para la prueba.');

    fireEvent.click(screen.getByTestId('p-agregar'));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sí, agregar' }));
    await waitFor(() => expect(screen.getByTestId('correos-resultado-total')).toHaveTextContent('201'));
    expect(posts(calls)).toHaveLength(1);
  });

  it('above the ceiling says so and does not add', async () => {
    const calls = serve({ world: people(30), setup: setupOf({ ceiling: 3 }) });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    expect(screen.getByTestId('p-tope')).toHaveTextContent(
      'Marcaste 25 personas y el máximo por vez es 3. Acota con los filtros o quita marcas.'
    );
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(posts(calls)).toHaveLength(0);
  });
});

describe('adding in groups', () => {
  it('sends the groups one after another, with a progress line, and everything is frozen meanwhile', async () => {
    const answers = [deferred(), deferred(), deferred()];
    const calls = serve({ world: people(30), setup: setupOf({ groupSize: 10 }), post: (_call, index) => answers[index].promise });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));

    await waitFor(() => expect(posts(calls)).toHaveLength(1));
    expect(screen.getByTestId('p-progreso')).toHaveTextContent('Agregando: 0 de 25 personas');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    // Frozen: ticks, the select alls, the filters, the search, the lists and the reason.
    for (const box of screen.getAllByTestId('p-elegir')) expect(box).toBeDisabled();
    expect(screen.getByTestId('p-todos-pagina')).toBeDisabled();
    expect(screen.getByTestId('p-todos')).toBeDisabled();
    expect(screen.getByTestId('p-quitar-marcas')).toBeDisabled();
    expect(screen.getByTestId('p-filtro-grupo')).toBeDisabled();
    expect(screen.getByTestId('p-buscar')).toBeDisabled();
    for (const box of screen.getAllByTestId('p-lista')) expect(box).toBeDisabled();
    expect(screen.getByTestId('p-motivo-manual_verified')).toBeDisabled();
    expect(screen.getByTestId('p-nota')).toBeDisabled();

    const first = posts(calls)[0].body!.user_ids as string[];
    expect(first).toHaveLength(10);
    await act(async () => answers[0].resolve(json({ counts: countsFor(10), left_out: 0, asked: 10 })));
    await waitFor(() => expect(posts(calls)).toHaveLength(2));
    expect(screen.getByTestId('p-progreso')).toHaveTextContent('Agregando: 10 de 25 personas');
    await act(async () => answers[1].resolve(json({ counts: countsFor(10), left_out: 0, asked: 10 })));
    await waitFor(() => expect(posts(calls)).toHaveLength(3));
    expect(posts(calls)[2].body!.user_ids as string[]).toHaveLength(5);
    await act(async () => answers[2].resolve(json({ counts: countsFor(5), left_out: 0, asked: 5 })));
    await waitFor(() => expect(screen.getByTestId('correos-resultado-total')).toHaveTextContent('25'));
    const all = posts(calls).flatMap((call) => call.body!.user_ids as string[]);
    expect(new Set(all).size).toBe(25);
    for (const call of posts(calls)) {
      expect(call.body!.list_ids).toEqual([LISTS[0].id]);
      expect(call.body!.legal_basis).toBe('manual_verified');
      expect(call.body!.basis_note).toBe('Nota inventada para la prueba.');
    }
  });

  it('the result sums every group, with the people left out, and adds up', async () => {
    const replies: PeopleGroupAnswer[] = [
      { counts: countsFor(9, { accepted: 8, duplicate: 1 }), left_out: 1, asked: 10 },
      { counts: countsFor(10, { accepted: 9, blocked: 1 }), left_out: 0, asked: 10 },
      { counts: countsFor(4, { accepted: 3, invalid: 1 }), left_out: 1, asked: 5 },
    ];
    serve({ world: people(30), setup: setupOf({ groupSize: 10 }), post: (_call, index) => json(replies[index]) });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));
    await waitFor(() => expect(screen.getByTestId('correos-resultado')).toBeInTheDocument());
    expect(screen.getByTestId('correos-resultado-aceptadas')).toHaveTextContent('20');
    expect(screen.getByTestId('correos-resultado-repetidas')).toHaveTextContent('1');
    expect(screen.getByTestId('correos-resultado-bloqueadas')).toHaveTextContent('1');
    expect(screen.getByTestId('correos-resultado-invalidas')).toHaveTextContent('1');
    expect(screen.getByTestId('correos-resultado-fuera')).toHaveTextContent('2');
    expect(screen.getByText('No se agregaron porque ya no se les puede escribir')).toBeInTheDocument();
    expect(screen.getByTestId('correos-resultado-total')).toHaveTextContent('25');
    expect(screen.getByTestId('correos-resultado-suma')).toHaveTextContent('Las seis cifras suman 25, el total.');

    // The next add starts with no reason chosen.
    fireEvent.click(screen.getByTestId('p-otra-vez'));
    await ready(25);
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
    expect(screen.getByTestId('p-nota')).toHaveValue('');
    expect(counter()).toBe('Todavía no marcaste a nadie.');
  });
});

describe('it stops halfway', () => {
  it('the server answered with an error: says how far it got, «Continuar» sends that group again, then the rest', async () => {
    const calls = serve({
      world: people(30),
      setup: setupOf({ groupSize: 10 }),
      post: (_call, index) =>
        index === 1 ? json({ error: 'No se pudo revisar a quién se puede escribir.', code: 'check_failed', written: 'nothing' }, 503) : undefined,
    });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));
    await waitFor(() => expect(screen.getByTestId('p-detenido')).toBeInTheDocument());
    expect(screen.getByTestId('p-detenido')).toHaveTextContent('Se detuvo: se procesaron 10 de 25 personas.');
    expect(screen.getByTestId('p-detenido')).toHaveTextContent('No se pudo revisar a quién se puede escribir.');
    expect(screen.getAllByTestId('p-elegir')[0]).toBeDisabled();

    const failed = posts(calls)[1].body!.user_ids;
    fireEvent.click(screen.getByTestId('p-continuar'));
    await waitFor(() => expect(screen.getByTestId('correos-resultado-total')).toHaveTextContent('25'));
    expect(posts(calls)).toHaveLength(4);
    expect(posts(calls)[2].body!.user_ids).toEqual(failed);
    expect(posts(calls)[2].body!.basis_note).toBe('Nota inventada para la prueba.');
    expect(screen.getByTestId('correos-resultado-aceptadas')).toHaveTextContent('25');
  });

  it('no answer arrived: says the group is not known, invents no numbers, and «Continuar» counts them as already there', async () => {
    const calls = serve({
      world: people(30),
      setup: setupOf({ groupSize: 10 }),
      post: (call, index) => {
        if (index === 1) return Promise.reject(new TypeError('Failed to fetch'));
        if (index === 2) return json({ counts: countsFor(10, { accepted: 0, duplicate: 10 }), left_out: 0, asked: 10 });
        return undefined;
      },
    });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));
    await waitFor(() => expect(screen.getByTestId('p-detenido')).toBeInTheDocument());
    const stop = screen.getByTestId('p-detenido');
    expect(stop).toHaveTextContent('Se detuvo: se procesaron 10 de 25 personas.');
    expect(stop).toHaveTextContent(
      'No se sabe qué pasó con un grupo de 10 personas. Si continúas, quienes ya habían entrado aparecerán como "ya estaban en la lista".'
    );
    expect(screen.getByTestId('p-progreso')).toHaveTextContent('Agregando: 10 de 25 personas');
    expect(screen.queryByTestId('correos-resultado')).toBeNull();

    fireEvent.click(screen.getByTestId('p-continuar'));
    await waitFor(() => expect(screen.getByTestId('correos-resultado-total')).toHaveTextContent('25'));
    expect(posts(calls)[2].body!.user_ids).toEqual(posts(calls)[1].body!.user_ids);
    expect(screen.getByTestId('correos-resultado-aceptadas')).toHaveTextContent('15');
    expect(screen.getByTestId('correos-resultado-repetidas')).toHaveTextContent('10');
  });

  it('«Dejar hasta aquí» shows what was added so far and unfreezes the screen', async () => {
    serve({
      world: people(30),
      setup: setupOf({ groupSize: 10 }),
      post: (_call, index) => (index === 1 ? json({ error: 'No se pudo leer a las personas.', code: 'read_failed', written: 'nothing' }, 500) : undefined),
    });
    renderUsers();
    await ready(25);
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    await fillForm();
    fireEvent.click(screen.getByTestId('p-agregar'));
    await waitFor(() => expect(screen.getByTestId('p-dejar')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('p-dejar'));

    expect(screen.getByTestId('p-hasta-aqui')).toHaveTextContent('Se detuvo: se procesaron 10 de 25 personas.');
    expect(screen.getByTestId('p-hasta-aqui')).not.toHaveTextContent('No se sabe');
    expect(screen.getByTestId('correos-resultado-aceptadas')).toHaveTextContent('10');
    expect(screen.getByTestId('correos-resultado-total')).toHaveTextContent('10');
    expect(screen.queryByTestId('p-continuar')).toBeNull();
    expect(screen.queryByTestId('p-progreso')).toBeNull();
    expect(screen.getAllByTestId('p-elegir')[0]).toBeEnabled();
    expect(screen.getByTestId('p-motivo-manual_verified')).toBeEnabled();
    expect(screen.getByTestId('p-todos')).toBeEnabled();
    expect(counter()).toBe('Marcaste 25 personas.');
  });
});

describe('pasantías: no filters, its own ids field, each person keeps their own reason', () => {
  it('draws no filter, has both select alls, and adds with lead_ids', async () => {
    const calls = serve({ world: people(30), setup: setupOf({}, false) });
    render(
      <PickPeople<Row>
        api="/api/admin/correos/pasantias"
        idsField="lead_ids"
        testPrefix="p"
        columns={[{ header: 'Correo', cell: (row) => row.email, primary: true }]}
        noun={NOUNS.interesado}
        searchLabel="Buscar interesados"
        emptyTitle="Nadie"
        emptyDescription="Nadie coincide"
        allowed={['consent_form']}
        versionFromForm={false}
        rowLabel={(row) => row.email}
      />
    );
    await ready(25);
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
    expect(screen.queryByTestId('p-filtro-grupo')).toBeNull();
    fireEvent.click(screen.getByTestId('p-todos-pagina'));
    expect(counter()).toBe('Marcaste 25 personas.');
    await everyone();
    expect(counter()).toBe('Marcaste 30 personas.');
    expect(screen.queryByTestId('p-permiso-para')).toBeNull();
    await fillForm('p', 'consent_form');
    fireEvent.click(screen.getByTestId('p-agregar'));
    await waitFor(() => expect(screen.getByTestId('correos-resultado-total')).toHaveTextContent('30'));
    const [call] = posts(calls);
    expect(call.url.pathname).toBe('/api/admin/correos/pasantias');
    expect(call.body!.lead_ids as string[]).toHaveLength(30);
    expect(call.body!.user_ids).toBeUndefined();
    expect(call.body!.legal_basis).toBe('consent_form');
  });
});
