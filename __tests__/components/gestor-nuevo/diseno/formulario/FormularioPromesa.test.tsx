// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the form that writes a promesa (`FormularioPromesa`) with `fetch` and the router faked
 * (PRD 6, 3.2, 8.1, 8.2; picture 04; S12b, S13). The six cards and the sentence, the preselected práctica, a taken
 * práctica that cannot be chosen, the first save that creates the draft, no contraparte (no button, PRD 3.2's
 * sentence), a refusal's sentence beside its card, the returned promesa, a 409, and proposing. Invented people.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The router fake: `push` emits `routeChangeStart` as Next does, and a navigation counts as completed only when no
 * handler stopped it (a handler that throws makes `push` reject, as in Next).
 */
const router = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void;
  const handlers = new Map<string, Set<Handler>>();
  const completed: string[] = [];
  const events = {
    on: vi.fn((event: string, fn: Handler) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(fn);
    }),
    off: vi.fn((event: string, fn: Handler) => {
      handlers.get(event)?.delete(fn);
    }),
    emit: vi.fn((event: string, ...args: unknown[]) => {
      for (const fn of [...(handlers.get(event) ?? [])]) fn(...args);
    }),
  };
  return {
    completed,
    handlers,
    replace: vi.fn(async () => true),
    push: vi.fn(async (url: string) => {
      events.emit('routeChangeStart', url, { shallow: false });
      completed.push(url);
      return true;
    }),
    events,
  };
});
vi.mock('next/router', () => ({ useRouter: () => router }));
// The PDF viewer fetches the file when it is mounted: a fake that says which version it was given.
vi.mock('../../../../../components/gestor-nuevo/diseno/visor', () => ({
  default: ({ versionId }: { versionId: string }) => <div data-testid="visor-falso" data-version={versionId} />,
}));

import FormularioPromesa, { cardForCode } from '../../../../../components/gestor-nuevo/diseno/formulario/FormularioPromesa';
import { readFormData, readFormView, type FormView, type PromesaFormData } from '../../../../../lib/diseno/promesas/formClient';
import { DISENO, FORM, PROMESA, PROMESA_OTRA, RAUL, RUTA, TERMS, viewAnswer } from './fixtures';
import type { DisenoLegado } from '../../../../../lib/diseno/reader';

const LEGADO: DisenoLegado = {
  informeId: '0c5a0000-0000-4000-8000-000000000003',
  informeYear: 2026,
  informeSubjectLabel: '5° A',
  versionId: '0b5a0000-0000-4000-8000-000000000009',
  versionNo: 1,
  title: 'Informe del 5° A · 2026',
  authors: [],
  writtenOn: null,
  coversWholeCourse: true,
  viaLabels: [],
  informePersons: ['Tomás Vera'],
  deliveredAt: null,
};

type Answer = { status: number; body?: unknown };
let routes: Record<string, Answer[]>;
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const key = `${init?.method ?? 'GET'} ${url}`;
  const list = routes[key];
  if (!list || list.length === 0) throw new Error(`no answer for ${key}`);
  const answer = list.length > 1 ? list.shift()! : list[0];
  return { status: answer.status, json: async () => answer.body } as Response;
});
const calls = (method: string, url: string) =>
  fetchMock.mock.calls.filter(([u, i]) => u === url && ((i as RequestInit | undefined)?.method ?? 'GET') === method);
const bodyOf = (method: string, url: string, n = 0) => JSON.parse((calls(method, url)[n][1] as RequestInit).body as string);

const RUTA_URL = `/api/diseno/cursos/${DISENO}/ruta`;
const CREATE_URL = `/api/diseno/cursos/${DISENO}/promesas`;
const VIEW_URL = `/api/diseno/promesas/${PROMESA}`;
const ACT_URL = `/api/diseno/promesas/${PROMESA}/acto`;

const reload = vi.fn();

function renderForm(
  options: { form?: Partial<PromesaFormData>; view?: FormView | null; practica?: string | null; legado?: boolean; subjectKind?: 'course' | 'via' } = {}
) {
  const form = readFormData({ ...FORM, ...(options.form ?? {}) }) as PromesaFormData;
  return render(
    <FormularioPromesa
      disenoId={DISENO}
      year={2027}
      subjectKind={options.subjectKind ?? 'course'}
      subjectLabel="5 BASICO A"
      form={form}
      view={options.view ?? null}
      practicaInicial={options.practica ?? null}
      legado={options.legado === false ? null : LEGADO}
      reload={reload}
    />
  );
}

const draftView = (over: Record<string, unknown> = {}) => readFormView(viewAnswer(over)) as FormView;

beforeEach(() => {
  vi.clearAllMocks();
  router.handlers.clear();
  router.completed.length = 0;
  routes = { [`GET ${RUTA_URL}`]: [{ status: 200, body: RUTA }] };
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * Waits for a check while the clock is held by fake timers (`waitFor` would try to move that clock): each round lets
 * the promises and React's updates run, through `setImmediate`, which the held clock leaves alone.
 */
async function until(check: () => void, rounds = 200) {
  for (let i = 0; i < rounds; i += 1) {
    try {
      check();
      return;
    } catch {
      await act(async () => {
        await new Promise((r) => setImmediate(r));
      });
    }
  }
  check();
}

async function rutaLoaded() {
  await waitFor(() => expect(screen.getByTestId('practica-via')).toBeTruthy());
}

function choosePractica(key = 'k-rubricas') {
  fireEvent.change(screen.getByTestId('practica-via'), { target: { value: 'evaluacion' } });
  fireEvent.change(screen.getByTestId('practica-proceso'), { target: { value: '0' } });
  fireEvent.change(screen.getByTestId('practica-practica'), { target: { value: key } });
}

function radio(testId: string, level: number) {
  const row = screen.getAllByTestId(testId).find((r) => r.getAttribute('data-nivel') === String(level))!;
  return within(row).getByRole('radio') as HTMLInputElement;
}

describe('the six cards and the sentence', () => {
  it('draws six numbered cards in the order of the sentence, and the sentence forms as the cards are filled', async () => {
    renderForm();
    const titles = [1, 2, 3, 4, 5, 6].map((n) => within(screen.getByTestId(`tarjeta-${n}`)).getByRole('heading', { level: 2 }).textContent);
    expect(titles).toEqual([
      '11. La práctica',
      '22. De dónde partimos y a dónde llegamos',
      '33. Para cuándo y cómo se verá',
      '44. Lo que necesito de otros',
      '55. Hitos',
      '66. A quién le prometo y quién lo verá',
    ]);
    expect(screen.getByTestId('frase').textContent).toBe(
      'Prometo que en la práctica …, de la vía …, en el 5° A, nuestro nivel pasará de … a … al …. Lo mostrarán …'
    );
    await rutaLoaded();
    choosePractica();
    fireEvent.click(radio('partida-opcion', 1));
    fireEvent.click(radio('prometido-opcion', 3));
    fireEvent.change(screen.getByTestId('campo-fecha'), { target: { value: '2027-11-30' } });
    fireEvent.change(screen.getByTestId('campo-evidencia'), { target: { value: 'Las rúbricas elaboradas por los niños' } });
    expect(screen.getByTestId('frase').textContent).toBe(
      'Prometo que en la práctica Construcción de rúbricas, de la vía Evaluación, en el 5° A, nuestro nivel pasará de ' +
        'Incipiente a Avanzado al 30 de noviembre de 2027. Lo mostrarán las rúbricas elaboradas por los niños.'
    );
    // Card 2: the five descriptions, the level the registro gives with its mark, prometido only above partida.
    expect(screen.getByTestId('nivel-registro').textContent).toContain('El 5° A registró en 2026:');
    expect(screen.getByTestId('nivel-registro').textContent).toContain('Incipiente');
    expect(within(screen.getByTestId('tarjeta-2')).getAllByText(/Rúbricas nivel/)).toHaveLength(4);
    expect(within(screen.getByTestId('tarjeta-2')).getByText('Esta rúbrica no describe este nivel.')).toBeTruthy();
    expect(radio('prometido-opcion', 0).disabled).toBe(true);
    expect(radio('prometido-opcion', 1).disabled).toBe(true);
    expect(radio('prometido-opcion', 2).disabled).toBe(false);
    // Card 6: the contraparte, who will see it, «En apoyo de».
    expect(screen.getByTestId('contraparte-nombre').textContent).toBe('Lucía Mena');
    expect(screen.getByTestId('quien-la-vera-hecha').textContent).toBe(
      'Cuando quede hecha la verán: tu comunidad «Comunidad Norte», el equipo directivo y el equipo de la FNE (12 personas).'
    );
    expect(screen.getByTestId('apoyo-select')).toBeTruthy();
    // One yellow button.
    expect(screen.getAllByRole('button', { name: 'Proponer promesa' })).toHaveLength(1);
    expect(screen.getByTestId('legado-enlace').getAttribute('href')).toBe(`/diseno/${DISENO}?vista=legado`);
    expect(screen.getByTestId('legado-enlace').textContent).toBe('Abrir el legado en otra pestaña');
  });

  it('a práctica already taken in the ruta cannot be chosen', async () => {
    renderForm();
    await rutaLoaded();
    fireEvent.change(screen.getByTestId('practica-via'), { target: { value: 'evaluacion' } });
    fireEvent.change(screen.getByTestId('practica-proceso'), { target: { value: '0' } });
    // k-auto is taken, so use a ruta where it is free.
    expect((within(screen.getByTestId('practica-practica')).getByRole('option', { name: /Autoevaluación/ }) as HTMLOptionElement).disabled).toBe(true);
  });
});

describe('the práctica from the address and a taken práctica', () => {
  it('?practica= comes chosen, and nothing is created until the person changes something', async () => {
    renderForm({ practica: 'k-rubricas' });
    await rutaLoaded();
    await waitFor(() => expect((screen.getByTestId('practica-practica') as HTMLSelectElement).value).toBe('k-rubricas'));
    expect((screen.getByTestId('practica-via') as HTMLSelectElement).value).toBe('evaluacion');
    expect(screen.getByTestId('frase').textContent).toContain('Construcción de rúbricas');
    expect(calls('POST', CREATE_URL)).toHaveLength(0);
  });

  it('a taken práctica cannot be chosen, and the address asking for it says so', async () => {
    renderForm({ practica: 'k-auto' });
    await rutaLoaded();
    await waitFor(() => expect(screen.getByTestId('practica-pedida-ocupada')).toBeTruthy());
    expect(within(screen.getByTestId('practica-pedida-ocupada')).getByRole('link').getAttribute('href')).toBe(`/diseno/promesas/${PROMESA_OTRA}`);
    expect((screen.getByTestId('practica-practica') as HTMLSelectElement).value).toBe('');
    fireEvent.change(screen.getByTestId('practica-via'), { target: { value: 'evaluacion' } });
    fireEvent.change(screen.getByTestId('practica-proceso'), { target: { value: '0' } });
    const option = within(screen.getByTestId('practica-practica')).getByRole('option', { name: /Autoevaluación/ }) as HTMLOptionElement;
    expect(option.disabled).toBe(true);
    expect(option.textContent).toBe('Autoevaluación (ya tiene una promesa abierta)');
  });
});

describe('saving', () => {
  it('the first save creates the draft, reads its view, and the address becomes ?promesa= without a reload', async () => {
    routes[`POST ${CREATE_URL}`] = [{ status: 201, body: { promesa_id: PROMESA, revision: 1 } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: viewAnswer({ revision: 1, condiciones: [], hitos: [], nivel_partida: null, nivel_prometido: null, fecha: null, evidencia: null }) }];
    renderForm();
    await rutaLoaded();
    choosePractica();
    fireEvent.click(screen.getByTestId('guardar-borrador'));
    await waitFor(() => expect(screen.getByTestId('estado-guardado').textContent).toBe('Guardado'));
    expect(bodyOf('POST', CREATE_URL)).toEqual({
      fields: {
        practica_key: 'k-rubricas',
        nivel_partida: null,
        nivel_prometido: null,
        fecha: null,
        evidencia: null,
        en_apoyo_de: null,
        condiciones: [],
        hitos: [],
      },
    });
    expect(calls('GET', VIEW_URL)).toHaveLength(1);
    expect(router.replace).toHaveBeenCalledWith(`/diseno/${DISENO}/promesas/nueva?promesa=${PROMESA}`, undefined, { shallow: true });
    // The práctica is now fixed.
    expect(screen.getByTestId('practica-fija')).toBeTruthy();
  });

  it('a 409 on a save keeps what was typed, stops, and offers only «Recargar»', async () => {
    routes[`PUT ${VIEW_URL}`] = [
      { status: 409, body: { error: 'Alguien cambió esta promesa mientras la tenías abierta. Vuelve a cargarla para ver lo último y repite lo que querías hacer.', code: 'stale' } },
    ];
    renderForm({ view: draftView() });
    await rutaLoaded().catch(() => undefined);
    fireEvent.change(screen.getByTestId('campo-evidencia'), { target: { value: 'Texto nuevo de Marta' } });
    fireEvent.click(screen.getByTestId('guardar-borrador'));
    await waitFor(() => expect(screen.getByTestId('conflicto')).toBeTruthy());
    expect(bodyOf('PUT', VIEW_URL)).toMatchObject({ expectedState: 'borrador', expectedRevision: 4 });
    expect(screen.getByTestId('conflicto').textContent).toContain('Alguien cambió esta promesa');
    expect((screen.getByTestId('campo-evidencia') as HTMLTextAreaElement).value).toBe('Texto nuevo de Marta');
    expect((screen.getByTestId('campo-evidencia') as HTMLTextAreaElement).closest('fieldset')?.disabled).toBe(true);
    expect((screen.getByTestId('proponer') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('conflicto-recargar'));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('the práctica while the draft is being created', () => {
  it('cannot be changed while the creating request waits; the stored práctica and its names come from the view', async () => {
    routes[`POST ${CREATE_URL}`] = [{ status: 201, body: { promesa_id: PROMESA, revision: 1 } }];
    routes[`GET ${VIEW_URL}`] = [{
      status: 200,
      body: viewAnswer({ revision: 1, condiciones: [], hitos: [], nivel_partida: null, nivel_prometido: null, fecha: null, evidencia: null, practica_name: 'Rúbricas, como quedó guardada' }),
    }];
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const real = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST' && url === CREATE_URL) await gate;
      return real(url, init);
    });
    try {
      renderForm();
      await rutaLoaded();
      choosePractica();
      fireEvent.click(screen.getByTestId('guardar-borrador'));
      await waitFor(() => expect(calls('POST', CREATE_URL)).toHaveLength(1));
      for (const id of ['practica-via', 'practica-proceso', 'practica-practica']) {
        expect(screen.getByTestId(id).matches(':disabled')).toBe(true);
      }
      // A change that still reaches the select (the browser would not send it) is undone by the answer.
      fireEvent.change(screen.getByTestId('practica-via'), { target: { value: '' } });
      release();
      await waitFor(() => expect(screen.getByTestId('practica-fija').textContent).toContain('Rúbricas, como quedó guardada'));
      expect(bodyOf('POST', CREATE_URL).fields.practica_key).toBe('k-rubricas');
      expect(screen.getByTestId('frase').textContent).toContain('Rúbricas, como quedó guardada');
      // The levels are those of the stored práctica.
      expect(within(screen.getByTestId('tarjeta-2')).getAllByText(/Rúbricas nivel/)).toHaveLength(4);
    } finally {
      fetchMock.mockImplementation(real);
    }
  });
});

describe('leaving by a link inside the app', () => {
  const DESTINO = `/diseno/${DISENO}`;
  function routeStart() {
    const found = (router.events.on.mock.calls as unknown as Array<[string, (url: string, o?: { shallow?: boolean }) => void]>).find(
      ([event]) => event === 'routeChangeStart'
    );
    return found![1];
  }
  let confirmSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
  });
  afterEach(() => {
    confirmSpy.mockRestore();
  });

  it('with nothing unsaved it goes on without asking', async () => {
    renderForm({ view: draftView() });
    await router.push(DESTINO);
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(router.events.emit).not.toHaveBeenCalledWith('routeChangeError', expect.anything(), expect.anything(), expect.anything());
    expect(router.completed).toEqual([DESTINO]);
  });

  it('after «Guardado» it goes on without asking', async () => {
    routes[`PUT ${VIEW_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, revision: 5 } }];
    renderForm({ view: draftView() });
    fireEvent.change(screen.getByTestId('campo-evidencia'), { target: { value: 'Las rúbricas' } });
    fireEvent.click(screen.getByTestId('guardar-borrador'));
    await waitFor(() => expect(screen.getByTestId('estado-guardado').textContent).toBe('Guardado'));
    expect(() => routeStart()(DESTINO, { shallow: false })).not.toThrow();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('a change still waiting is saved first, then the page goes on without asking', async () => {
    routes[`PUT ${VIEW_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, revision: 5 } }];
    renderForm({ view: draftView() });
    fireEvent.change(screen.getByTestId('campo-evidencia'), { target: { value: 'Lo mostrarán las rúbricas' } });
    expect(() => routeStart()(DESTINO, { shallow: false })).toThrow();
    expect(router.events.emit).toHaveBeenCalledWith('routeChangeError', expect.any(Error), DESTINO, { shallow: false });
    await waitFor(() => expect(router.completed).toEqual([DESTINO]));
    expect(bodyOf('PUT', VIEW_URL).fields.evidencia).toBe('Lo mostrarán las rúbricas');
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('a change made while leaving is saved by the same run: it goes on without asking', async () => {
    // The clock is held: the pause of the second change never ends during this test.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const answers: Array<(body: unknown) => void> = [];
    const real = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT' && url === VIEW_URL) {
        const body = await new Promise<unknown>((r) => answers.push(r));
        return { status: 200, json: async () => body } as Response;
      }
      return real(url, init);
    });
    try {
      renderForm({ view: draftView() });
      fireEvent.change(screen.getByTestId('campo-evidencia'), { target: { value: 'Primera' } });
      expect(() => routeStart()(DESTINO, { shallow: false })).toThrow();
      await until(() => expect(answers).toHaveLength(1));
      // Typed while the save is on its way: a new pause starts.
      fireEvent.change(screen.getByTestId('campo-evidencia'), { target: { value: 'Primera y segunda' } });
      answers[0]({ promesa_id: PROMESA, revision: 5 });
      await until(() => expect(answers).toHaveLength(2));
      answers[1]({ promesa_id: PROMESA, revision: 6 });
      await until(() => expect(router.completed).toEqual([DESTINO]));
      expect(confirmSpy).not.toHaveBeenCalled();
      expect(bodyOf('PUT', VIEW_URL, 1)).toMatchObject({ expectedRevision: 5, fields: { evidencia: 'Primera y segunda' } });
      expect(calls('PUT', VIEW_URL)).toHaveLength(2);
    } finally {
      fetchMock.mockImplementation(real);
      vi.useRealTimers();
    }
  });

  it('a pending save survives a failed refresh: the pause reads the view again, then saves the next condición', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const buscar = `/api/diseno/cursos/${DISENO}/promesas?buscar=Ra%C3%BAl`;
    routes[`GET ${buscar}`] = [{ status: 200, body: { people: [{ person_id: RAUL, name: 'Raúl Pinto', role: 'docente' }] } }];
    const COND_A = '0f5a0000-0000-4000-8000-0000000000a1';
    const COND_B = '0f5a0000-0000-4000-8000-0000000000b1';
    const stored = (key: string, texto: string) => ({
      condicion_id: key, condicion_key: key, texto, provider_id: RAUL, provider_name: 'Raúl Pinto', answer: 'pending', mine: false,
    });
    const first = stored('0f5a0000-0000-4000-8000-000000000031', 'Una hora semanal protegida');
    const puts: Array<(a: Answer) => void> = [];
    const gets: Array<(a: Answer) => void> = [];
    const real = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (url === VIEW_URL && (method === 'PUT' || method === 'GET')) {
        const answer = await new Promise<Answer>((r) => (method === 'PUT' ? puts : gets).push(r));
        return { status: answer.status, json: async () => answer.body } as Response;
      }
      return real(url, init);
    });
    const addCondicion = async (texto: string) => {
      fireEvent.click(screen.getByTestId('condicion-agregar'));
      const row = screen.getAllByTestId('condicion').at(-1)!;
      fireEvent.change(within(row).getByTestId('condicion-texto'), { target: { value: texto } });
      fireEvent.change(within(row).getByTestId('condicion-buscar-campo'), { target: { value: 'Raúl' } });
      act(() => {
        vi.advanceTimersByTime(300);
      });
      await until(() => expect(within(row).getByTestId('condicion-buscar-lista')).toBeTruthy());
      fireEvent.click(within(row).getByTestId('condicion-buscar-persona'));
    };
    try {
      renderForm({ view: draftView() });
      await addCondicion('Condición A');
      fireEvent.click(screen.getByTestId('guardar-borrador'));
      await until(() => expect(puts).toHaveLength(1));
      puts[0]({ status: 200, body: { promesa_id: PROMESA, revision: 5 } });
      await until(() => expect(gets).toHaveLength(1));
      // B is added, complete, while the view of A's save is still being read; then that read fails.
      await addCondicion('Condición B');
      gets[0]({ status: 500, body: { error: 'x' } });
      await until(() => expect(screen.getByTestId('estado-guardado').textContent).not.toBe('Guardando…'));
      expect(puts).toHaveLength(1);
      // The pause of B's change ends: the view is read again, A gets its key, and B is saved.
      act(() => {
        vi.advanceTimersByTime(1300);
      });
      await until(() => expect(gets).toHaveLength(2));
      gets[1]({ status: 200, body: viewAnswer({ revision: 5, condiciones: [first, stored(COND_A, 'Condición A')] }) });
      await until(() => expect(puts).toHaveLength(2));
      expect(bodyOf('PUT', VIEW_URL, 1)).toMatchObject({ expectedRevision: 5 });
      expect(bodyOf('PUT', VIEW_URL, 1).fields.condiciones).toEqual([
        { condicion_key: first.condicion_key, texto: 'Una hora semanal protegida', provider_id: RAUL },
        { condicion_key: COND_A, texto: 'Condición A', provider_id: RAUL },
        { texto: 'Condición B', provider_id: RAUL },
      ]);
      puts[1]({ status: 200, body: { promesa_id: PROMESA, revision: 6 } });
      await until(() => expect(gets).toHaveLength(3));
      gets[2]({ status: 200, body: viewAnswer({ revision: 6, condiciones: [first, stored(COND_A, 'Condición A'), stored(COND_B, 'Condición B')] }) });
      await until(() => expect(screen.getByTestId('estado-guardado').textContent).toBe('Guardado'));
    } finally {
      fetchMock.mockImplementation(real);
      vi.useRealTimers();
    }
  });

  it('a save that fails again asks once; cancel keeps the text, accept goes on', async () => {
    routes[`PUT ${VIEW_URL}`] = [{ status: 500, body: { error: 'x' } }];
    renderForm({ view: draftView() });
    fireEvent.change(screen.getByTestId('campo-evidencia'), { target: { value: 'Texto de Marta' } });
    fireEvent.click(screen.getByTestId('guardar-borrador'));
    await waitFor(() => expect(calls('PUT', VIEW_URL)).toHaveLength(1));
    expect(() => routeStart()(DESTINO, { shallow: false })).toThrow();
    await waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(1));
    expect(confirmSpy).toHaveBeenCalledWith('Hay cambios sin guardar en tu promesa. ¿Salir de todas formas?');
    expect(calls('PUT', VIEW_URL)).toHaveLength(2);
    expect(router.push).not.toHaveBeenCalled();
    expect((screen.getByTestId('campo-evidencia') as HTMLTextAreaElement).value).toBe('Texto de Marta');
    expect(router.completed).toEqual([]);
    confirmSpy.mockReturnValue(true);
    expect(() => routeStart()(DESTINO, { shallow: false })).toThrow();
    await waitFor(() => expect(router.completed).toEqual([DESTINO]));
    expect(confirmSpy).toHaveBeenCalledTimes(2);
  });

  it('after a conflict it asks before the typed text is left', async () => {
    routes[`PUT ${VIEW_URL}`] = [{ status: 409, body: { error: 'Alguien cambió esta promesa mientras la tenías abierta.', code: 'stale' } }];
    renderForm({ view: draftView() });
    fireEvent.change(screen.getByTestId('campo-evidencia'), { target: { value: 'Texto nuevo de Marta' } });
    fireEvent.click(screen.getByTestId('guardar-borrador'));
    await waitFor(() => expect(screen.getByTestId('conflicto')).toBeTruthy());
    confirmSpy.mockReturnValue(true);
    expect(() => routeStart()(DESTINO, { shallow: false })).toThrow();
    await waitFor(() => expect(router.completed).toEqual([DESTINO]));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(calls('PUT', VIEW_URL)).toHaveLength(1);
  });

  it('a condición typed without its person asks; cancel keeps it on the screen', async () => {
    renderForm({ view: draftView() });
    fireEvent.click(screen.getByTestId('condicion-agregar'));
    const second = screen.getAllByTestId('condicion')[1];
    fireEvent.change(within(second).getByTestId('condicion-texto'), { target: { value: 'Acompañamiento' } });
    expect(() => routeStart()(DESTINO, { shallow: false })).toThrow();
    await waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(1));
    expect(router.push).not.toHaveBeenCalled();
    expect(calls('PUT', VIEW_URL)).toHaveLength(0);
    expect((within(screen.getAllByTestId('condicion')[1]).getByTestId('condicion-texto') as HTMLInputElement).value).toBe('Acompañamiento');
  });

  it('a shallow change of the address is never held, even with something unsaved', async () => {
    renderForm({ view: draftView() });
    fireEvent.change(screen.getByTestId('campo-evidencia'), { target: { value: 'Sin guardar aún' } });
    expect(() => routeStart()(DESTINO, { shallow: true })).not.toThrow();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(router.events.emit).not.toHaveBeenCalled();
  });
});

describe('condiciones and hitos', () => {
  it('a condición names its person through ?buscar=; it is sent once the person is chosen', async () => {
    const buscar = `/api/diseno/cursos/${DISENO}/promesas?buscar=Ra%C3%BAl`;
    routes[`GET ${buscar}`] = [{ status: 200, body: { people: [{ person_id: RAUL, name: 'Raúl Pinto', role: 'docente' }] } }];
    routes[`PUT ${VIEW_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, revision: 5 } }];
    routes[`GET ${VIEW_URL}`] = [{
      status: 200,
      body: viewAnswer({
        revision: 5,
        condiciones: [
          { condicion_id: '0f5a0000-0000-4000-8000-000000000031', condicion_key: '0f5a0000-0000-4000-8000-000000000031', texto: 'Una hora semanal protegida', provider_id: RAUL, provider_name: 'Raúl Pinto', answer: 'pending', mine: false },
          { condicion_id: '0f5a0000-0000-4000-8000-000000000039', condicion_key: '0f5a0000-0000-4000-8000-000000000039', texto: 'Acompañamiento', provider_id: RAUL, provider_name: 'Raúl Pinto', answer: 'pending', mine: false },
        ],
      }),
    }];
    renderForm({ view: draftView() });
    fireEvent.click(screen.getByTestId('condicion-agregar'));
    const second = screen.getAllByTestId('condicion')[1];
    fireEvent.change(within(second).getByTestId('condicion-texto'), { target: { value: 'Acompañamiento' } });
    expect(within(second).getByTestId('condicion-pendiente').textContent).toBe('Elige quién lo aporta para guardar esta condición. Sin guardar.');
    fireEvent.change(within(second).getByTestId('condicion-buscar-campo'), { target: { value: 'Raúl' } });
    await waitFor(() => expect(within(second).getByTestId('condicion-buscar-lista')).toBeTruthy());
    expect(calls('GET', buscar)).toHaveLength(1);
    fireEvent.click(within(second).getByTestId('condicion-buscar-persona'));
    expect(within(second).getByTestId('condicion-persona-nombre').textContent).toBe('Raúl Pinto');
    fireEvent.click(screen.getByTestId('guardar-borrador'));
    await waitFor(() => expect(calls('GET', VIEW_URL)).toHaveLength(1));
    expect(bodyOf('PUT', VIEW_URL).fields.condiciones).toEqual([
      { condicion_key: '0f5a0000-0000-4000-8000-000000000031', texto: 'Una hora semanal protegida', provider_id: RAUL },
      { texto: 'Acompañamiento', provider_id: RAUL },
    ]);
    expect(screen.getByTestId('frase').textContent).toContain('Para cumplir necesito una hora semanal protegida y acompañamiento.');
  });

  it('a hito is added with its fields; a start after its end is marked and not sent', async () => {
    renderForm({ view: draftView() });
    fireEvent.click(screen.getByTestId('hito-agregar'));
    const hito = screen.getAllByTestId('hito')[1];
    fireEvent.change(within(hito).getByTestId('hito-mes'), { target: { value: '2027-06' } });
    fireEvent.change(within(hito).getByTestId('hito-fin'), { target: { value: '2027-05-10' } });
    expect(within(hito).getByTestId('hito-pendiente').textContent).toBe('El hito debe empezar antes de su fecha de término. Sin guardar.');
    expect(screen.getByTestId('estado-guardado').textContent).toBe('Hay partes sin guardar: revisa lo marcado.');
    expect(within(screen.getByTestId('tarjeta-5-estado')).getByText('2 hitos')).toBeTruthy();
  });
});

describe('no contraparte (PRD 3.2, S13)', () => {
  it('none: no «Proponer promesa», the sentence says why and what happens next', async () => {
    renderForm({ form: { contraparte: { status: 'none', name: null } } });
    expect(screen.queryByRole('button', { name: 'Proponer promesa' })).toBeNull();
    const notice = screen.getByTestId('proponer-sin-contraparte');
    expect(notice.textContent).toContain('Tu colegio aún no te ha asignado una contraparte');
    expect(notice.textContent).toContain('Tu borrador queda guardado.');
    expect(screen.getByTestId('contraparte-ninguna')).toBeTruthy();
    expect(screen.getByTestId('guardar-borrador')).toBeTruthy();
  });

  it('a choice pending: no button, and the way to the course page', () => {
    renderForm({ form: { contraparte: { status: 'choice_pending', name: null } } });
    expect(screen.queryByRole('button', { name: 'Proponer promesa' })).toBeNull();
    expect(within(screen.getByTestId('proponer-elegir-contraparte')).getByRole('link').getAttribute('href')).toBe(`/diseno/${DISENO}`);
  });

  it('a choice pending names the course for a course and the vía for a vía, in both notices', () => {
    renderForm({ form: { contraparte: { status: 'choice_pending', name: null } } });
    for (const id of ['contraparte-elegir', 'proponer-elegir-contraparte']) {
      const text = screen.getByTestId(id).textContent;
      expect(text).toContain('Aún no eliges tu contraparte para este curso.');
      expect(text).toContain('Tu borrador queda guardado. Elige tu contraparte en la página del curso y luego podrás proponer la promesa.');
      expect(within(screen.getByTestId(id)).getByRole('link').textContent).toBe('Ir a la página del curso');
    }
    cleanup();
    renderForm({ subjectKind: 'via', form: { subject_kind: 'via', contraparte: { status: 'choice_pending', name: null } } });
    for (const id of ['contraparte-elegir', 'proponer-elegir-contraparte']) {
      const text = screen.getByTestId(id).textContent;
      expect(text).toContain('Aún no eliges tu contraparte para esta vía.');
      expect(text).toContain('Tu borrador queda guardado. Elige tu contraparte en la página de la vía y luego podrás proponer la promesa.');
      expect(within(screen.getByTestId(id)).getByRole('link').textContent).toBe('Ir a la página de la vía');
      expect(text).not.toContain('curso');
    }
  });
});

describe('who sees the draft names the diseño’s kind', () => {
  it('a course keeps «este curso»; a vía reads «esta vía»', () => {
    renderForm();
    expect(screen.getByTestId('quien-la-vera').textContent).toContain('Mientras es borrador la ven y comentan quienes colaboran en este curso.');
    cleanup();
    renderForm({ subjectKind: 'via', form: { subject_kind: 'via' } });
    const quien = screen.getByTestId('quien-la-vera').textContent;
    expect(quien).toContain('Mientras es borrador la ven y comentan quienes colaboran en esta vía.');
    expect(quien).not.toContain('este curso');
  });
});

describe('proposing', () => {
  it('sends proponer with the view’s state, round, terms and revision, then goes to the promesa', async () => {
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'propuesta', proposal_round: 1, terms_id: TERMS, revision: 5, deleted: false } }];
    renderForm({ view: draftView() });
    fireEvent.click(screen.getByTestId('proponer'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/diseno/promesas/${PROMESA}`));
    expect(calls('PUT', VIEW_URL)).toHaveLength(0);
    expect(bodyOf('POST', ACT_URL)).toEqual({ act: 'proponer', expectedState: 'borrador', expectedRound: 0, expectedTermsId: TERMS, expectedRevision: 4 });
  });

  it('saves a pending change first, then proposes with the new revision', async () => {
    routes[`PUT ${VIEW_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, revision: 5 } }];
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'propuesta', proposal_round: 1, terms_id: TERMS, revision: 6 } }];
    renderForm({ view: draftView() });
    fireEvent.change(screen.getByTestId('campo-evidencia'), { target: { value: 'Lo mostrarán las rúbricas' } });
    fireEvent.click(screen.getByTestId('proponer'));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(bodyOf('PUT', VIEW_URL).fields.evidencia).toBe('Lo mostrarán las rúbricas');
    expect(bodyOf('POST', ACT_URL).expectedRevision).toBe(5);
    const order = fetchMock.mock.calls.map(([u, i]) => `${(i as RequestInit).method} ${u}`).filter((k) => !k.endsWith('/ruta'));
    expect(order).toEqual([`PUT ${VIEW_URL}`, `POST ${ACT_URL}`]);
  });

  it('a refusal that names a field is shown beside its card; another above the button', async () => {
    routes[`POST ${ACT_URL}`] = [
      { status: 400, body: { error: 'Para proponer, completa cada hito: nombre, mes de inicio, fecha de término y evidencia.', code: 'hito_incomplete' } },
      { status: 409, body: { error: 'Esta promesa está en espera.', code: 'promesa_waits' } },
    ];
    renderForm({ view: draftView() });
    fireEvent.click(screen.getByTestId('proponer'));
    await waitFor(() => expect(screen.getByTestId('tarjeta-5-error').textContent).toBe(
      'Para proponer, completa cada hito: nombre, mes de inicio, fecha de término y evidencia.'
    ));
    expect(screen.queryByTestId('proponer-error')).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('proponer'));
    await waitFor(() => expect(screen.getByTestId('proponer-error').textContent).toBe('Esta promesa está en espera.'));
    expect(screen.queryByTestId('tarjeta-5-error')).toBeNull();
  });

  it('a stale answer to proponer stops the page with «Recargar»', async () => {
    routes[`POST ${ACT_URL}`] = [{ status: 409, body: { error: 'Alguien cambió esta promesa…', code: 'stale' } }];
    renderForm({ view: draftView() });
    fireEvent.click(screen.getByTestId('proponer'));
    await waitFor(() => expect(screen.getByTestId('conflicto')).toBeTruthy());
    expect(router.push).not.toHaveBeenCalled();
  });

  it('maps each code to its card', () => {
    expect(cardForCode('practica_taken')).toBe(1);
    expect(cardForCode('invalid_niveles')).toBe(2);
    expect(cardForCode('evidencia_required')).toBe(3);
    expect(cardForCode('provider_not_eligible')).toBe(4);
    expect(cardForCode('hito_required')).toBe(5);
    expect(cardForCode('no_contraparte')).toBe(6);
    expect(cardForCode('stale')).toBeNull();
    expect(cardForCode(undefined)).toBeNull();
  });
});

describe('a returned promesa («Devuelta», S12b)', () => {
  const historia = [
    { acted_at: '2027-04-01T10:00:00Z', act: 'proponer', actor_name: 'Marta Ríos', actor_kind: 'realizador', from_state: 'borrador', to_state: 'propuesta', proposal_round: 1, comment: null },
    { acted_at: '2027-04-02T10:00:00Z', act: 'devolver', actor_name: 'Lucía Mena', actor_kind: 'contraparte', from_state: 'propuesta', to_state: 'devuelta', proposal_round: 1, comment: 'Ajusta la fecha del segundo hito.' },
  ];

  it('opens with the contraparte’s reason above the same cards, the answers of the condiciones, and proposes again from «Devuelta»', async () => {
    const view = draftView({
      state: 'devuelta',
      proposal_round: 1,
      revision: 7,
      historia,
      condiciones: [
        { condicion_id: '0f5a0000-0000-4000-8000-000000000031', condicion_key: '0f5a0000-0000-4000-8000-000000000031', texto: 'Una hora', provider_id: RAUL, provider_name: 'Raúl Pinto', answer: 'cuenta_conmigo', mine: false },
      ],
    });
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'propuesta', proposal_round: 2, terms_id: TERMS, revision: 8 } }];
    renderForm({ view });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Ajustar la promesa');
    const banner = screen.getByTestId('devuelta');
    expect(banner.textContent).toContain('Tu promesa volvió para ajustarla');
    expect(banner.textContent).toContain('Lucía Mena la devolvió con este comentario:');
    expect(screen.getByTestId('devuelta-comentario').textContent).toBe('«Ajusta la fecha del segundo hito.»');
    expect([1, 2, 3, 4, 5, 6].every((n) => screen.getByTestId(`tarjeta-${n}`))).toBe(true);
    expect(screen.getByTestId('condicion-respuesta').textContent).toBe('Cuenta conmigo');
    fireEvent.click(screen.getByTestId('proponer'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/diseno/promesas/${PROMESA}`));
    expect(bodyOf('POST', ACT_URL)).toEqual({ act: 'proponer', expectedState: 'devuelta', expectedRound: 1, expectedTermsId: TERMS, expectedRevision: 7 });
  });
});

describe('nothing of release 4', () => {
  it('no avances, no closing of hitos, no cumplimiento on the page', async () => {
    renderForm({ view: draftView() });
    const text = screen.getByTestId('formulario-promesa').textContent ?? '';
    expect(text).not.toMatch(/avance|Cerrar hito|cumplimiento|Renegociar|reclamo/i);
  });
});

describe('the legado beside the form (PRD 9 row 5)', () => {
  /** A browser whose width answers `wide` to the large breakpoint, and can change it later. */
  function stubWidth(wide: boolean) {
    const listeners: Array<(event: { matches: boolean }) => void> = [];
    const list = {
      matches: wide,
      media: '(min-width: 1024px)',
      addEventListener: (_type: string, fn: (event: { matches: boolean }) => void) => listeners.push(fn),
      removeEventListener: vi.fn(),
    };
    const matchMedia = vi.fn(() => list);
    vi.stubGlobal('matchMedia', matchMedia);
    window.matchMedia = matchMedia as unknown as typeof window.matchMedia;
    return {
      matchMedia,
      change(next: boolean) {
        list.matches = next;
        for (const fn of listeners) fn({ matches: next });
      },
    };
  }
  const original = window.matchMedia;
  afterEach(() => {
    window.matchMedia = original;
  });

  it('on a wide screen the reader is mounted with the page: the page’s legado and its subjectKind', async () => {
    const width = stubWidth(true);
    renderForm();
    await rutaLoaded();
    expect(width.matchMedia).toHaveBeenCalledWith('(min-width: 1024px)');
    const lector = screen.getByTestId('legado-lector');
    expect(lector.getAttribute('data-montaje')).toBe('ancho');
    expect(within(lector).getByTestId('curso-legado-titulo').textContent).toBe('Informe del 5° A · 2026');
    expect(within(lector).getByTestId('curso-legado-deja').textContent).toBe('Lo deja Tomás Vera, a cargo del 5° A en 2026');
    expect(within(lector).getByTestId('visor-falso').getAttribute('data-version')).toBe(LEGADO.versionId);
    // The link stays; the reader sits in the column beside the form, not inside it.
    expect(screen.getByTestId('legado-enlace').getAttribute('href')).toBe(`/diseno/${DISENO}?vista=legado`);
    expect(screen.getByTestId('legado-enlace').getAttribute('target')).toBe('_blank');
    expect(screen.getByTestId('resumen-legado').closest('aside')).toBe(lector.closest('aside'));
    expect(lector.closest('fieldset')).toBeNull();
    // Still one yellow button.
    expect(screen.getAllByRole('button', { name: 'Proponer promesa' })).toHaveLength(1);
  });

  it('a vía: the reader is given the vía’s subjectKind', async () => {
    stubWidth(true);
    renderForm({ subjectKind: 'via' });
    await rutaLoaded();
    expect(within(screen.getByTestId('legado-lector')).getByTestId('curso-legado-deja').textContent).toBe('Lo deja Tomás Vera (5° A, 2026)');
  });

  it('on a phone the reader waits closed behind «Ver el legado» and is mounted only once it is opened', async () => {
    const width = stubWidth(false);
    renderForm();
    await rutaLoaded();
    const ver = screen.getByTestId('legado-ver');
    expect(ver.textContent).toBe('Ver el legado');
    expect(ver.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('legado-lector')).toBeNull();
    expect(screen.queryByTestId('visor-falso')).toBeNull();
    expect(within(screen.getByTestId('resumen-legado')).getByText('Informe del 5° A · 2026')).toBeTruthy();
    expect(screen.getByTestId('legado-enlace').textContent).toBe('Abrir el legado en otra pestaña');
    // The form comes first on the page.
    const form = screen.getByTestId('tarjeta-1');
    expect(form.compareDocumentPosition(ver) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(ver);
    expect(ver.getAttribute('aria-expanded')).toBe('true');
    const lector = screen.getByTestId('legado-lector');
    expect(lector.getAttribute('data-montaje')).toBe('abierto');
    expect(ver.getAttribute('aria-controls')).toBe(lector.id);
    expect(within(lector).getByTestId('visor-falso').getAttribute('data-version')).toBe(LEGADO.versionId);
    fireEvent.click(ver);
    expect(screen.queryByTestId('legado-lector')).toBeNull();
    // Turned to a wide screen: the reader is mounted.
    act(() => width.change(true));
    expect(screen.getByTestId('legado-lector').getAttribute('data-montaje')).toBe('ancho');
  });

  it('a browser that cannot tell its width is treated as a phone: nothing is mounted early', async () => {
    // jsdom has no matchMedia of its own.
    window.matchMedia = undefined as unknown as typeof window.matchMedia;
    renderForm();
    await rutaLoaded();
    expect(screen.queryByTestId('legado-lector')).toBeNull();
    expect(screen.getByTestId('legado-ver')).toBeTruthy();
  });

  it('without a legado: the calm sentence, no reader, no disclosure, no link', async () => {
    stubWidth(true);
    renderForm({ legado: false });
    await rutaLoaded();
    expect(screen.getByTestId('sin-legado').textContent).toBe('Este curso aún no tiene legado.');
    expect(screen.queryByTestId('legado-lector')).toBeNull();
    expect(screen.queryByTestId('curso-legado')).toBeNull();
    expect(screen.queryByTestId('legado-ver')).toBeNull();
    expect(screen.queryByTestId('legado-enlace')).toBeNull();
  });
});
