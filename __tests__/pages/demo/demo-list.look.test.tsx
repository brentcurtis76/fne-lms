// @vitest-environment jsdom
/**
 * Release GC3, part C: which view the demo list draws under the REAL look provider (gc3.md Part 3, `X.look`):
 * today's for a non-tester holding «ui_look: nuevo», for a tester on today's look and before the profile arrives;
 * the new one for a tester on «Diseño nuevo»; a late look swaps it once. Every account is invented.
 */
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { fakeFetch } from '../../helpers/gc3cFakes';
import { lookSuite } from '../../helpers/gc3cLook';
import { DEMO_LIST, DEMOS, PERSONA } from '../../helpers/gc3cDemos';

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3cFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3cFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3cFakes');
  const h = await import('../../helpers/lookAuthHarness');
  return { useSupabaseClient: () => f.client, useSessionContext: h.useSessionContext };
});
vi.mock('@/contexts/AuthContext', async () => ({ useAuth: (await import('../../helpers/lookAuthHarness')).useAuth }));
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

describe('the demo list: the page’s choice with the real look provider', () => {
  lookSuite({
    Page: DemoAssessmentsListPage,
    scenario: () => ({ session: PERSONA, fetch: { [DEMO_LIST]: { body: { demos: DEMOS } } } }),
    route: { pathname: '/demo/assessments' },
    nuevoShown: () =>
      document.querySelector('[data-marker="ResponsiveFunctionalPageHeader"]') === null && document.querySelector('[data-tone="warning"]') !== null,
  });
});
