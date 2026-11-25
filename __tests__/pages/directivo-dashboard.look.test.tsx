// @vitest-environment jsdom
/**
 * Release GC2 (redesign, Gestor de Cambio): which view the «Panel de Resultados» draws under the REAL look provider
 * (`__tests__/helpers/lookAuthHarness.tsx`: Supabase's session and AuthContext faked with invented accounts), and
 * the late look swap (gc2.md U2, U3 and the lead's decision 4: the real views, nothing of them mocked; the frame
 * and today's chart library stay faked). Every account, school and course is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, frameMounts, frames, requests, resetFakes, settle, toasts, type Scenario } from '../helpers/directivoResultsFakes';
import { AuthHarness, account, auth } from '../helpers/lookAuthHarness';

vi.mock('next/router', async () => ({ useRouter: (await import('../helpers/directivoResultsFakes')).useFakeRouter }));
vi.mock('next/link', () => ({ default: ({ children, href }: any) => <a href={href}>{children}</a> }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../helpers/directivoResultsFakes');
  const h = await import('../helpers/lookAuthHarness');
  return { useSupabaseClient: () => f.client, useSessionContext: h.useSessionContext };
});
vi.mock('@/contexts/AuthContext', async () => ({ useAuth: (await import('../helpers/lookAuthHarness')).useAuth }));
vi.mock('react-hot-toast', async () => {
  const f = await import('../helpers/directivoResultsFakes');
  return { toast: f.toast, default: f.toast };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../helpers/directivoResultsFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', () => ({
  ResponsiveFunctionalPageHeader: ({ title, subtitle, children }: any) => (
    <header data-marker="classic-header">
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {children}
    </header>
  ),
}));
vi.mock('recharts', () => {
  const Stub = ({ children }: any) => <div>{children}</div>;
  const names = ['BarChart', 'Bar', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'RadarChart',
    'PolarGrid', 'PolarAngleAxis', 'PolarRadiusAxis', 'Radar', 'Legend', 'PieChart', 'Pie', 'Cell'];
  return Object.fromEntries(names.map((n) => [n, Stub]));
});

import { LookProvider } from '@/contexts/LookContext';
import Dashboard from '@/pages/directivo/assessments/dashboard';

const ME = 'directivo-inventado';
const SCENARIO: Scenario = { session: ME, roles: ['equipo_directivo'] };

const tree = () => (
  <AuthHarness>
    <LookProvider>
      <Dashboard />
    </LookProvider>
  </AuthHarness>
);

/** Today's page as the GC1 pin renders it: no look provider at all (the context's default, today's look). */
async function classicReference(): Promise<string> {
  cleanup();
  resetFakes(SCENARIO);
  const view = render(<Dashboard />);
  await settle();
  const html = view.container.innerHTML;
  cleanup();
  return html;
}

beforeEach(() => {
  frames.length = 0;
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  document.documentElement.removeAttribute('data-look');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('U2: the page’s choice with the real look provider', () => {
  it.each([
    ['a non-tester holding «ui_look: nuevo»', account(ME, 'not-a-tester')],
    ['a tester on today’s look', account(ME, 'clasico')],
  ])('%s gets today’s page, the same markup as without the provider', async (_name, profile) => {
    const reference = await classicReference();
    resetFakes(SCENARIO);
    const nonTester = { ...profile, learning_preferences: { ui_look: 'nuevo' } };
    auth.startWith(profile.can_run_qa_tests ? profile : nonTester);
    const view = render(tree());
    await settle();
    expect(screen.queryByTestId('results-nuevo-body')).toBeNull();
    expect(view.container.innerHTML).toBe(reference);
  });

  it('before the profile has arrived: today’s page', async () => {
    const reference = await classicReference();
    resetFakes(SCENARIO);
    auth.startWith(null);
    const view = render(tree());
    await auth.signIn(ME);
    await settle();
    expect(screen.queryByTestId('results-nuevo-body')).toBeNull();
    expect(view.container.innerHTML).toBe(reference);
  });

  it('a tester on the new look gets the new view', async () => {
    resetFakes(SCENARIO);
    auth.startWith(account(ME, 'nuevo'));
    render(tree());
    await settle();
    expect(screen.getByTestId('results-nuevo-body')).toBeInTheDocument();
  });
});

describe('U3: the look arrives late (today’s → new) on the panel', () => {
  it('the view swaps once; the tab chosen survives; nothing is asked again, no toast', async () => {
    resetFakes(SCENARIO);
    auth.startWith(null);
    render(tree());
    await auth.signIn(ME);
    await settle();
    expect(document.querySelector('[data-marker="classic-header"]')).not.toBeNull();
    fireEvent.click(screen.getByText('Por Curso'));
    const before = requests().length;
    const toastsBefore = toasts().length;
    const framesBefore = frames.length;
    const mountsBefore = frameMounts.count;

    await auth.profileArrives(account(ME, 'nuevo'));
    await settle();

    expect(screen.getByTestId('results-nuevo-body')).toBeInTheDocument();
    expect(document.querySelector('[data-marker="classic-header"]')).toBeNull();
    // The hook's state stayed: «Por Curso» is still the tab shown.
    expect(screen.getByTestId('results-courses-table')).toBeInTheDocument();
    expect(requests().length).toBe(before);
    expect(toasts().length).toBe(toastsBefore);
    // The frame was drawn again with the new breadcrumbs, not mounted again.
    expect(frames.length).toBeGreaterThan(framesBefore);
    expect(frameMounts.count).toBe(mountsBefore);
    expect(frames[frames.length - 1].breadcrumbs).toEqual([{ label: 'Gestor de Cambio' }, { label: 'Panel de Resultados' }]);
    expect(document.querySelectorAll('[data-marker="MainLayout"]')).toHaveLength(1);
    // One getSession, one role read, one avatar read, the two results: as at the first arrival.
    expect(requests().filter((r: any) => 'supabase' in r).map((r: any) => r.supabase)).toEqual(['user_roles', 'profiles']);
    expect(requests().filter((r: any) => 'fetch' in r)).toHaveLength(2);
  });
});
