// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the people of a diseño (`PersonasCurso`) with `fetch` faked by address (PRD 8.7, 3.2; S7,
 * S9, S13, S19b). What each kind of person sees; no button without the answer's leave; «Quitar» and «Salir» only
 * after a confirmation in the kit's window; the contraparte, its absence (PRD 3.2's words) and the choice; loading,
 * failure, a 404 that renders nothing. Invented people of SCENARIOS.md.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PersonasCurso from '../../../../../components/gestor-nuevo/diseno/personas/PersonasCurso';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const MARTA = '0b5a0000-0000-4000-8000-000000000001';
const IRENE = '0b5a0000-0000-4000-8000-000000000002';
const BRUNO = '0b5a0000-0000-4000-8000-000000000003';
const LUCIA = '0b5a0000-0000-4000-8000-000000000004';
const PABLO = '0b5a0000-0000-4000-8000-000000000005';

type Answer = { status: number; body: unknown } | 'throw';
let routes: Record<string, Answer[]>;
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const key = `${init?.method ?? 'GET'} ${url}`;
  const list = routes[key];
  const next = list && list.length > 1 ? list.shift()! : list?.[0] ?? { status: 404, body: { error: 'No encontrado' } };
  if (next === 'throw') throw new Error('network');
  return { status: next.status, json: async () => next.body } as Response;
});

const PEOPLE_URL = `/api/diseno/cursos/${DISENO}/personas`;
const CONTRA_URL = `/api/diseno/cursos/${DISENO}/contraparte`;

const people = (extra: Record<string, unknown> = {}) => ({
  diseno_id: DISENO,
  subject_kind: 'course',
  subject_label: '5 BASICO A',
  a_cargo: { person_id: MARTA, name: 'Marta Ríos', role: 'docente' },
  contraparte: { person_id: LUCIA, name: 'Lucía Mena', role: 'lider_comunidad' },
  collaborators: [
    { person_id: IRENE, name: 'Irene Soto', role: 'docente', added_at: '2026-12-11T10:00:00Z' },
    { person_id: BRUNO, name: 'Bruno Lagos', role: 'docente', added_at: '2026-12-11T10:00:00Z' },
  ],
  can_manage: false,
  can_leave: false,
  ...extra,
});

const view = (extra: Record<string, unknown> = {}) => ({
  diseno_id: DISENO,
  subject_kind: 'course',
  subject_label: '5 BASICO A',
  contraparte_name: 'Lucía Mena',
  caller_is_contraparte: false,
  caller_is_a_cargo: false,
  must_choose: false,
  candidates: [],
  ...extra,
});

function setRoutes(p: Answer | Answer[], c: Answer | Answer[] = { status: 200, body: view() }) {
  routes = { [`GET ${PEOPLE_URL}`]: Array.isArray(p) ? p : [p], [`GET ${CONTRA_URL}`]: Array.isArray(c) ? c : [c] };
}

async function show(props: Partial<React.ComponentProps<typeof PersonasCurso>> = {}) {
  await act(async () => {
    render(<PersonasCurso disenoId={DISENO} subjectLabel="5 BASICO A" isACargo={false} {...props} />);
  });
}

const buttons = () => screen.queryAllByRole('button').map((b) => b.textContent);

beforeEach(() => {
  routes = {};
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PersonasCurso', () => {
  it('reads the people and the contraparte once each on mount', async () => {
    setRoutes({ status: 200, body: people() });
    await show();
    expect(fetchMock.mock.calls.map((c) => c[0]).sort()).toEqual([CONTRA_URL, PEOPLE_URL].sort());
  });

  it('the person a cargo: «Tú», the count, «Agregar personas», «Quitar» on each collaborator, the line (S7)', async () => {
    setRoutes({ status: 200, body: people({ can_manage: true }) }, { status: 200, body: view({ caller_is_a_cargo: true }) });
    await show({ isACargo: true });
    expect(within(screen.getByTestId('personas-a-cargo')).getByTestId('persona').textContent).toContain('Marta Ríos');
    expect(within(screen.getByTestId('personas-a-cargo')).getByTestId('persona').textContent).toContain('Tú · Docente');
    expect(screen.getByTestId('personas-cuenta').textContent).toContain('3');
    expect(screen.getByTestId('personas-colaboran-cuenta').textContent).toBe('(2)');
    expect(screen.getAllByTestId('persona-quitar')).toHaveLength(2);
    expect(screen.getByTestId('personas-agregar').textContent).toBe('Agregar personas');
    expect(screen.getByText('Quienes colaboran leen el legado y comentan tus promesas. Solo tú las escribes.')).toBeTruthy();
    expect(screen.queryByTestId('personas-salir')).toBeNull();
    expect(within(screen.getByTestId('contraparte')).getByText('Lucía Mena')).toBeTruthy();
    expect(within(screen.getByTestId('contraparte')).getByText('Líder de comunidad')).toBeTruthy();
  });

  it('«Quitar» asks first in the kit window; confirming DELETEs and reads the list again (S9)', async () => {
    setRoutes(
      [
        { status: 200, body: people({ can_manage: true }) },
        { status: 200, body: people({ can_manage: true, collaborators: [people().collaborators[0]] }) },
      ],
      { status: 200, body: view({ caller_is_a_cargo: true }) }
    );
    routes[`DELETE ${PEOPLE_URL}/${BRUNO}`] = [{ status: 200, body: { diseno_id: DISENO, person_id: BRUNO, removal: 'removed' } }];
    const confirmSpy = vi.spyOn(window, 'confirm');
    await show({ isACargo: true });
    const bruno = screen.getAllByTestId('persona').find((r) => r.getAttribute('data-person-id') === BRUNO)!;
    fireEvent.click(within(bruno).getByTestId('persona-quitar'));
    expect(confirmSpy).not.toHaveBeenCalled();
    const dialog = screen.getByTestId('personas-confirmar');
    expect(dialog.textContent).toContain('¿Quitar a Bruno Lagos del 5° A?');
    expect(dialog.textContent).toContain('Dejará de ver el legado y los borradores. Sus comentarios quedan, con su nombre.');
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'DELETE')).toBe(false);
    await act(async () => {
      fireEvent.click(screen.getByTestId('personas-confirmar-confirm'));
    });
    expect(fetchMock.mock.calls.some((c) => c[0] === `${PEOPLE_URL}/${BRUNO}` && (c[1] as RequestInit).method === 'DELETE')).toBe(true);
    expect(screen.queryByText('Bruno Lagos')).toBeNull();
    expect(screen.getByTestId('personas-colaboran-cuenta').textContent).toBe('(1)');
  });

  it('cancelling «Quitar» sends nothing', async () => {
    setRoutes({ status: 200, body: people({ can_manage: true }) });
    await show({ isACargo: true });
    fireEvent.click(screen.getAllByTestId('persona-quitar')[0]);
    await act(async () => {
      fireEvent.click(screen.getByTestId('personas-confirmar-cancel'));
    });
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'DELETE')).toBe(false);
  });

  it('a refused remove shows the route sentence', async () => {
    setRoutes({ status: 200, body: people({ can_manage: true }) });
    routes[`DELETE ${PEOPLE_URL}/${IRENE}`] = [{ status: 409, body: { error: 'Frase de la ruta.', code: 'x' } }];
    await show({ isACargo: true });
    fireEvent.click(screen.getAllByTestId('persona-quitar')[0]);
    await act(async () => {
      fireEvent.click(screen.getByTestId('personas-confirmar-confirm'));
    });
    expect(screen.getByTestId('personas-rechazo').textContent).toBe('Frase de la ruta.');
  });

  it('a collaborator: no «Agregar», no «Quitar»; «Salir de este curso» on their own row, after a confirmation', async () => {
    setRoutes({ status: 200, body: people({ can_leave: true }) });
    routes[`DELETE ${PEOPLE_URL}/${IRENE}`] = [{ status: 200, body: { diseno_id: DISENO, person_id: IRENE, removal: 'left' } }];
    const onLeft = vi.fn();
    await show({ callerPersonId: IRENE, onLeft });
    expect(screen.queryByTestId('personas-agregar')).toBeNull();
    expect(screen.queryByTestId('persona-quitar')).toBeNull();
    const irene = screen.getAllByTestId('persona').find((r) => r.getAttribute('data-person-id') === IRENE)!;
    expect(irene.textContent).toContain('Tú');
    expect(screen.getByText('Quienes colaboran leen el legado y comentan las promesas del 5° A.')).toBeTruthy();
    fireEvent.click(screen.getByTestId('personas-salir'));
    expect(screen.getByTestId('personas-salir').textContent).toBe('Salir de este curso');
    expect(screen.getByTestId('personas-confirmar').textContent).toContain('¿Salir del 5° A?');
    await act(async () => {
      fireEvent.click(screen.getByTestId('personas-confirmar-confirm'));
    });
    expect(onLeft).toHaveBeenCalledTimes(1);
  });

  it('a collaborator without their own id from the shell gets no «Salir» (nothing guessed)', async () => {
    setRoutes({ status: 200, body: people({ can_leave: true }) });
    await show();
    expect(screen.queryByTestId('personas-salir')).toBeNull();
  });

  it('Sofía (consultor) and the contraparte see the people with no button at all (S19b)', async () => {
    setRoutes({ status: 200, body: people() });
    await show();
    expect(buttons()).toEqual([]);
    cleanup();
    setRoutes({ status: 200, body: people() }, { status: 200, body: view({ caller_is_contraparte: true }) });
    await show();
    expect(buttons()).toEqual([]);
    expect(within(screen.getByTestId('contraparte')).getByTestId('persona').textContent).toContain('Tú');
  });

  it('a flag the answer does not give draws no button, whatever isACargo says', async () => {
    setRoutes({ status: 200, body: people({ can_manage: false }) }, { status: 200, body: view({ caller_is_a_cargo: true }) });
    await show({ isACargo: true });
    expect(buttons()).toEqual([]);
  });

  it('no contraparte, the person a cargo: PRD 3.2 sentence (S13)', async () => {
    setRoutes(
      { status: 200, body: people({ can_manage: true, contraparte: null }) },
      { status: 200, body: view({ contraparte_name: null, caller_is_a_cargo: true }) }
    );
    await show({ isACargo: true });
    const card = screen.getByTestId('contraparte-ninguna');
    expect(card.textContent).toContain('Tu colegio aún no te ha asignado una contraparte');
    expect(card.textContent).toContain('Puedes escribir tus promesas y guardarlas como borrador. Podrás proponerlas cuando tengas contraparte.');
  });

  it('no contraparte, anyone else: a calm line', async () => {
    setRoutes({ status: 200, body: people({ contraparte: null }) }, { status: 200, body: view({ contraparte_name: null }) });
    await show();
    expect(screen.getByTestId('contraparte-ninguna').textContent).toBe('Este curso aún no tiene contraparte.');
  });

  it('the person a cargo who must choose: radios of the route candidates, a confirmation, then POST { personId }', async () => {
    const choosing = view({
      contraparte_name: null,
      caller_is_a_cargo: true,
      must_choose: true,
      candidates: [
        { person_id: LUCIA, name: 'Lucía Mena' },
        { person_id: PABLO, name: 'Pablo Rey' },
      ],
    });
    setRoutes(
      { status: 200, body: people({ can_manage: true, contraparte: null }) },
      [{ status: 200, body: choosing }, { status: 200, body: view({ caller_is_a_cargo: true }) }]
    );
    routes[`POST ${CONTRA_URL}`] = [{ status: 200, body: { diseno_id: DISENO, contraparte_id: PABLO, contraparte_name: 'Pablo Rey' } }];
    await show({ isACargo: true });
    const radios = screen.getAllByTestId('contraparte-candidato');
    expect(radios).toHaveLength(2);
    expect((screen.getByTestId('contraparte-elegir-boton') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(radios[1]);
    fireEvent.click(screen.getByTestId('contraparte-elegir-boton'));
    expect(screen.getByTestId('personas-confirmar').textContent).toContain('¿Elegir a Pablo Rey como tu contraparte?');
    await act(async () => {
      fireEvent.click(screen.getByTestId('personas-confirmar-confirm'));
    });
    const post = fetchMock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST')!;
    expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ personId: PABLO });
    expect(screen.queryByTestId('contraparte-elegir')).toBeNull();
  });

  it('a refused choice shows the route sentence', async () => {
    setRoutes(
      { status: 200, body: people({ can_manage: true, contraparte: null }) },
      { status: 200, body: view({ contraparte_name: null, caller_is_a_cargo: true, must_choose: true, candidates: [{ person_id: LUCIA, name: 'Lucía Mena' }] }) }
    );
    routes[`POST ${CONTRA_URL}`] = [
      { status: 409, body: { error: 'Tu colegio ya te asignó una contraparte, así que no necesitas elegir.', code: 'contraparte_assigned' } },
    ];
    await show({ isACargo: true });
    fireEvent.click(screen.getByTestId('contraparte-candidato'));
    fireEvent.click(screen.getByTestId('contraparte-elegir-boton'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('personas-confirmar-confirm'));
    });
    expect(screen.getByTestId('personas-rechazo').textContent).toBe('Tu colegio ya te asignó una contraparte, así que no necesitas elegir.');
  });

  it('a 404 of the people route renders nothing at all', async () => {
    setRoutes({ status: 404, body: { error: 'No encontrado' } }, { status: 404, body: { error: 'No encontrado' } });
    let container!: HTMLElement;
    await act(async () => {
      ({ container } = render(<PersonasCurso disenoId={DISENO} subjectLabel="5 BASICO A" isACargo={false} />));
    });
    expect(container.innerHTML).toBe('');
  });

  it('a failed read shows the failure and «Reintentar» reads again', async () => {
    setRoutes(['throw', { status: 200, body: people() }]);
    await show();
    expect(screen.getByTestId('personas-error-carga').textContent).toContain('No se pudo cargar a las personas del curso.');
    await act(async () => {
      fireEvent.click(screen.getByTestId('personas-reintentar'));
    });
    expect(screen.getByTestId('personas')).toBeTruthy();
  });

  it('shows the loading state first; no collaborators says so', async () => {
    setRoutes({ status: 200, body: people({ collaborators: [] }) });
    render(<PersonasCurso disenoId={DISENO} subjectLabel="5 BASICO A" isACargo={false} />);
    expect(screen.getByRole('status').textContent).toContain('Cargando a las personas');
    await act(async () => {});
    expect(screen.getByTestId('personas-sin-colaboradores').textContent).toBe('Aún no colaboran otras personas.');
  });
});
