// @vitest-environment jsdom
/**
 * Release GC3, part B: «Plan de Migración» in the new look, one case per state of gc3.md Part 2 (PM-1 to PM-10),
 * with today's words, testids and conditions. A tester on «Diseño nuevo» under the real look provider; the frame is
 * a marker; the two school pieces are markers that print the props the page gives them (their new look is part
 * A's, and is not tested here). Every account, school and grade is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import {
  ADMIN,
  CONSULTOR,
  DOCENTE,
  OTHER_SCHOOL_ID,
  SCHOOL_ID,
  YEAR5_GI_ENTRIES,
  planScenario,
} from '../../helpers/gc3bPlanFixtures';
import { AuthHarness, account, auth } from '../../helpers/lookAuthHarness';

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
vi.mock('@/components/school/CompletionStatusBadge', async () => ({
  default: (await import('../../helpers/gc3bFakes')).pieceMarker('CompletionStatusBadge'),
}));
vi.mock('recharts', () => {
  const Box = ({ children }: { children?: React.ReactNode }) => <div data-marker="recharts">{children}</div>;
  return { ResponsiveContainer: Box, PieChart: Box, Pie: Box, Cell: Box };
});

import { LookProvider } from '@/contexts/LookContext';
import MigrationPlanPage from '@/pages/school/migration-plan/index';

const ME = 'directivo-inventado-gc3b';
const CRUMBS = [{ label: 'Gestor de Cambio' }, { label: 'Plan de Migración' }];

async function nuevo(scenario: Scenario) {
  reset(scenario);
  auth.startWith(account(ME, 'nuevo'));
  const view = render(
    <AuthHarness>
      <LookProvider>
        <MigrationPlanPage />
      </LookProvider>
    </AuthHarness>
  );
  await settle();
  return view;
}

const props = (name: string) => JSON.parse(document.querySelector(`[data-marker="${name}"]`)!.getAttribute('data-props')!);
const mounts = (name: string) => fx.log.filter((e: any) => typeof e === 'object' && e.mount === name).length;
const rings = () => screen.getAllByTestId('anillo-porcentaje');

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

describe('«Plan de Migración» in the new look', () => {
  it('PM-1: loading: «Cargando...» inside the frame, with the breadcrumbs', async () => {
    await nuevo(planScenario({ session: 'pending' }));
    expect(within(screen.getByTestId('plan-nuevo-loading')).getByText('Cargando...')).toBeInTheDocument();
    expect(fx.frames.at(-1)).toMatchObject({ currentPage: 'migration-plan', breadcrumbs: CRUMBS });
  });

  it.each([
    ['no roles', planScenario({ roles: [] })],
    ['a docente', planScenario({ roles: DOCENTE })],
    ['the plan refused (403)', planScenario({ plan: { status: 403, body: { error: 'Sin acceso inventado' } } })],
    ['an admin whose plan read throws', planScenario({ roles: ADMIN, query: { school_id: String(SCHOOL_ID) }, plan: 'throw' })],
  ])('PM-2: %s: «Acceso Denegado», today’s words and «Ir al Panel»; the frame as today’s (isAdmin false)', async (_n, scenario) => {
    await nuevo(scenario);
    expect(screen.getByRole('heading', { name: 'Acceso Denegado' })).toBeInTheDocument();
    expect(screen.getByText('No tienes permiso para acceder al Plan de Migración.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al Panel' })).toHaveAttribute('href', '/dashboard');
    expect(fx.frames.at(-1)).toMatchObject({ isAdmin: false, breadcrumbs: CRUMBS });
    expect(screen.queryByText('Matriz de Migración')).toBeNull();
    expect(screen.queryByTestId('migration-plan-save')).toBeNull();
  });

  it('PM-2: the refused plan keeps today’s toast', async () => {
    await nuevo(planScenario({ plan: { status: 403, body: { error: 'Sin acceso inventado' } } }));
    expect(fx.log).toContainEqual({ 'toast.error': 'Sin acceso inventado' });
  });

  it('PM-3: an admin without a school: the picker; a school pressed goes to its address', async () => {
    await nuevo(planScenario({ roles: ADMIN }));
    expect(screen.getByRole('heading', { level: 1, name: 'Plan de Migración' })).toBeInTheDocument();
    expect(screen.getByText('Selecciona una escuela')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Selecciona una Escuela' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Colegio Ficticio del Plan' }));
    expect(fx.log.at(-1)).toEqual({ 'router.push': `/school/migration-plan?school_id=${OTHER_SCHOOL_ID}` });
    expect(fx.frames.at(-1)).toMatchObject({ isAdmin: true });
  });

  it('PM-4: an admin without a school and no schools: «Sin Escuela Asignada»', async () => {
    await nuevo(planScenario({ roles: ADMIN, schools: { body: { schools: [] } } }));
    expect(screen.getByRole('heading', { name: 'Sin Escuela Asignada' })).toBeInTheDocument();
    expect(screen.getByText('No se encontró una escuela asociada a tu cuenta.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al Panel' })).toHaveAttribute('href', '/dashboard');
  });

  it('PM-5: the completion badge with today’s props; a directivo’s back link; «Ver Contexto Transversal»', async () => {
    await nuevo(planScenario());
    expect(screen.getByRole('heading', { level: 1, name: 'Plan de Migración' })).toBeInTheDocument();
    expect(screen.getByText('Escuela Inventada del Plan')).toBeInTheDocument();
    expect(props('CompletionStatusBadge')).toEqual({
      isCompleted: true,
      completedByName: 'Persona Inventada',
      completedAt: '2026-03-02T12:00:00.000Z',
      lastUpdatedByName: 'Otra Persona Inventada',
      lastUpdatedAt: '2026-04-05T12:00:00.000Z',
    });
    expect(screen.getByRole('link', { name: 'Volver al Contexto Transversal' })).toHaveAttribute('href', '/school/transversal-context');
    expect(screen.queryByText('Volver a Selección de Escuelas')).toBeNull();
    expect(screen.getByRole('link', { name: 'Ver Contexto Transversal' })).toHaveAttribute(
      'href',
      `/school/transversal-context?school_id=${SCHOOL_ID}`
    );
    expect(screen.getByText('Planificación de Generaciones')).toBeInTheDocument();
    expect(screen.getByText('Año actual de transformación:').parentElement!.textContent).toBe('Año actual de transformación: Año 2');
  });

  it('PM-5: no completion status: no badge; an admin gets «Volver a Selección de Escuelas»', async () => {
    await nuevo(planScenario({ roles: ADMIN, query: { school_id: String(SCHOOL_ID) }, completion: { status: 500, body: {} } }));
    expect(document.querySelector('[data-marker="CompletionStatusBadge"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Volver a Selección de Escuelas' }));
    await settle();
    expect(fx.log).toContainEqual({ 'router.push': '/school/migration-plan', rest: '{"rest":["«undefined»",{"shallow":true}]}' });
  });

  it('PM-6: five rings with today’s percentages, year 2 marked «(Actual)»; the GI inputs change them', async () => {
    await nuevo(planScenario());
    expect(document.querySelector('[data-marker="recharts"]')).toBeNull();
    expect(screen.getByText('Proyección de Transformación')).toBeInTheDocument();
    expect(screen.getByText('Porcentaje estimado de transformación al final de cada año')).toBeInTheDocument();
    // Grades: one always GT, one GI in years 1-2, one GI in years 1-4; GI 10, 25, 50, 75, 100 %.
    expect(rings().map((r) => r.textContent)).toEqual(['40%', '50%', '83%', '92%', '100%']);
    expect(rings().map((r) => r.getAttribute('data-actual'))).toEqual(['false', 'true', 'false', 'false', 'false']);
    const proyeccion = screen.getByTestId('plan-nuevo-proyeccion');
    expect(within(proyeccion).getAllByText('(Actual)')).toHaveLength(1);
    expect(within(proyeccion).getByText('GI', { selector: 'strong' })).toBeInTheDocument();
    const inputs = within(proyeccion).getAllByRole('spinbutton');
    expect(inputs).toHaveLength(5);
    expect(inputs.map((i) => (i as HTMLInputElement).value)).toEqual(['10', '25', '50', '75', '100']);
    for (const input of inputs) {
      expect(input).toHaveAttribute('min', '0');
      expect(input).toHaveAttribute('max', '100');
    }
    fireEvent.change(inputs[0], { target: { value: '40' } });
    expect(rings()[0].textContent).toBe('60%');
    fireEvent.change(inputs[0], { target: { value: '150' } });
    expect((inputs[0] as HTMLInputElement).value).toBe('40');
  });

  it('PM-6, PM-10: no grades: no projection, no history', async () => {
    await nuevo(planScenario({ grades: [] }));
    expect(screen.queryByTestId('plan-nuevo-proyeccion')).toBeNull();
    expect(document.querySelector('[data-marker="ChangeHistorySection"]')).toBeNull();
    expect(screen.getByText('Matriz de Migración')).toBeInTheDocument();
  });

  it('PM-7: year 5 with a GI grade: «Advertencia» as a warning notice; not without', async () => {
    await nuevo(planScenario({ entries: YEAR5_GI_ENTRIES }));
    const notice = screen.getByTestId('plan-nuevo-advertencia');
    expect(notice).toHaveAttribute('data-tone', 'warning');
    expect(notice.textContent).toContain('Advertencia');
    expect(notice.textContent).toContain('El Año 5 tiene niveles marcados como GI. Se recomienda que todos los niveles sean GT en el Año 5.');
    cleanup();
    await nuevo(planScenario());
    expect(screen.queryByText('Advertencia')).toBeNull();
  });

  it('PM-8: the cells: today’s titles and disabled states for a directivo; a click toggles', async () => {
    await nuevo(planScenario());
    const table = screen.getByRole('table');
    expect(within(table).getAllByTitle('Este nivel es siempre GT')).toHaveLength(5);
    for (const cell of within(table).getAllByTitle('Este nivel es siempre GT')) expect(cell).toBeDisabled();
    expect(within(table).getAllByTitle('Clic para cambiar a GT')).toHaveLength(6);
    expect(within(table).getAllByTitle('Clic para cambiar a GI')).toHaveLength(4);
    expect(within(table).getAllByTitle('Siempre GT')).toHaveLength(1);
    expect(within(table).getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Nivel', 'Año 1', 'Año 2(Actual)', 'Año 3', 'Año 4', 'Año 5',
    ]);
    fireEvent.click(within(table).getAllByTitle('Clic para cambiar a GT')[0]);
    expect(within(table).getAllByTitle('Clic para cambiar a GT')).toHaveLength(5);
  });

  it('PM-8, PM-9: a consultor: every cell «Solo lectura» and disabled, no save', async () => {
    await nuevo(planScenario({ roles: CONSULTOR, query: { school_id: String(SCHOOL_ID) } }));
    const table = screen.getByRole('table');
    expect(within(table).getAllByTitle('Solo lectura')).toHaveLength(10);
    for (const cell of within(table).getAllByTitle('Solo lectura')) expect(cell).toBeDisabled();
    expect(screen.queryByTestId('migration-plan-save')).toBeNull();
    expect(screen.getByText('Todos los cambios guardados')).toBeInTheDocument();
  });

  it('PM-9: the status line and the save: saved, changed (warning), saving, saved again', async () => {
    const scenario = planScenario();
    const base = scenario.fetch!;
    await nuevo({
      ...scenario,
      fetch: (key, init) => {
        if (key === 'PUT /api/school/migration-plan') {
          return 'pending';
        }
        return base(key, init);
      },
    });
    expect(screen.getByText('Todos los cambios guardados')).toBeInTheDocument();
    const save = screen.getByTestId('migration-plan-save');
    expect(save).toBeDisabled();
    expect(save.textContent).toBe('Guardar Plan');
    fireEvent.click(screen.getAllByTitle('Clic para cambiar a GI')[0]);
    const changed = screen.getByText('Tienes cambios sin guardar');
    expect(changed.closest('[data-tone]')).toHaveAttribute('data-tone', 'warning');
    expect(save).not.toBeDisabled();
    fireEvent.click(save);
    await settle();
    expect(screen.getByTestId('migration-plan-save').textContent).toBe('Guardando...');
    expect(screen.getByTestId('migration-plan-save')).toBeDisabled();
  });

  it('PM-9: the save succeeds: today’s toast, «Todos los cambios guardados»', async () => {
    await nuevo(planScenario());
    fireEvent.click(screen.getAllByTitle('Clic para cambiar a GI')[0]);
    fireEvent.click(screen.getByTestId('migration-plan-save'));
    await settle();
    expect(fx.log).toContainEqual({ 'toast.success': 'Plan de migración guardado exitosamente' });
    expect(screen.getByText('Todos los cambios guardados')).toBeInTheDocument();
  });

  it('PM-9: a plan never saved: «Plan sin guardar…» and the save enabled', async () => {
    await nuevo(planScenario({ entries: [] }));
    expect(screen.getByText('Plan sin guardar: se muestra lo que el sistema aplica hoy')).toBeInTheDocument();
    expect(screen.getByTestId('migration-plan-save')).not.toBeDisabled();
  });

  it('PM-10: the history: mounted once, with today’s props, after the matrix', async () => {
    await nuevo(planScenario());
    expect(mounts('ChangeHistorySection')).toBe(1);
    const p = props('ChangeHistorySection');
    expect(p.schoolId).toBe(SCHOOL_ID);
    expect(p.feature).toBe('migration_plan');
    expect(p.fieldLabels['2-7']).toBe('Año 2, Tercero Básico');
    expect(Object.keys(p.fieldLabels)).toHaveLength(15);
    const body = screen.getByTestId('plan-nuevo-body');
    const history = document.querySelector('[data-marker="ChangeHistorySection"]')!;
    expect(body.contains(history)).toBe(true);
    expect(screen.getByRole('table').compareDocumentPosition(history) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('no accessible name is added (today’s page has none)', async () => {
    const view = await nuevo(planScenario());
    expect(view.container.querySelectorAll('[aria-label]')).toHaveLength(0);
  });
});
