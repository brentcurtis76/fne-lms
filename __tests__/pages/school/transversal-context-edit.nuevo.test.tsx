// @vitest-environment jsdom
/**
 * Release GC3, part B: «Cuestionario Transversal» in the new look, by the states of gc3.md Part 2 (CE-1 to CE-3).
 * The page keeps ONE tree (B2): every case renders the same scenario in both looks and proves that, with the
 * classes taken away, the two markups are the same (same elements, places, types, attributes, texts); then that
 * the new look's classes are the ones of `contextoEditarClases.ts`, and today's words, testids and conditions are
 * there. The two change histories are markers that print their props and write down their mounts (their new look
 * is part A's). Every account, school and answer is invented.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { ADMIN, CONSULTOR, OTHER_SCHOOL_ID, SAVED_CONTEXT, SCHOOL_ID, editScenario } from '../../helpers/gc3bEditFixtures';
import { fillEverything } from '../../helpers/gc3bEditSteps';
import { AuthHarness, account, auth } from '../../helpers/lookAuthHarness';
import { E } from '@/components/gestor-nuevo/contexto-editar/contextoEditarClases';

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3bFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3bFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3bFakes');
  const h = await import('../../helpers/lookAuthHarness');
  return { useSupabaseClient: () => f.client, useSessionContext: h.useSessionContext };
});
vi.mock('@/contexts/AuthContext', async () => ({ useAuth: (await import('../../helpers/lookAuthHarness')).useAuth }));
vi.mock('react-hot-toast', async () => {
  const f = await import('../../helpers/gc3bFakes');
  return { toast: f.toast, default: f.toast };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../../helpers/gc3bFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', async () => ({
  ResponsiveFunctionalPageHeader: (await import('../../helpers/gc3bFakes')).FakeHeader,
}));
vi.mock('@/components/school/ChangeHistorySection', async () => ({
  default: (await import('../../helpers/gc3bFakes')).pieceMarker('ChangeHistorySection'),
}));

import { LookProvider } from '@/contexts/LookContext';
import TransversalContextEdit from '@/pages/school/transversal-context/edit';

const ME = 'directivo-inventado-gc3b-edit';
const CRUMBS = [{ label: 'Gestor de Cambio' }, { label: 'Contexto Transversal' }, { label: 'Cuestionario Transversal' }];
const ANSWERED = [{ question_id: 'q-text', response: 'Proyecto inventado' }];

type Step = () => void | Promise<void>;
const submit = () => fireEvent.click(screen.getByTestId('context-submit'));

async function draw(look: 'nuevo' | 'clasico', scenario: Scenario, steps: Step[] = []) {
  cleanup();
  reset(scenario);
  auth.startWith(account(ME, look));
  const view = render(
    <AuthHarness>
      <LookProvider>
        <TransversalContextEdit />
      </LookProvider>
    </AuthHarness>
  );
  await settle();
  for (const step of steps) {
    await act(async () => {
      await step();
    });
    await settle();
  }
  return view;
}

/** The markup with every class and the frame's printed props taken away. */
function withoutClasses(container: HTMLElement): string {
  const copy = container.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[class]').forEach((el) => el.removeAttribute('class'));
  copy.querySelectorAll('[data-marker="MainLayout"]').forEach((el) => el.removeAttribute('data-props'));
  return copy.innerHTML;
}

/** Both looks on the same scenario: the same tree without classes; the new look is then left on screen. */
async function sameTree(scenario: () => Scenario, steps: Step[] = []) {
  const classic = withoutClasses((await draw('clasico', scenario(), steps)).container);
  const view = await draw('nuevo', scenario(), steps);
  expect(withoutClasses(view.container)).toBe(classic);
  return view;
}

const cls = (el: Element | null) => el?.getAttribute('class');

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  document.documentElement.removeAttribute('data-look');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('«Cuestionario Transversal» in the new look', () => {
  it('CE-1: loading: today’s «Cargando...» element with the new classes, no frame (as today)', async () => {
    const view = await sameTree(() => editScenario({ session: 'pending' }));
    const text = screen.getByText('Cargando...');
    expect(cls(text)).toBe(E.cargandoTexto);
    expect(cls(text.parentElement)).toBe(E.cargando);
    expect(view.container.querySelector('[data-marker="MainLayout"]')).toBeNull();
  });

  it('CE-1: an admin without a school stays loading, as today', async () => {
    await sameTree(() => editScenario({ roles: ADMIN }));
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
  });

  it.each([
    ['no roles', () => editScenario({ roles: [] })],
    ['a consultor', () => editScenario({ roles: CONSULTOR })],
  ])('CE-2: %s: «Acceso Denegado» with today’s words and link, the breadcrumbs', async (_n, scenario) => {
    await sameTree(scenario);
    expect(cls(screen.getByRole('heading', { name: 'Acceso Denegado' }))).toBe(E.negadoTitulo);
    expect(screen.getByText('No tiene permiso para editar el contexto transversal.')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Ir al Panel' });
    expect(link).toHaveAttribute('href', '/dashboard');
    expect(cls(link)).toBe(E.negadoBoton);
    expect(fx.frames.at(-1)).toMatchObject({ breadcrumbs: CRUMBS, isAdmin: false, currentPage: 'transversal-context' });
  });

  it('CE-3: the questionnaire: header, back link, every question kind, the two histories, the breadcrumbs', async () => {
    await sameTree(() => editScenario({ context: SAVED_CONTEXT }));
    expect(fx.frames.at(-1)).toMatchObject({ breadcrumbs: CRUMBS, isAdmin: true });
    const header = JSON.parse(document.querySelector('[data-marker="ResponsiveFunctionalPageHeader"]')!.getAttribute('data-props')!);
    expect(header).toMatchObject({ title: 'Cuestionario Transversal', subtitle: 'Escuela Inventada del Cuestionario' });
    const back = screen.getByRole('link', { name: 'Volver al dashboard' });
    expect(back).toHaveAttribute('href', `/school/transversal-context?school_id=${SCHOOL_ID}`);
    expect(cls(back)).toBe(E.volver);
    for (const title of ['Total de estudiantes', 'Niveles que imparte', 'Cursos por nivel', 'Año de implementación', 'Programa Inicia', 'Sistema de períodos']) {
      expect(cls(screen.getByRole('heading', { name: title }))).toBe(E.pregunta);
    }
    expect(screen.queryByText('Pregunta diferida')).toBeNull();
    expect(screen.queryByText('Pregunta inactiva')).toBeNull();
    // Chosen options are filled, the others not (today's conditions).
    expect(cls(screen.getByRole('button', { name: 'Kinder' }))).toBe(E.opcion(true, 'chip'));
    expect(cls(screen.getByRole('button', { name: '1° Básico' }))).toBe(E.opcion(false, 'chip'));
    expect(cls(screen.getByRole('button', { name: 'Año 2' }))).toBe(E.opcion(true, 'boton'));
    expect(cls(screen.getByRole('button', { name: '40 horas' }))).toBe(E.opcion(true, 'boton'));
    expect(cls(screen.getByRole('button', { name: 'Semestral 2 períodos por año' }))).toBe(E.opcion(true, 'bloque'));
    expect(cls(screen.getByRole('button', { name: 'Trimestral 3 períodos por año' }))).toBe(E.opcion(false, 'bloque'));
    expect(cls(screen.getByPlaceholderText('Ej: 500'))).toBe(E.campo(false, 'corto'));
    expect(cls(screen.getByPlaceholderText('Ej: 2024'))).toBe(E.campoAnio);
    // The generic kinds.
    expect(screen.getByText('Nombre del proyecto').tagName).toBe('LABEL');
    expect(cls(screen.getByText('Nombre del proyecto'))).toBe(E.preguntaEtiqueta);
    expect(cls(screen.getByText('*'))).toBe(E.obligatoria);
    expect(cls(screen.getByPlaceholderText('Escriba aquí'))).toBe(E.campo(false, 'ancho'));
    expect(cls(document.querySelector('textarea'))).toBe(E.campo(false, 'ancho'));
    expect(cls(screen.getByRole('combobox'))).toBe(E.campo(false, 'medio'));
    expect(screen.getByRole('option', { name: '-- Seleccionar --' })).toBeInTheDocument();
    expect(cls(screen.getByRole('button', { name: '3' }))).toBe(E.opcion(false, 'cuadro'));
    expect(cls(screen.getByRole('button', { name: 'Huerto' }))).toBe(E.opcion(false, 'chip'));
    // The histories: two, mounted once each, with today's props.
    const histories = [...document.querySelectorAll('[data-marker="ChangeHistorySection"]')].map((el) => JSON.parse(el.getAttribute('data-props')!));
    expect(histories.map((h) => h.feature)).toEqual(['transversal_context', 'context_responses']);
    expect(histories[1].fieldLabels).toEqual({
      'q-text': 'Nombre del proyecto',
      'q-area': 'Descripción del proyecto',
      'q-num': 'Número de salas',
      'q-scale': 'Clima escolar',
      'q-bool': '¿Tiene biblioteca?',
      'q-select': 'Jornada',
      'q-multi': 'Talleres',
    });
    expect(fx.log.filter((e: any) => e.mount === 'ChangeHistorySection')).toHaveLength(2);
    // The submit: today's testid and words.
    const save = screen.getByTestId('context-submit');
    expect(save.textContent).toBe('Guardar');
    expect(cls(save)).toBe(E.guardar);
    expect(cls(screen.getByRole('link', { name: 'Cancelar' }))).toBe(E.cancelar);
  });

  it('CE-3: the year changed: the warning `context-year-change-warning`, role alert, today’s words', async () => {
    await sameTree(() => editScenario({ roles: ADMIN, query: { school_id: String(OTHER_SCHOOL_ID) }, context: SAVED_CONTEXT }), [
      () => fireEvent.click(screen.getByRole('button', { name: 'Año 3' })),
    ]);
    const warning = screen.getByTestId('context-year-change-warning');
    expect(warning).toHaveAttribute('role', 'alert');
    expect(cls(warning)).toBe(E.aviso);
    expect(warning.textContent).toContain('Está cambiando el año de implementación de 2 a 3.');
    expect(cls(screen.getByRole('button', { name: 'Año 3' }))).toBe(E.opcion(true, 'boton'));
  });

  it('CE-3: submitted empty: today’s required-field errors', async () => {
    await sameTree(() => editScenario(), [submit]);
    for (const text of ['Ingrese el número total de estudiantes', 'Seleccione al menos un nivel', 'Este campo es obligatorio']) {
      expect(cls(screen.getByText(text))).toBe(E.error);
    }
    expect(cls(screen.getByPlaceholderText('Ej: 500'))).toBe(E.campo(true, 'corto'));
    expect(cls(screen.getByPlaceholderText('Escriba aquí'))).toBe(E.campo(true, 'ancho'));
  });

  it('CE-3: blocked courses: `context-blocked-courses` with today’s words and counts', async () => {
    await sameTree(
      () =>
        editScenario({
          context: SAVED_CONTEXT,
          responses: ANSWERED,
          post: {
            status: 409,
            body: {
              code: 'courses_have_dependencies',
              error: 'Mensaje inventado de cursos bloqueados',
              blockedCourses: [{ id: 'c1', course_name: '3° Básico A', grade_level: '3_basico', activeAssignments: 1, inactiveAssignments: 2, instances: 1, archivedInstances: 1 }],
            },
          },
        }),
      [submit]
    );
    const blocked = screen.getByTestId('context-blocked-courses');
    expect(blocked).toHaveAttribute('role', 'alert');
    expect(cls(blocked)).toBe(E.alerta);
    expect(blocked.textContent).toContain('No se guardó el contexto');
    expect(blocked.textContent).toContain('3° Básico A: 1 docente asignado (2 en el historial), 1 registro activo (1 archivado)');
  });

  it('CE-3: the context already exists: `context-save-error`', async () => {
    await sameTree(() => editScenario({ context: SAVED_CONTEXT, responses: ANSWERED, post: { status: 409, body: { code: 'context_already_exists' } } }), [submit]);
    const error = screen.getByTestId('context-save-error');
    expect(error).toHaveAttribute('role', 'alert');
    expect(cls(error)).toBe(E.alerta);
    expect(error.textContent).toBe('Esta escuela ya tiene un contexto transversal guardado. Recargue la página para editarlo.');
  });

  it('CE-3: saving: «Guardando...» with today’s spinner sign, the button disabled', async () => {
    await sameTree(() => editScenario({ context: SAVED_CONTEXT, responses: ANSWERED, post: 'pending' }), [submit]);
    const save = screen.getByTestId('context-submit');
    expect(save).toBeDisabled();
    expect(save.textContent).toBe('◠Guardando...');
    expect(cls(save.querySelector('span'))).toBe(E.giro);
  });

  it('CE-3: everything answered, then saved: the same tree after every step, then back to the dashboard', async () => {
    await sameTree(() => editScenario({ context: SAVED_CONTEXT }), [...fillEverything(), submit]);
    expect(fx.log).toContainEqual({ 'router.push': `/school/transversal-context?school_id=${SCHOOL_ID}` });
  });

  it('no accessible name is added', async () => {
    const view = await draw('nuevo', editScenario({ context: SAVED_CONTEXT }));
    expect(view.container.querySelectorAll('[aria-label]')).toHaveLength(0);
  });
});
