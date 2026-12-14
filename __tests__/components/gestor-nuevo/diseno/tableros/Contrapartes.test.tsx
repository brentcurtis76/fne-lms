// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the tab «Contrapartes» (`Contrapartes`, PRD 3.2, picture 12b; S13, S19b) with `fetch`
 * faked. The notice of the people who cannot propose; the list; the leave to assign read from the candidates'
 * route (asked once, for the first person): with it «Asignar», «Cambiar» and «Quitar»; without it (Sofía) the list
 * and no button. The pop-up: the candidates the route gives, the POST's body, success, and the route's sentence
 * for every refusal. Invented data.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Contrapartes, { refusalSentence } from '../../../../../components/gestor-nuevo/diseno/tableros/Contrapartes';
import {
  ANA,
  DIEGO,
  LUCIA,
  MARTA,
  NOT_FOUND,
  PABLO,
  SCHOOL_A,
  contrapartes,
  fakeFetch,
  type Answer,
  type Route,
} from './fakeTableros';

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LIST = `/api/diseno/contrapartes/${SCHOOL_A}?year=2027`;
const CANDIDATES = [
  { person_id: PABLO, name: 'Pablo Rey', roles: ['equipo_directivo'] },
  { person_id: LUCIA, name: 'Lucía Mena', roles: ['docente', 'lider_comunidad'] },
];

/** The routes for a person who may assign (Ana, Nora) or not (Sofía); `post` answers the assign act. */
function world(opts: { mayAssign: boolean; post?: () => Answer }) {
  const route: Route = (url, init) => {
    if (init.method === 'POST') return opts.post ? opts.post() : { status: 200, body: { ok: true, assignment_id: null } };
    if (url === LIST) return { status: 200, body: contrapartes() };
    if (url.startsWith(`/api/diseno/contrapartes/${SCHOOL_A}/candidatos`)) {
      return opts.mayAssign ? { status: 200, body: { candidates: CANDIDATES } } : NOT_FOUND;
    }
    return NOT_FOUND;
  };
  const fake = fakeFetch(route);
  vi.stubGlobal('fetch', fake.fn);
  return fake;
}

async function show(opts: { mayAssign: boolean; post?: () => Answer }) {
  const fake = world(opts);
  render(<Contrapartes schoolId={SCHOOL_A} year={2027} />);
  await flush();
  await flush();
  return fake;
}

const rows = () => screen.getAllByTestId('contraparte-fila');
const rowOf = (id: string) => rows().find((r) => r.getAttribute('data-persona') === id) as HTMLElement;

describe('the list', () => {
  it('the notice counts the people who cannot propose; each person with what they promise for and their contraparte', async () => {
    await show({ mayAssign: true });
    expect(screen.getByTestId('contrapartes-aviso').textContent).toBe(
      '1 persona no puede proponer sus promesas porque no tiene contraparte.'
    );
    expect(rows()).toHaveLength(3);
    const ana = rowOf(ANA);
    expect(ana.textContent).toContain('La vía Liderazgo');
    expect(within(ana).getByTestId('contraparte-de').textContent).toBe('Pablo Reyasignada por el equipo directivo');
    const diego = rowOf(DIEGO);
    expect(diego.textContent).toContain('El 1° C');
    expect(diego.textContent).toContain('Sin contraparte');
    expect(diego.textContent).toContain('No puede proponer');
    const marta = rowOf(MARTA);
    expect(within(marta).getByTestId('contraparte-de').textContent).toBe('Lucía Menalíder de su comunidad');
  });

  it('the notice for several people', async () => {
    const data = contrapartes();
    data.people[2].waits = true;
    const fake = fakeFetch((url) => (url === LIST ? { status: 200, body: data } : NOT_FOUND));
    vi.stubGlobal('fetch', fake.fn);
    render(<Contrapartes schoolId={SCHOOL_A} year={2027} />);
    await flush();
    await flush();
    expect(screen.getByTestId('contrapartes-aviso').textContent).toBe(
      '2 personas no pueden proponer sus promesas porque no tienen contraparte.'
    );
  });

  it('a choice pending: a school vía chooses among the equipo directivo, a course among its community’s leaders', async () => {
    const data = contrapartes();
    data.people[0].assignment = null;
    data.people[0].subjects[0] = { ...data.people[0].subjects[0], contraparte_id: null, contraparte_name: null, how: 'choice_pending' };
    data.people[1].subjects[0] = { ...data.people[1].subjects[0], how: 'choice_pending' };
    const fake = fakeFetch((url) => (url === LIST ? { status: 200, body: data } : NOT_FOUND));
    vi.stubGlobal('fetch', fake.fn);
    render(<Contrapartes schoolId={SCHOOL_A} year={2027} />);
    await flush();
    await flush();
    const via = within(rowOf(ANA)).getByTestId('contraparte-de').textContent;
    expect(via).toContain('aún debe elegirla entre sus colegas del equipo directivo');
    expect(via).not.toContain('comunidad');
    expect(within(rowOf(DIEGO)).getByTestId('contraparte-de').textContent).toContain(
      'aún debe elegirla entre las y los líderes de su comunidad'
    );
  });

  it('no notice when nobody waits; an empty list says so; a 404 and a failure say so', async () => {
    const empty = fakeFetch(() => ({ status: 200, body: { school_id: SCHOOL_A, year: 2027, people: [] } }));
    vi.stubGlobal('fetch', empty.fn);
    render(<Contrapartes schoolId={SCHOOL_A} year={2027} />);
    await flush();
    expect(screen.queryByTestId('contrapartes-aviso')).toBeNull();
    expect(screen.getByTestId('contrapartes-vacio')).toBeTruthy();
    // No candidate is asked when there is nobody to ask for.
    expect(empty.calls).toHaveLength(1);
    cleanup();

    vi.stubGlobal('fetch', fakeFetch(() => NOT_FOUND).fn);
    render(<Contrapartes schoolId={SCHOOL_A} year={2027} />);
    await flush();
    expect(screen.getByTestId('contrapartes-no-disponible')).toBeTruthy();
    cleanup();

    let fail = true;
    const failing = fakeFetch(() => (fail ? { status: 500, body: { error: 'No se pudo cargar la lista de contrapartes. Inténtalo de nuevo.' } } : { status: 200, body: contrapartes() }));
    vi.stubGlobal('fetch', failing.fn);
    render(<Contrapartes schoolId={SCHOOL_A} year={2027} />);
    await flush();
    expect(screen.getByTestId('contrapartes-error')).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByTestId('contrapartes-reintentar'));
    await flush();
    await flush();
    expect(rows()).toHaveLength(3);
  });
});

describe('the leave to assign', () => {
  it('Ana / Nora: the candidates route answers for the first person: «Cambiar» and «Quitar» where assigned, «Asignar» elsewhere', async () => {
    const fake = await show({ mayAssign: true });
    expect(fake.calls.map((c) => c.url)).toEqual([LIST, `/api/diseno/contrapartes/${SCHOOL_A}/candidatos?realizador=${ANA}&year=2027`]);
    expect(within(rowOf(ANA)).getByTestId('contraparte-cambiar').textContent).toBe('Cambiar');
    expect(within(rowOf(ANA)).getByTestId('contraparte-quitar').textContent).toBe('Quitar');
    expect(within(rowOf(DIEGO)).getByTestId('contraparte-asignar').textContent).toBe('Asignar');
    expect(within(rowOf(DIEGO)).queryByTestId('contraparte-quitar')).toBeNull();
    expect(screen.getByTestId('contrapartes-regla').textContent).toContain('Aquí asignas la contraparte');
  });

  it('S19b, Sofía: the list and no button at all; nothing is written', async () => {
    const fake = await show({ mayAssign: false });
    expect(rows()).toHaveLength(3);
    expect(screen.queryByTestId('contraparte-asignar')).toBeNull();
    expect(screen.queryByTestId('contraparte-cambiar')).toBeNull();
    expect(screen.queryByTestId('contraparte-quitar')).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(fake.calls.every((c) => c.method === 'GET')).toBe(true);
    expect(screen.getByTestId('contrapartes-regla').textContent).not.toContain('Aquí asignas');
  });
});

describe('the pop-up', () => {
  it('«Asignar» for Diego asks his candidates once, sends the choice, closes, says it and reads the list again', async () => {
    const fake = await show({ mayAssign: true, post: () => ({ status: 200, body: { ok: true, assignment_id: '0e5a0000-0000-4000-8000-000000000009' } }) });
    fireEvent.click(within(rowOf(DIEGO)).getByTestId('contraparte-asignar'));
    await flush();
    expect(fake.calls[2].url).toBe(`/api/diseno/contrapartes/${SCHOOL_A}/candidatos?realizador=${DIEGO}&year=2027`);
    const dialog = screen.getByTestId('asignar-dialogo');
    expect(within(dialog).getByText('Asignar contraparte')).toBeTruthy();
    const select = within(dialog).getByTestId('asignar-select') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'Elegir contraparte',
      'Pablo Rey (Equipo directivo)',
      'Lucía Mena (Docente, Líder de comunidad)',
    ]);
    expect((within(dialog).getByTestId('asignar-confirmar') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(select, { target: { value: PABLO } });
    fireEvent.click(within(dialog).getByTestId('asignar-confirmar'));
    await flush();
    await flush();
    const post = fake.calls.find((c) => c.method === 'POST');
    expect(post).toEqual({
      url: `/api/diseno/contrapartes/${SCHOOL_A}`,
      method: 'POST',
      body: { year: 2027, realizadorId: DIEGO, contraparteId: PABLO },
    });
    expect(screen.queryByTestId('asignar-dialogo')).toBeNull();
    expect(screen.getByTestId('contrapartes-hecho').textContent).toBe('Listo: Pablo Rey es ahora la contraparte de Diego Lara.');
    expect(fake.calls.filter((c) => c.url === LIST)).toHaveLength(2);
  });

  it('«Cambiar» for Ana uses the candidates already asked (no new request) and starts on her contraparte', async () => {
    const fake = await show({ mayAssign: true });
    const before = fake.calls.length;
    fireEvent.click(within(rowOf(ANA)).getByTestId('contraparte-cambiar'));
    await flush();
    expect(fake.calls.length).toBe(before);
    const dialog = screen.getByTestId('asignar-dialogo');
    expect(within(dialog).getByText('Cambiar contraparte')).toBeTruthy();
    expect((within(dialog).getByTestId('asignar-select') as HTMLSelectElement).value).toBe(PABLO);
    fireEvent.click(within(dialog).getByTestId('asignar-cancelar'));
    expect(screen.queryByTestId('asignar-dialogo')).toBeNull();
  });

  const refusals: Array<[string, Answer, string]> = [
    [
      'own_contraparte',
      { status: 400, body: { error: 'Nadie puede ser su propia contraparte. Elige a otra persona.', code: 'own_contraparte' } },
      'Nadie puede ser su propia contraparte. Elige a otra persona.',
    ],
    [
      'person_not_eligible',
      { status: 400, body: { error: 'Esa persona no puede ser contraparte: necesita un rol activo en el colegio.', code: 'person_not_eligible' } },
      'Esa persona no puede ser contraparte: necesita un rol activo en el colegio.',
    ],
    [
      'not_a_cargo',
      { status: 400, body: { error: 'Esa persona no está a cargo de un curso ni de una vía del colegio ese año.', code: 'not_a_cargo' } },
      'Esa persona no está a cargo de un curso ni de una vía del colegio ese año.',
    ],
    [
      'bad_year',
      { status: 400, body: { error: 'Las contrapartes se asignan para 2027 o un año posterior.', code: 'bad_year' } },
      'Las contrapartes se asignan para 2027 o un año posterior.',
    ],
    [
      'bad body',
      { status: 400, body: { error: 'Indica la persona a cargo y la contraparte que quieres asignar, o ninguna para quitarla.' } },
      'Indica la persona a cargo y la contraparte que quieres asignar, o ninguna para quitarla.',
    ],
    ['404', NOT_FOUND, 'Ya no puedes asignar la contraparte de esta persona. Vuelve a cargar la página.'],
    [
      '500',
      { status: 500, body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' } },
      'No se pudo completar la acción. Inténtalo de nuevo.',
    ],
    ['network', 'throw', 'No se pudo completar la acción. Inténtalo de nuevo.'],
  ];

  it.each(refusals)('a refusal (%s) shows the route’s sentence in the pop-up, which stays open', async (_name, answer, sentence) => {
    const fake = await show({ mayAssign: true, post: () => answer });
    fireEvent.click(within(rowOf(DIEGO)).getByTestId('contraparte-asignar'));
    await flush();
    fireEvent.change(screen.getByTestId('asignar-select'), { target: { value: LUCIA } });
    fireEvent.click(screen.getByTestId('asignar-confirmar'));
    await flush();
    expect(screen.getByTestId('asignar-rechazo').textContent).toBe(sentence);
    expect(screen.getByTestId('asignar-dialogo')).toBeTruthy();
    expect(fake.calls.filter((c) => c.url === LIST)).toHaveLength(1);
  });

  it('the candidates of a person the caller may no longer assign: the sentence, no list', async () => {
    let candidatosAsked = 0;
    const fake = fakeFetch((url) => {
      if (url === LIST) return { status: 200, body: contrapartes() };
      if (url.includes('/candidatos')) {
        candidatosAsked += 1;
        return candidatosAsked === 1 ? { status: 200, body: { candidates: CANDIDATES } } : NOT_FOUND;
      }
      return NOT_FOUND;
    });
    vi.stubGlobal('fetch', fake.fn);
    render(<Contrapartes schoolId={SCHOOL_A} year={2027} />);
    await flush();
    await flush();
    fireEvent.click(within(rowOf(MARTA)).getByTestId('contraparte-asignar'));
    await flush();
    expect(screen.getByTestId('asignar-error-carga').textContent).toBe(
      'Ya no puedes asignar la contraparte de esta persona. Vuelve a cargar la página.'
    );
    expect(screen.queryByTestId('asignar-select')).toBeNull();
  });
});

describe('«Quitar»', () => {
  it('asks first; on «Quitar» sends contraparteId null and reads the list again', async () => {
    const fake = await show({ mayAssign: true });
    fireEvent.click(within(rowOf(ANA)).getByTestId('contraparte-quitar'));
    await flush();
    expect(screen.getByText('Quitar la contraparte asignada')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }));
    await flush();
    await flush();
    expect(fake.calls.find((c) => c.method === 'POST')).toEqual({
      url: `/api/diseno/contrapartes/${SCHOOL_A}`,
      method: 'POST',
      body: { year: 2027, realizadorId: ANA, contraparteId: null },
    });
    expect(screen.getByTestId('contrapartes-hecho').textContent).toBe('Listo: Ana Fuentes ya no tiene una contraparte asignada.');
  });

  it('cancelled, nothing is sent; refused, the route’s sentence is shown', async () => {
    const fake = await show({ mayAssign: true, post: () => ({ status: 500, body: { error: 'No se pudo completar la acción. Inténtalo de nuevo.' } }) });
    fireEvent.click(within(rowOf(ANA)).getByTestId('contraparte-quitar'));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await flush();
    expect(fake.calls.some((c) => c.method === 'POST')).toBe(false);
    fireEvent.click(within(rowOf(ANA)).getByTestId('contraparte-quitar'));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }));
    await flush();
    expect(screen.getByTestId('contrapartes-rechazo').textContent).toBe('No se pudo completar la acción. Inténtalo de nuevo.');
  });
});

describe('refusalSentence', () => {
  it('ok is none; a refusal keeps its words; a failure without words gets the general sentence', () => {
    expect(refusalSentence({ kind: 'ok', data: null })).toBeNull();
    expect(refusalSentence({ kind: 'refused', status: 409, message: 'Ya elegiste tu contraparte.' })).toBe('Ya elegiste tu contraparte.');
    expect(refusalSentence({ kind: 'failed' })).toBe('No se pudo completar la acción. Inténtalo de nuevo.');
  });
});
