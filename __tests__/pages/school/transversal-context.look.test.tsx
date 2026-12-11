// @vitest-environment jsdom
/**
 * Release GC3, part A (redesign, Gestor de Cambio): which view «Contexto Transversal» draws under the REAL
 * look provider (`__tests__/helpers/lookAuthHarness.tsx`: Supabase's session and AuthContext faked with
 * invented accounts), and the late look. The frame and today's header stay faked (`gc3aFakes.tsx`).
 * Every account, school and course is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DIRECTIVO, fakeFetch, fakes, requestsOf, resetFakes, settle, type Scenario } from '../../helpers/gc3aFakes';
import { AuthHarness, account, auth } from '../../helpers/lookAuthHarness';

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3aFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3aFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3aFakes');
  const h = await import('../../helpers/lookAuthHarness');
  return { useSupabaseClient: () => f.client, useSessionContext: h.useSessionContext };
});
vi.mock('@/contexts/AuthContext', async () => ({ useAuth: (await import('../../helpers/lookAuthHarness')).useAuth }));
vi.mock('react-hot-toast', async () => {
  const f = await import('../../helpers/gc3aFakes');
  return { toast: f.toast, default: f.toast };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../../helpers/gc3aFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', async () => ({
  ResponsiveFunctionalPageHeader: (await import('../../helpers/gc3aFakes')).FakeHeader,
}));

import { LookProvider } from '@/contexts/LookContext';
vi.mock('@/lib/diseno/statusClient', () => ({ DISENO_STATUS_PATH: '/api/school/diseno-2027/status', fetchDisenoStatus: async () => false }))
import TransversalContextDashboard from '@/pages/school/transversal-context/index';

const ME = 'directivo-inventado';
const SCENARIO: Scenario = { session: ME, roles: DIRECTIVO };

const tree = () => (
  <AuthHarness>
    <LookProvider>
      <TransversalContextDashboard />
    </LookProvider>
  </AuthHarness>
);

const isNuevoDrawn = () => (document.querySelector('[data-marker="MainLayout"]')?.getAttribute('data-props') ?? '').includes('Gestor de Cambio');

/** Today's page as the classic pin renders it: no look provider at all (the context's default, today's look). */
async function classicReference(): Promise<string> {
  cleanup();
  resetFakes(SCENARIO);
  const view = render(<TransversalContextDashboard />);
  await settle();
  const html = view.container.innerHTML;
  cleanup();
  return html;
}

beforeEach(() => {
  for (const a of Array.from(document.body.attributes)) document.body.removeAttribute(a.name);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-03-06T12:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  document.documentElement.removeAttribute('data-look');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the page’s choice with the real look provider', () => {
  it.each([
    ['a non-tester holding «ui_look: nuevo»', { ...account(ME, 'not-a-tester'), learning_preferences: { ui_look: 'nuevo' } }],
    ['a tester on today’s look', account(ME, 'clasico')],
  ])('%s gets today’s page, the same markup as without the provider', async (_name, profile) => {
    const reference = await classicReference();
    resetFakes(SCENARIO);
    auth.startWith(profile);
    const view = render(tree());
    await settle();
    expect(isNuevoDrawn()).toBe(false);
    expect(view.container.innerHTML).toBe(reference);
  });

  it('before the profile has arrived: today’s page', async () => {
    const reference = await classicReference();
    resetFakes(SCENARIO);
    auth.startWith(null);
    const view = render(tree());
    await auth.signIn(ME);
    await settle();
    expect(isNuevoDrawn()).toBe(false);
    expect(view.container.innerHTML).toBe(reference);
  });

  it('a tester on «Diseño nuevo» gets the new view', async () => {
    resetFakes(SCENARIO);
    auth.startWith(account(ME, 'nuevo'));
    render(tree());
    await settle();
    expect(isNuevoDrawn()).toBe(true);
    expect(document.documentElement.getAttribute('data-look')).toBe('nuevo');
    expect(document.querySelector('[data-marker="ResponsiveFunctionalPageHeader"]')).toBeNull();
  });
});

describe('the look arrives late (today’s → new)', () => {
  it('the view swaps once; the open history stays open; nothing is asked again', async () => {
    resetFakes(SCENARIO);
    auth.startWith(null);
    render(tree());
    await auth.signIn(ME);
    await settle();
    expect(isNuevoDrawn()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Historial — Contexto Estructural/ }));
    await settle();
    const before = requestsOf(fakes.log);

    await auth.profileArrives(account(ME, 'nuevo'));
    await settle();

    expect(isNuevoDrawn()).toBe(true);
    expect(requestsOf(fakes.log)).toEqual(before);
    expect(screen.getByRole('button', { name: /Historial — Contexto Estructural/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByTestId('via-responsibles-section')).toHaveLength(1);
    expect(fakes.log.filter((e: any) => e && typeof e === 'object' && ('toast' in e || 'toast.error' in e || 'toast.success' in e))).toEqual([]);
  });
});
