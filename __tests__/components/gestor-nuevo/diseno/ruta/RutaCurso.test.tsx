// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the tab «Ruta» (`RutaCurso`) with `fetch` faked (PRD 7.1; S5b, S6b). Levels only where
 * the answer gives one, the action only for the person a cargo and never on a práctica an open promesa holds,
 * promesa badges as links, loading, failure with «Reintentar», empty, and the texts. Invented ids and names.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RutaCurso from '../../../../../components/gestor-nuevo/diseno/ruta/RutaCurso';
import type { RutaCurso as RutaAnswer, RutaNivel, RutaPractica } from '../../../../../lib/diseno/ruta/shapes';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const PROMESA = '0d5a0000-0000-4000-8000-000000000001';

const niveles = (p: string): RutaNivel[] =>
  ([0, 1, 2, 3, 4] as const).map((nivel) => ({ nivel, descriptores: nivel === 3 ? [] : [{ indicador: 'Pauta', texto: `${p} ${nivel}` }] }));

const practica = (key: string, name: string, extra: Partial<RutaPractica> = {}): RutaPractica => ({
  practicaKey: key,
  practicaName: name,
  niveles: niveles(name),
  nivelRegistro: null,
  promesas: [],
  ocupada: false,
  ...extra,
});

const CON_REGISTRO: RutaAnswer = {
  disenoId: DISENO,
  subjectKind: 'course',
  conNiveles: true,
  sinRegistro: false,
  vias: [
    {
      area: 'evaluacion',
      viaName: 'Evaluación',
      basis: 'registro',
      procesos: [
        {
          procesoName: 'Evaluación formativa',
          practicas: [
            practica('evaluacion:autoevaluacion', 'Autoevaluación', { nivelRegistro: 1 }),
            practica('evaluacion:rubricas', 'Rúbricas', {
              nivelRegistro: 4,
              promesas: [{ promesaId: PROMESA, state: 'prometida' }],
              ocupada: true,
            }),
          ],
        },
        { procesoName: 'Evaluación auténtica', practicas: [practica('evaluacion:portafolio', 'Portafolio')] },
      ],
    },
    { area: 'familias', viaName: 'Familias', basis: null, procesos: [] },
  ],
};

const SIN_REGISTRO: RutaAnswer = {
  ...CON_REGISTRO,
  conNiveles: false,
  sinRegistro: true,
  vias: [
    {
      area: 'evaluacion',
      viaName: 'Evaluación',
      basis: 'published',
      procesos: [{ procesoName: null, practicas: [practica('evaluacion:autoevaluacion', 'Autoevaluación')] }],
    },
  ],
};

let responses: Array<{ status: number; body: unknown } | 'throw'>;
const fetchMock = vi.fn(async () => {
  const next = responses.shift() ?? { status: 404, body: { error: 'No encontrado' } };
  if (next === 'throw') throw new Error('network');
  return { status: next.status, json: async () => next.body } as Response;
});

async function show(answer: RutaAnswer | null, isACargo = true, status = 200) {
  responses = [answer ? { status, body: answer } : { status: 404, body: { error: 'No encontrado' } }];
  await act(async () => {
    render(<RutaCurso disenoId={DISENO} subjectLabel="5 BASICO A" isACargo={isACargo} />);
  });
}

function openVia(name: string) {
  const via = screen.getAllByTestId('ruta-via').find((v) => v.textContent?.includes(name))!;
  fireEvent.click(within(via).getByTestId('ruta-via-abrir'));
  return via;
}

const row = (key: string) => screen.getAllByTestId('ruta-practica').find((r) => r.getAttribute('data-practica-key') === key)!;

beforeEach(() => {
  responses = [];
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('RutaCurso', () => {
  it('reads its own answer once from the ruta route', async () => {
    await show(CON_REGISTRO);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/diseno/cursos/${DISENO}/ruta`);
  });

  it('shows the line with the short course name, the vías with their counts, collapsed', async () => {
    await show(CON_REGISTRO);
    expect(screen.getByTestId('ruta-linea').textContent).toBe('El mapa de las vías del 5° A. Tú eliges el tramo del camino.');
    expect(screen.getByTestId('ruta-niveles-origen').textContent).toBe('Los niveles 2026 vienen del registro del curso.');
    expect(screen.queryByTestId('ruta-sin-registro')).toBeNull();
    const vias = screen.getAllByTestId('ruta-via');
    expect(vias.map((v) => v.textContent)).toEqual(['Evaluación· 3 prácticas · 1 promesa', 'Familias· 0 prácticas · 0 promesas']);
    expect(screen.queryByTestId('ruta-practica')).toBeNull();
    const familias = openVia('Familias');
    expect(within(familias).getByTestId('ruta-via-vacia').textContent).toBe(
      'Esta vía aún no tiene una rúbrica publicada para mostrar sus prácticas.'
    );
  });

  it('shows «Registro 2026» with its mark and the next level only where a level is given (S5b)', async () => {
    await show(CON_REGISTRO);
    openVia('Evaluación');
    const procesos = screen.getAllByTestId('ruta-proceso').map((p) => p.querySelector('p + p')?.textContent);
    expect(procesos).toEqual(['Evaluación formativa', 'Evaluación auténtica']);

    const auto = row('evaluacion:autoevaluacion');
    expect(within(auto).getByTestId('ruta-registro').textContent).toBe('Registro 2026:Incipiente');
    expect(within(auto).getByTestId('ruta-registro-nivel').getAttribute('data-nivel')).toBe('1');
    expect(within(auto).getAllByTestId('nivel-marca')).toHaveLength(2);
    expect(within(auto).getByTestId('ruta-siguiente').textContent).toBe('Siguiente paso sugerido:En Desarrollo');

    // At «Consolidado» there is no next level to suggest.
    const rubricas = row('evaluacion:rubricas');
    expect(within(rubricas).getByTestId('ruta-registro').textContent).toBe('Registro 2026:Consolidado');
    expect(within(rubricas).queryByTestId('ruta-siguiente')).toBeNull();

    const portafolio = row('evaluacion:portafolio');
    expect(within(portafolio).queryByTestId('ruta-registro')).toBeNull();
    expect(within(portafolio).queryByTestId('ruta-siguiente')).toBeNull();
    expect(within(portafolio).queryByTestId('nivel-marca')).toBeNull();
  });

  it('opens a práctica on the five levels, marking the registro level and the next one', async () => {
    await show(CON_REGISTRO);
    openVia('Evaluación');
    const auto = row('evaluacion:autoevaluacion');
    const toggle = within(auto).getByTestId('ruta-practica-abrir');
    expect(toggle.textContent).toBe('Ver los niveles');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.textContent).toBe('Cerrar');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const panel = within(auto).getByTestId('ruta-niveles');
    expect(panel.textContent).toContain('Los cinco niveles de esta práctica');
    const levels = within(panel).getAllByTestId('ruta-nivel');
    expect(levels.map((l) => l.getAttribute('data-nivel'))).toEqual(['0', '1', '2', '3', '4']);
    expect(levels[0].textContent).toContain('Por Comenzar');
    expect(levels[0].textContent).toContain('Pauta: Autoevaluación 0');
    expect(levels[3].textContent).toContain('Esta rúbrica no describe este nivel.');
    expect(within(levels[1]).getByTestId('ruta-nivel-registro').textContent).toBe('Registro 2026 del 5° A');
    expect(within(levels[2]).getByTestId('ruta-nivel-siguiente').textContent).toBe('Siguiente paso sugerido');
    expect(within(panel).getAllByTestId('ruta-nivel-registro')).toHaveLength(1);
    fireEvent.click(toggle);
    expect(within(auto).queryByTestId('ruta-niveles')).toBeNull();
  });

  it('shows a práctica without a level with no registro mark when opened', async () => {
    await show(CON_REGISTRO);
    openVia('Evaluación');
    const portafolio = row('evaluacion:portafolio');
    fireEvent.click(within(portafolio).getByTestId('ruta-practica-abrir'));
    expect(within(portafolio).queryByTestId('ruta-nivel-registro')).toBeNull();
    expect(within(portafolio).queryByTestId('ruta-nivel-siguiente')).toBeNull();
  });

  it('shows the promesas with their state as links to their page', async () => {
    await show(CON_REGISTRO);
    openVia('Evaluación');
    const link = within(row('evaluacion:rubricas')).getByTestId('ruta-promesa');
    expect(link.getAttribute('href')).toBe(`/diseno/promesas/${PROMESA}`);
    expect(link.textContent).toBe('Promesa: Prometida');
  });

  it('offers «Prometer en esta práctica» to the person a cargo, never on a práctica an open promesa holds', async () => {
    await show(CON_REGISTRO, true);
    openVia('Evaluación');
    const actions = screen.getAllByTestId('ruta-prometer');
    expect(actions).toHaveLength(2);
    expect(within(row('evaluacion:rubricas')).queryByTestId('ruta-prometer')).toBeNull();
    const auto = within(row('evaluacion:autoevaluacion')).getByTestId('ruta-prometer');
    expect(auto.textContent).toBe('Prometer en esta práctica');
    expect(auto.getAttribute('href')).toBe(`/diseno/${DISENO}/promesas/nueva?practica=evaluacion%3Aautoevaluacion`);
  });

  it('offers no action to anybody else, and drops «Tú eliges»', async () => {
    await show(CON_REGISTRO, false);
    openVia('Evaluación');
    expect(screen.queryByTestId('ruta-prometer')).toBeNull();
    expect(screen.queryByText('Prometer en esta práctica')).toBeNull();
    expect(screen.getByTestId('ruta-linea').textContent).toBe('El mapa de las vías del 5° A.');
  });

  it('a diseño with no registro (S6b): prácticas without the level line and one calm sentence', async () => {
    await show(SIN_REGISTRO);
    expect(screen.getByTestId('ruta-sin-registro').textContent).toBe(
      'Este curso no tiene registro 2026. Lee la descripción de cada nivel para ver dónde está hoy.'
    );
    expect(screen.queryByTestId('ruta-niveles-origen')).toBeNull();
    // A single vía starts open.
    const auto = row('evaluacion:autoevaluacion');
    expect(within(auto).queryByTestId('ruta-registro')).toBeNull();
    expect(within(auto).queryByTestId('ruta-siguiente')).toBeNull();
    expect(within(auto).getByTestId('ruta-prometer')).toBeTruthy();
    expect(screen.queryByText(/Registro 2026/)).toBeNull();
  });

  it('a registro whose levels are not for this caller: no level line and no «sin registro» sentence', async () => {
    await show({ ...CON_REGISTRO, conNiveles: false, vias: [{ ...CON_REGISTRO.vias[0], procesos: [{ procesoName: null, practicas: [practica('evaluacion:x', 'X')] }] }] });
    expect(screen.queryByTestId('ruta-sin-registro')).toBeNull();
    expect(screen.queryByTestId('ruta-niveles-origen')).toBeNull();
    expect(screen.queryByText(/Registro 2026/)).toBeNull();
  });

  it('shows the empty state when no vía has prácticas', async () => {
    await show({ ...CON_REGISTRO, vias: [{ area: 'familias', viaName: 'Familias', basis: null, procesos: [] }] });
    const empty = screen.getByTestId('ruta-vacia');
    expect(empty.textContent).toContain('Esta ruta aún no tiene prácticas');
    expect(empty.textContent).toContain('Cuando haya una rúbrica publicada para este curso, sus prácticas aparecerán aquí.');
  });

  it('shows loading, then the failure with «Reintentar», which reads again', async () => {
    let release: (v: unknown) => void = () => {};
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)) as Promise<Response>);
    await act(async () => {
      render(<RutaCurso disenoId={DISENO} subjectLabel="5° A" isACargo />);
    });
    expect(screen.getByText('Cargando la ruta')).toBeTruthy();
    await act(async () => release({ status: 404, json: async () => ({ error: 'No encontrado' }) }));
    expect(screen.getByTestId('ruta-error-carga').textContent).toContain('No se pudo cargar la ruta.');
    responses = [{ status: 200, body: CON_REGISTRO }];
    await act(async () => {
      fireEvent.click(screen.getByTestId('ruta-reintentar'));
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('ruta')).toBeTruthy();
    expect(screen.queryByTestId('ruta-error-carga')).toBeNull();
  });

  it('a network failure is the same failure', async () => {
    responses = ['throw'];
    await act(async () => {
      render(<RutaCurso disenoId={DISENO} subjectLabel="5° A" isACargo />);
    });
    expect(screen.getByTestId('ruta-error-carga')).toBeTruthy();
  });

  it('says a vía diseño as a vía', async () => {
    await show({ ...SIN_REGISTRO, subjectKind: 'via' }, true);
    expect(screen.getByTestId('ruta-linea').textContent).toBe('El mapa de la vía 5 BASICO A. Tú eliges el tramo del camino.');
    expect(screen.getByTestId('ruta-sin-registro').textContent).toBe(
      'Esta vía no tiene registro 2026. Lee la descripción de cada nivel para ver dónde está hoy.'
    );
  });
});

describe('readRuta ends every answer it receives', () => {
  async function showReal(response: Response) {
    fetchMock.mockImplementationOnce(async () => response);
    await act(async () => {
      render(<RutaCurso disenoId={DISENO} subjectLabel="5 BASICO A" isACargo />);
    });
  }

  it('cancels the body of a 404 (real Response) and still draws the load failure', async () => {
    const response = new Response(JSON.stringify({ error: 'No encontrado' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    const cancel = response.body ? vi.spyOn(response.body, 'cancel') : null;
    await showReal(response);
    expect(screen.getByTestId('ruta-error-carga')).toBeTruthy();
    expect(cancel).not.toBeNull();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('uses the body of a 200 that is not JSON (real Response) and draws the load failure', async () => {
    const response = new Response('no es json', { status: 200 });
    await showReal(response);
    expect(screen.getByTestId('ruta-error-carga')).toBeTruthy();
    expect(response.bodyUsed).toBe(true);
  });

  it('draws the load failure without throwing for a 500 whose body refuses to cancel', async () => {
    const refusing = new Response('{}', { status: 500 });
    if (refusing.body) vi.spyOn(refusing.body, 'cancel').mockRejectedValue(new TypeError('locked'));
    await showReal(refusing);
    expect(screen.getByTestId('ruta-error-carga')).toBeTruthy();
  });
});
