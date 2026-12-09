// @vitest-environment jsdom
/**
 * Release GC3, part C: the demo list in the new look, one case per state of gc3.md Part 2 (ML-1 to ML-5). The look
 * is mocked to «nuevo»; the page's data and handlers are the real ones behind `gc3cFakes.tsx`. All data invented.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { fakeFetch, g, reset, settle, type Scenario } from '../../helpers/gc3cFakes';
import { DEMO_LIST, DEMOS, PERSONA } from '../../helpers/gc3cDemos';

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

import DemoAssessmentsListPage from '@/pages/demo/assessments';

async function draw(s: Scenario) {
  reset(s, { pathname: '/demo/assessments' });
  g.look = 'nuevo';
  const view = render(<DemoAssessmentsListPage />);
  await settle();
  return view;
}
const withDemos = (demos: unknown = DEMOS): Scenario => ({ session: PERSONA, fetch: { [DEMO_LIST]: { body: { demos } } } });
const BANNER = 'MODO DEMO — Las respuestas no se guardan. Este es un entorno de práctica para conocer los instrumentos.';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the demo list, new look', () => {
  it('ML-1: before the session answers, «Cargando...» inside the frame (crumbs empty, as today)', async () => {
    await draw({ session: 'pending' });
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
    expect(g.props.MainLayout.breadcrumbs).toEqual([]);
    expect(g.props.MainLayout.currentPage).toBe('demos');
    expect(g.props.MainLayout.user).toBeNull();
  });

  it('ML-1: a visitor without a session is sent to /login, nothing else asked', async () => {
    await draw({ session: null });
    expect(g.log).toEqual(['auth.getSession', { 'router.push': '/login' }]);
  });

  it('ML-2: the header and the demo banner, a warning Notice with today’s words', async () => {
    await draw(withDemos());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Demos Disponibles');
    expect(screen.getByText('Instrumentos de evaluación en modo de práctica')).toBeInTheDocument();
    const banner = screen.getByText(BANNER).closest('[data-tone]');
    expect(banner).toHaveAttribute('data-tone', 'warning');
    expect(g.props.MainLayout.avatarUrl).toBe('https://example.invalid/avatar-inventado.png');
  });

  it('ML-3: the list loading: «Cargando demos...»', async () => {
    await draw({ session: PERSONA, fetch: { [DEMO_LIST]: 'pending' } });
    expect(screen.getByText('Cargando demos...')).toBeInTheDocument();
    expect(screen.getByText(BANNER)).toBeInTheDocument();
  });

  it('ML-4: none — today’s two lines', async () => {
    await draw(withDemos([]));
    expect(screen.getByText('No tienes demos asignados')).toBeInTheDocument();
    expect(screen.getByText('Contacta a un administrador para solicitar acceso a demos de instrumentos.')).toBeInTheDocument();
  });

  it('ML-5: cards — name, «v{version}», the area in words on a neutral badge, description when present, «Iniciar Demo»', async () => {
    await draw(withDemos());
    for (const demo of DEMOS) {
      const card = screen.getByText(demo.name).closest('div.flex-col') as HTMLElement;
      expect(card).toHaveTextContent(`v${demo.version}`);
      const area = screen.getByText(demo.areaLabel).closest('[data-tone]');
      expect(area).toHaveAttribute('data-tone', 'neutral');
      if (demo.description) expect(card).toHaveTextContent(demo.description);
      const link = [...card.querySelectorAll('a')].find((a) => a.textContent?.trim() === 'Iniciar Demo');
      expect(link).toHaveAttribute('href', `/demo/assessments/${demo.templateId}`);
    }
    expect(document.querySelectorAll('[data-tone="neutral"]')).toHaveLength(3);
  });

  it('the list refused: today’s toast, the empty state', async () => {
    await draw({ session: PERSONA, fetch: { [DEMO_LIST]: { status: 500, body: { error: 'Falla inventada' } } } });
    expect(g.log).toContainEqual({ 'toast.error': 'Falla inventada' });
    expect(screen.getByText('No tienes demos asignados')).toBeInTheDocument();
  });
});
