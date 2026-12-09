// @vitest-environment jsdom
/**
 * Release GC3, part B: «Resumen Respuestas» asks for the same things, in the same order, in both looks and when
 * the look arrives late (gc3.md Part 3, `X.sameRequests`). The page's own requests are compared: `auth.getSession`,
 * every Supabase read with its chain, every `fetch` with its options, the router's pushes and the toasts. The
 * frame's own reads are excluded by construction (the frame is a marker that reads nothing, D7). The page moves
 * no handler. Every account and school is invented.
 */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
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

const tree = () => (
  <AuthHarness>
    <LookProvider>
      <ContextQuestionsOverview />
    </LookProvider>
  </AuthHarness>
);

async function logIn(look: 'nuevo' | 'clasico', scenario: Scenario): Promise<string> {
  cleanup();
  reset(scenario);
  auth.startWith(account(ME, look));
  render(tree());
  await settle();
  const text = logText();
  cleanup();
  return text;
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

const CASES: Array<[string, () => Scenario]> = [
  ['an admin with data', () => overviewScenario()],
  ['an admin by metadata', () => overviewScenario({ session: session({ metadataAdmin: true }), roles: [] })],
  ['not an admin (sent to /dashboard)', () => overviewScenario({ roles: ['docente'] })],
  ['no session (sent to /login)', () => overviewScenario({ session: null })],
  ['the overview fails (toast)', () => overviewScenario({ status: 500 })],
  ['a session without a token (toast)', () => overviewScenario({ session: session({ token: false }) })],
];

describe('«Resumen Respuestas»: the same requests in both looks', () => {
  it.each(CASES)('%s', async (_name, scenario) => {
    const classic = await logIn('clasico', scenario());
    const nuevo = await logIn('nuevo', scenario());
    expect(classic.length).toBeGreaterThan(0);
    expect(nuevo).toBe(classic);
  });

  it('the look arrives late: the view swaps once, nothing is asked again, the frame stays mounted', async () => {
    const classic = await logIn('clasico', overviewScenario());
    reset(overviewScenario());
    auth.startWith(null);
    render(tree());
    await auth.signIn(ME);
    await settle();
    expect(screen.queryByTestId('resumen-nuevo-body')).toBeNull();
    expect(logText()).toBe(classic);
    const mounts = fx.frameMounts;

    await auth.profileArrives(account(ME, 'nuevo'));
    await settle();

    expect(screen.getByTestId('resumen-nuevo-body')).toBeInTheDocument();
    expect(logText()).toBe(classic);
    expect(fx.frameMounts).toBe(mounts);
    expect(document.querySelectorAll('[data-marker="MainLayout"]')).toHaveLength(1);
  });
});
