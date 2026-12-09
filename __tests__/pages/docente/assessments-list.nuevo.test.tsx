// @vitest-environment jsdom
/**
 * Release GC3, part C: «Mis Registros» in the new look, one case per state of gc3.md Part 2 (DL-1 to DL-7), and
 * `isNewerVersion` on fixtures: the new card decides «Actualizado» exactly as today's. The look is mocked to
 * «nuevo»; the page's data and handlers are the real ones behind `gc3cFakes.tsx`. All data invented.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { datesInUtc, fakeFetch, g, reset, settle, type Scenario } from '../../helpers/gc3cFakes';
import { change } from '../../helpers/gc3cSame';
import { ASSESSMENTS, DOCENTE, LIST_ALL, NOT_NEWER, listFor } from '../../helpers/gc3cDocente';
import { versionesDe } from '@/components/gestor-nuevo/docente/docenteNuevo';

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3cFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3cFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3cFakes');
  return { useSupabaseClient: () => f.client };
});
vi.mock('@/contexts/LookContext', async () => ({ useLook: (await import('../../helpers/gc3cFakes')).useFakeLook }));
vi.mock('react-hot-toast', async () => {
  const f = await import('../../helpers/gc3cFakes');
  return { toast: f.toast, default: f.toast, Toaster: () => null };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../../helpers/gc3cFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', async () => {
  const f = await import('../../helpers/gc3cFakes');
  return { ResponsiveFunctionalPageHeader: f.marker('ResponsiveFunctionalPageHeader', true) };
});
vi.mock('@/components/tutorials/HelpButton', async () => ({ default: (await import('../../helpers/gc3cFakes')).marker('HelpButton') }));

import DocenteAssessmentsPage from '@/pages/docente/assessments';

async function draw(s: Scenario) {
  reset(s, { pathname: '/docente/assessments' });
  g.look = 'nuevo';
  const view = render(<DocenteAssessmentsPage />);
  await settle();
  return view;
}
const listing = (assessments: unknown = ASSESSMENTS): Scenario => ({ session: DOCENTE, fetch: { [LIST_ALL]: { body: { assessments } } } });
const card = (name: string, n = 0) => screen.getAllByText(name)[n].closest('[class*="rounded-lg"]') as HTMLElement;
const toneOf = (scope: HTMLElement, text: string) =>
  within(scope).getAllByText(text).map((el) => el.closest('[data-tone]')).find(Boolean)?.getAttribute('data-tone');

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  datesInUtc(vi.spyOn as any);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('«Mis Registros», new look', () => {
  it('DL-1: before the session answers, the frame with the crumbs and «Cargando...»', async () => {
    await draw({ session: 'pending' });
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
    expect(g.props.MainLayout.breadcrumbs).toEqual([{ label: 'Gestor de Cambio' }, { label: 'Mis Registros' }]);
    expect(g.props.MainLayout.currentPage).toBe('assessments');
  });

  it('DL-2: the list loading: «Cargando registros...»', async () => {
    await draw({ session: DOCENTE, fetch: { [LIST_ALL]: 'pending' } });
    expect(screen.getByText('Cargando registros...')).toBeInTheDocument();
  });

  it('DL-3: none — today’s two lines', async () => {
    await draw(listing([]));
    expect(screen.getByText('No hay registros asignados')).toBeInTheDocument();
    expect(screen.getByText('Cuando te asignen registros, aparecerán aquí.')).toBeInTheDocument();
  });

  it('DL-4: the sections with their counts, only when not empty', async () => {
    await draw(listing());
    expect(screen.getByRole('heading', { name: 'Por Completar (2)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Completados (1)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Archivados (1)' })).toBeInTheDocument();
    cleanup();
    await draw(listing([ASSESSMENTS[1]]));
    expect(screen.getByRole('heading', { name: 'Por Completar (1)' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Completados/ })).toBeNull();
    expect(screen.queryByRole('heading', { name: /Archivados/ })).toBeNull();
  });

  it('DL-5: the card — version, status tones, GT accent and GI neutral with their titles, area in words, course line, dates', async () => {
    await draw(listing());
    const nueva = card('Registro Inventado A', 0);
    expect(nueva).toHaveTextContent('v2.0.0');
    expect(toneOf(nueva, 'En Progreso')).toBe('info');
    expect(toneOf(nueva, 'GT')).toBe('accent');
    expect(within(nueva).getByTitle('Generación Tractor')).toHaveTextContent('GT');
    expect(within(nueva).getByTestId('assessment-card-course-ins-nueva')).toHaveTextContent('3° Básico · 3°B inventado');
    expect(nueva).toHaveTextContent('Evaluación');
    expect(nueva).toHaveTextContent('Año 2');
    expect(nueva).toHaveTextContent('Asignado: 02-03-2026');
    const pendiente = card('Registro Inventado B');
    expect(toneOf(pendiente, 'Pendiente')).toBe('warning');
    expect(toneOf(pendiente, 'GI')).toBe('neutral');
    expect(within(pendiente).getByTitle('Generación Innova')).toBeInTheDocument();
    expect(within(pendiente).getByTestId('assessment-card-course-ins-pendiente')).toHaveTextContent('Curso inventado');
    const completa = card('Registro Inventado A', 1);
    expect(toneOf(completa, 'Completado')).toBe('success');
    expect(within(completa).getByTestId('assessment-card-course-ins-completa')).toHaveTextContent('grado_inventado');
    expect(completa).toHaveTextContent('Completado: 20-03-2026');
    const archivada = card('Registro Inventado C');
    expect(toneOf(archivada, 'Archivado')).toBe('neutral');
    expect(within(archivada).getByTestId('assessment-card-course-ins-archivada')).toHaveTextContent(/^Kinder · kinder$/);
    expect(archivada).toHaveTextContent('Registro archivado: disponible solo para consulta, no se puede continuar ni enviar.');
  });

  it('DL-5: «Actualizado» (warning) and its note only for the newer version beside a completed one', async () => {
    await draw(listing());
    expect(screen.getAllByText('Actualizado')).toHaveLength(1);
    expect(toneOf(card('Registro Inventado A', 0), 'Actualizado')).toBe('warning');
    expect(screen.getByText('Nueva versión — el instrumento fue actualizado desde tu último registro')).toBeInTheDocument();
    cleanup();
    await draw(listing(NOT_NEWER));
    expect(screen.getAllByText('Actualizado')).toHaveLength(1);
    expect(within(card('Registro Inventado E', 0)).getByText('Actualizado')).toBeInTheDocument();
  });

  it('isNewerVersion on fixtures: the copied lines answer as today’s card (checked against the classic markup)', () => {
    const newer = (list: any[]) => list.filter((a) => versionesDe(a, list).isNewerVersion).map((a) => a.id);
    expect(newer(ASSESSMENTS)).toEqual(['ins-nueva']);
    expect(newer(NOT_NEWER)).toEqual(['ins-p3']);
  });

  it('DL-6: the action by status, with today’s addresses', async () => {
    await draw(listing());
    const link = (text: string) => screen.getByText(text).closest('a');
    expect(link('Ver Resultados')).toHaveAttribute('href', '/docente/assessments/ins-completa/results');
    expect(link('Ver registro')).toHaveAttribute('href', '/docente/assessments/ins-archivada');
    const seguir = screen.getAllByText('Continuar').map((el) => el.closest('a')?.getAttribute('href'));
    expect(seguir).toEqual(['/docente/assessments/ins-nueva', '/docente/assessments/ins-pendiente']);
  });

  it('DL-7: the subtitle count, the HelpButton in the header, the filter with its test id and name', async () => {
    await draw(listing());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Mis Registros');
    expect(screen.getByText('4 registros asignados')).toBeInTheDocument();
    expect(document.querySelector('header [data-marker="HelpButton"]')).not.toBeNull();
    expect(g.props.HelpButton.sectionId).toBe('proceso-de-cambio');
    const select = screen.getByTestId('assessment-status-filter');
    expect(select).toHaveAttribute('aria-label', 'Filtrar por estado');
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'Todos los estados', 'Pendiente', 'En Progreso', 'Completado', 'Archivado',
    ]);
    cleanup();
    await draw(listing([ASSESSMENTS[1]]));
    expect(screen.getByText('1 registro asignado')).toBeInTheDocument();
  });

  it('the filter reads again with its status', async () => {
    await draw({ session: DOCENTE, fetch: { [LIST_ALL]: { body: { assessments: ASSESSMENTS } }, [listFor('archived')]: { body: { assessments: [ASSESSMENTS[3]] } } } });
    await change(screen.getByTestId('assessment-status-filter'), 'archived');
    expect(g.log).toContainEqual({ fetch: 'GET /api/docente/assessments?status=archived' });
    expect(screen.getByRole('heading', { name: 'Archivados (1)' })).toBeInTheDocument();
  });
});
