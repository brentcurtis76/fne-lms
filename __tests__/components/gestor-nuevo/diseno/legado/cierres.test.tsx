// @vitest-environment jsdom
/**
 * Diseño 2027, release 4: in the tab «Legado», how last year's promesas of the course closed (S17's screen). The
 * shape of the route's answer (`diseno_legado_cierres`), the section with what was promised, how it closed, the three
 * texts and a revoked promesa's reason; and the tab with just its guide and legacy state when the route answers 404, fails, or holds no
 * closing. Invented people, ids and links.
 */
import React from 'react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../../components/gestor-nuevo/diseno/visor', () => ({
  default: ({ versionId }: { versionId: string }) => <div data-testid="visor-falso" data-version={versionId} />,
}));
vi.mock('../../../../../components/gestor-nuevo/diseno/ruta/RutaCurso', () => ({ default: () => <div data-testid="ruta-falsa" /> }));
vi.mock('../../../../../components/gestor-nuevo/diseno/personas/PersonasCurso', () => ({ default: () => <div data-testid="personas-falsas" /> }));
vi.mock('../../../../../components/gestor-nuevo/diseno/conversacion/Conversacion', () => ({ default: () => <div data-testid="conversacion-falsa" /> }));

import Cierres, { CierresLista, cierresApi, readCierres, shapeCierres } from '../../../../../components/gestor-nuevo/diseno/legado/Cierres';
import CursoLegado from '../../../../../components/gestor-nuevo/diseno/CursoLegado';
import type { DisenoPage } from '../../../../../lib/diseno/reader';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const DISENO_ANTES = '0a5a0000-0000-4000-8000-000000000099';

const CUMPLIDA = {
  state: 'cumplida',
  via_name: 'Evaluación',
  proceso_name: 'Evaluación formativa',
  practica_name: 'Construcción de rúbricas',
  realizador_name: 'Marta Ríos',
  nivel_partida: 1,
  nivel_prometido: 2,
  nivel_alcanzado: 2,
  evidence_links: [{ url: 'https://ejemplo.invalid/rubricas', label: 'Rúbricas del curso' }, { url: 'http://inseguro.invalid', label: 'x' }],
  material_legado: [{ url: 'https://ejemplo.invalid/pauta', label: 'Pauta para el próximo año' }, { url: 'https://ejemplo.invalid/sin', label: '' }],
  que_funciono: 'Revisar las rúbricas con los estudiantes.',
  que_no_funciono: 'El tiempo de la última unidad.',
  que_recomiendo: 'Empezar en marzo.',
  revoke_reason: 'no debe verse',
  closed_at: '2027-12-02T15:00:00Z',
};
const REVOCADA = {
  state: 'revocada',
  via_name: 'Familias',
  proceso_name: null,
  practica_name: 'Encuentros de familia',
  realizador_name: 'Marta Ríos',
  nivel_partida: 0,
  nivel_prometido: 1,
  nivel_alcanzado: null,
  evidence_links: null,
  material_legado: null,
  que_funciono: null,
  que_no_funciono: null,
  que_recomiendo: null,
  revoke_reason: 'Cambió el horario del curso y no hubo espacio.',
  closed_at: '2027-08-20T15:00:00Z',
};
const ANSWER = { diseno_id: DISENO_ANTES, year: 2027, cierres: [CUMPLIDA, REVOCADA] };

const PAGE: DisenoPage = {
  disenoId: DISENO,
  schoolId: 501,
  schoolName: 'Colegio Los Aromos',
  year: 2028,
  subjectKind: 'course',
  subjectLabel: '5° A',
  area: null,
  aCargoName: 'Elena Paz',
  legado: null,
} as unknown as DisenoPage;

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const respond = (status: number, body: unknown) =>
  fetchMock.mockResolvedValue({ status, json: async () => body } as unknown as Response);

describe('shapeCierres', () => {
  it('copies the answer field by field: https links only, a label required in the material, a reason only when revoked', () => {
    const shaped = shapeCierres(ANSWER);
    expect(shaped?.disenoId).toBe(DISENO_ANTES);
    expect(shaped?.year).toBe(2027);
    expect(shaped?.cierres[0]).toMatchObject({
      state: 'cumplida',
      nivelPartida: 1,
      nivelPrometido: 2,
      nivelAlcanzado: 2,
      evidenceLinks: [{ url: 'https://ejemplo.invalid/rubricas', label: 'Rúbricas del curso' }],
      materialLegado: [{ url: 'https://ejemplo.invalid/pauta', label: 'Pauta para el próximo año' }],
      revokeReason: null,
    });
    expect(shaped?.cierres[1]).toMatchObject({ state: 'revocada', nivelAlcanzado: null, evidenceLinks: [], revokeReason: REVOCADA.revoke_reason });
  });

  it.each([[null], [[]], [{ year: 2027, cierres: [] }], [{ diseno_id: 'x', year: 2027, cierres: [] }], [{ diseno_id: DISENO_ANTES, cierres: [] }], [{ diseno_id: DISENO_ANTES, year: 2027 }]])(
    'is null for %j',
    (data) => {
      expect(shapeCierres(data)).toBeNull();
    },
  );

  it('drops a row of an unknown state or with no práctica', () => {
    expect(shapeCierres({ ...ANSWER, cierres: [{ ...CUMPLIDA, state: 'otra' }, { ...CUMPLIDA, practica_name: '' }] })?.cierres).toEqual([]);
  });
});

describe('CierresLista', () => {
  it('draws what was promised, how it closed, the texts and the reason', () => {
    render(<CierresLista answer={shapeCierres(ANSWER)} />);
    const section = screen.getByTestId('legado-cierres');
    expect(within(section).getByRole('heading', { level: 2, name: 'Cómo cerraron las promesas de 2027' })).toBeInTheDocument();
    const [cumplida, revocada] = within(section).getAllByTestId('legado-cierre');
    expect(within(cumplida).getByRole('heading', { level: 3, name: 'Construcción de rúbricas' })).toBeInTheDocument();
    expect(cumplida).toHaveTextContent('Evaluación · Evaluación formativa');
    expect(cumplida).toHaveTextContent('La hizo Marta Ríos');
    expect(within(cumplida).getByTestId('legado-cierre-estado')).toHaveTextContent('Cumplida');
    expect(within(cumplida).getByTestId('legado-cierre-partida')).toHaveTextContent('Nivel de partida:Incipiente');
    expect(within(cumplida).getByTestId('legado-cierre-prometido')).toHaveTextContent('En Desarrollo');
    expect(within(cumplida).getByTestId('legado-cierre-alcanzado')).toHaveTextContent('Nivel alcanzado:En Desarrollo');
    expect(within(cumplida).getByRole('link', { name: /Rúbricas del curso/ })).toHaveAttribute('href', 'https://ejemplo.invalid/rubricas');
    expect(within(cumplida).getByRole('link', { name: /Pauta para el próximo año/ })).toHaveAttribute('target', '_blank');
    expect(within(cumplida).getAllByRole('link')).toHaveLength(2);
    expect(within(cumplida).getByTestId('legado-cierre-funciono')).toHaveTextContent('Qué funcionóRevisar las rúbricas con los estudiantes.');
    expect(within(cumplida).getByTestId('legado-cierre-no-funciono')).toHaveTextContent('El tiempo de la última unidad.');
    expect(within(cumplida).getByTestId('legado-cierre-recomiendo')).toHaveTextContent('Qué recomiendo a quien continúeEmpezar en marzo.');
    expect(within(cumplida).queryByTestId('legado-cierre-motivo')).not.toBeInTheDocument();
    expect(cumplida).toHaveTextContent('Se cerró el 2 de diciembre de 2027');

    expect(within(revocada).getByTestId('legado-cierre-estado')).toHaveTextContent('Revocada');
    expect(within(revocada).getByTestId('legado-cierre-motivo')).toHaveTextContent('Por qué se revocóCambió el horario del curso y no hubo espacio.');
    expect(within(revocada).queryByTestId('legado-cierre-alcanzado')).not.toBeInTheDocument();
    expect(within(revocada).queryAllByRole('link')).toHaveLength(0);
  });

  it('draws nothing for no answer or no closing', () => {
    const { container } = render(
      <>
        <CierresLista answer={null} />
        <CierresLista answer={{ disenoId: DISENO_ANTES, year: 2027, cierres: [] }} />
      </>,
    );
    expect(container.innerHTML).toBe('');
  });
});

describe('Cierres reads its route once', () => {
  it('draws the section when the route answers closings', async () => {
    respond(200, ANSWER);
    render(<Cierres disenoId={DISENO} />);
    expect(await screen.findByTestId('legado-cierres')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/diseno/cursos/${DISENO}/cierres`);
    expect(cierresApi(DISENO)).toBe(`/api/diseno/cursos/${DISENO}/cierres`);
  });

  it('with the answer as a prop, reads nothing', () => {
    render(<Cierres disenoId={DISENO} answer={shapeCierres(ANSWER)} />);
    expect(screen.getByTestId('legado-cierres')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('readCierres ends every answer it receives', () => {
  it('cancels the body of a 404 (real Response) and still gives null', async () => {
    const response = new Response(JSON.stringify({ error: 'No encontrado' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    const cancel = response.body ? vi.spyOn(response.body, 'cancel') : null;
    fetchMock.mockResolvedValue(response);
    await expect(readCierres(DISENO)).resolves.toBeNull();
    expect(cancel).not.toBeNull();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['500', 500, JSON.stringify(ANSWER)],
    ['200 that is not JSON', 200, 'no es json'],
    ['200 of another form', 200, JSON.stringify({ otra: 1 })],
  ])('uses the body of a %s answer (real Response) and gives null', async (_label, status, text) => {
    const response = new Response(text, { status });
    fetchMock.mockResolvedValue(response);
    await expect(readCierres(DISENO)).resolves.toBeNull();
    expect(response.bodyUsed).toBe(true);
  });

  it('a 200 with closings is still read and shaped', async () => {
    const response = new Response(JSON.stringify(ANSWER), { status: 200 });
    fetchMock.mockResolvedValue(response);
    await expect(readCierres(DISENO)).resolves.toEqual(shapeCierres(ANSWER));
    expect(response.bodyUsed).toBe(true);
  });

  it('is null without throwing for a 404 whose body is missing or refuses to cancel', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    await expect(readCierres(DISENO)).resolves.toBeNull();
    const refusing = new Response('{}', { status: 404 });
    if (refusing.body) vi.spyOn(refusing.body, 'cancel').mockRejectedValue(new TypeError('locked'));
    fetchMock.mockResolvedValue(refusing);
    await expect(readCierres(DISENO)).resolves.toBeNull();
  });
});

describe('the tab «Legado» with closings and without', () => {
  const tab = () => render(<CursoLegado page={PAGE} vista="legado" isACargo={false} callerPersonId="x" promesas={null} />);

  it.each([
    ['a 404', () => respond(404, { error: 'not found' })],
    ['a failure', () => fetchMock.mockRejectedValue(new Error('red'))],
    ['an empty list', () => respond(200, { ...ANSWER, cierres: [] })],
    ['another form', () => respond(200, { cierres: 'x' })],
  ])('keeps the guide and empty state on %s', async (_label, setUp) => {
    setUp();
    const before = tab();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    const vista = before.getByTestId('curso-vista');
    expect(vista.children).toHaveLength(2);
    expect(within(vista).getByTestId('guia-g01')).toHaveAttribute('aria-expanded', 'false');
    expect(within(vista).getByTestId('curso-sin-legado')).toBeInTheDocument();
    expect(within(vista).queryByTestId('legado-cierres')).not.toBeInTheDocument();
  });

  it('shows the closings below the legado when the route answers them', async () => {
    respond(200, ANSWER);
    tab();
    const section = await screen.findByTestId('legado-cierres');
    const vista = screen.getByTestId('curso-vista');
    expect(vista.firstElementChild).toContainElement(screen.getByTestId('guia-g01'));
    expect(Array.from(vista.children).slice(1).map((child) => child.getAttribute('data-testid'))).toEqual(['curso-sin-legado', 'legado-cierres']);
    expect(within(section).getAllByTestId('legado-cierre')).toHaveLength(2);
  });

  it('the other tabs read no closings', () => {
    render(<CursoLegado page={PAGE} vista="ruta" isACargo={false} callerPersonId="x" promesas={null} />);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
