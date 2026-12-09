// @vitest-environment jsdom
/**
 * Release GC3, part B: «Resumen Respuestas» in the new look, one case per state of gc3.md Part 2 (RR-1 to RR-6),
 * with today's words, links and conditions. A tester on «Diseño nuevo» under the real look provider; the frame is
 * a marker. Every account, school and answer is invented.
 */
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { overviewScenario, session } from '../../helpers/gc3bOverviewFixtures';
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

import { LookProvider } from '@/contexts/LookContext';
import ContextQuestionsOverview from '@/pages/admin/context-questions/overview';

const ME = 'admin-inventado-gc3b';
const CRUMBS = [{ label: 'Gestor de Cambio' }, { label: 'Resumen Respuestas' }];

async function nuevo(scenario: Scenario) {
  reset(scenario);
  auth.startWith(account(ME, 'nuevo'));
  const view = render(
    <AuthHarness>
      <LookProvider>
        <ContextQuestionsOverview />
      </LookProvider>
    </AuthHarness>
  );
  await settle();
  return view;
}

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

describe('«Resumen Respuestas» in the new look', () => {
  it('RR-1: while the role check runs, a spinner inside the frame (no visible text), with the breadcrumbs', async () => {
    await nuevo(overviewScenario({ session: 'pending' }));
    const loading = screen.getByTestId('resumen-nuevo-loading');
    expect(within(loading).getByRole('status')).toBeInTheDocument();
    expect(loading.textContent).toBe('Cargando…');
    expect(loading.querySelector('.sr-only')?.textContent).toBe('Cargando…');
    expect(fx.frames.at(-1)?.breadcrumbs).toEqual(CRUMBS);
    expect(screen.queryByTestId('resumen-nuevo-body')).toBeNull();
  });

  it('RR-2: not an admin: nothing drawn, sent to /dashboard as today', async () => {
    const view = await nuevo(overviewScenario({ roles: ['docente'] }));
    expect(view.container.innerHTML).toBe('');
    expect(fx.log).toContainEqual({ 'router.push': '/dashboard' });
  });

  it('RR-3: the header and three figure tiles with today’s words and counts', async () => {
    await nuevo(overviewScenario());
    expect(screen.getByRole('heading', { level: 1, name: 'Contexto Transversal — Vista Global' })).toBeInTheDocument();
    expect(screen.getByText('Respuestas de todas las escuelas')).toBeInTheDocument();
    const total = screen.getByText('Total Escuelas').parentElement!;
    expect(total.textContent).toBe('Total Escuelas3');
    expect(screen.getByText('Con Contexto Estructural').parentElement!.textContent).toBe('Con Contexto Estructural2/ 3');
    expect(screen.getByText('Con Respuestas Personalizadas').parentElement!.textContent).toBe('Con Respuestas Personalizadas2/ 3');
    expect(screen.getByRole('link', { name: 'Administrar Preguntas' })).toHaveAttribute('href', '/admin/context-questions');
    expect(fx.frames.at(-1)).toMatchObject({ currentPage: 'context-overview', pageTitle: '', breadcrumbs: CRUMBS, isAdmin: true });
  });

  it('RR-4: the overview loading: «Cargando datos...»', async () => {
    await nuevo({ ...overviewScenario(), fetch: () => 'pending' });
    expect(screen.getByText('Cargando datos...')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('RR-5: no schools: «No hay escuelas registradas.»', async () => {
    await nuevo(overviewScenario({ overview: { schools: [], structuralContextBySchool: {}, customResponsesBySchool: {}, questions: [] } }));
    expect(screen.getByText('No hay escuelas registradas.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('RR-5: a failed overview also shows «No hay escuelas registradas.», with today’s toast', async () => {
    await nuevo(overviewScenario({ status: 500 }));
    expect(screen.getByText('No hay escuelas registradas.')).toBeInTheDocument();
    expect(fx.log).toContainEqual({ 'toast.error': 'Error al cargar la vista general' });
  });

  it('RR-6: the table: today’s heads, a row per school linked to its Contexto Transversal, the answers by kind', async () => {
    const view = await nuevo(overviewScenario());
    const table = screen.getByRole('table');
    const heads = within(table).getAllByRole('columnheader').map((th) => th.textContent);
    expect(heads).toEqual([
      'Escuela', 'Total Estudiantes', 'Niveles', 'Ano Impl.', 'Sist. Periodos',
      '¿Tiene biblioteca?', 'Número de salas', 'Escala de clima', 'Jornada', 'Talleres que ofrece la escuela...', 'Comentario', 'Descripción',
    ]);
    expect(within(table).getByRole('columnheader', { name: 'Talleres que ofrece la escuela...' })).toHaveAttribute(
      'title',
      'Talleres que ofrece la escuela durante el año'
    );
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByRole('link', { name: 'Escuela Inventada Norte' })).toHaveAttribute(
      'href',
      '/school/transversal-context?school_id=990101'
    );
    expect(within(rows[2]).getByRole('link', { name: 'Liceo de Prueba Oriente' })).toHaveAttribute(
      'href',
      '/school/transversal-context?school_id=990103'
    );
    // The first school: every answer kind, through today's helpers.
    const first = rows[0];
    expect(first.textContent).toContain((1234).toLocaleString('es-CL'));
    expect(within(first).getByText('Kinder')).toBeInTheDocument();
    expect(within(first).getByText('1° Básico')).toBeInTheDocument();
    expect(first.textContent).toContain('Ano 2');
    expect(within(first).getByText('semestral')).toHaveClass('capitalize');
    expect(within(first).getByText('12')).toBeInTheDocument();
    expect(within(first).getByText('4')).toBeInTheDocument();
    expect(within(first).getByText('Completa')).toBeInTheDocument();
    expect(within(first).getByText('Música, Ajedrez')).toBeInTheDocument();
    expect(within(first).getByText('Breve')).toBeInTheDocument();
    const long = 'Una descripción inventada que es bastante larga para pasar de cincuenta caracteres.';
    expect(within(first).getByTitle(long).textContent).toBe(long.slice(0, 50) + '...');
    // The second: more than three levels, no year nor period, a «no», an empty list, an empty text.
    const second = rows[1];
    expect(within(second).getByText('5 niveles')).toBeInTheDocument();
    expect(within(second).getAllByText('—')).toHaveLength(2 + 6);
    // The third: no structural context, no answers: a dash in every cell but the name.
    const third = rows[2];
    expect(within(third).getAllByText('—')).toHaveLength(4 + 7);
    // No accessible name is added: today's page has no aria-label.
    expect(view.container.querySelectorAll('[aria-label]')).toHaveLength(0);
  });

  it('GC3 B send-back 2: from 761 px up a question’s head wraps inside its 200 px column; the five fixed heads stay as the kit draws them', async () => {
    await nuevo(overviewScenario());
    const heads = within(screen.getByRole('table')).getAllByRole('columnheader');
    const wrap = ['max-w-[200px]', 'min-[761px]:min-w-[200px]', 'min-[761px]:!whitespace-normal', 'min-[761px]:break-words'];
    expect(heads).toHaveLength(12);
    for (const th of heads.slice(0, 5)) {
      for (const c of wrap) expect(th).not.toHaveClass(c);
    }
    for (const th of heads.slice(5)) {
      expect(th).toHaveClass(...wrap);
      // No phone-width class on the head: under 761 px the head row is not drawn.
      expect([...th.classList].some((c) => c.startsWith('max-[760px]:'))).toBe(false);
    }
  });

  it('a session without a token: today’s toast, and no request for the overview', async () => {
    await nuevo(overviewScenario({ session: session({ token: false }) }));
    expect(fx.log).toContainEqual({ 'toast.error': 'Error de autenticacion' });
    expect(fx.log.some((e: any) => typeof e === 'object' && 'fetch' in e)).toBe(false);
  });
});
