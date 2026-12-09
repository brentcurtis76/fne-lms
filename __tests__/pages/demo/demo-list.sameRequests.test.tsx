// @vitest-environment jsdom
/**
 * Release GC3, part C: the demo list asks for the same things in the same order in both looks (gc3.md Part 3,
 * `X.sameRequests`): the session, the avatar, the list, its refusals, the frame's sign-out; a visitor without a
 * session goes to /login in both. Every account and demo is invented.
 */
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { fakeFetch, g, keepConsoleErrors, settle } from '../../helpers/gc3cFakes';
import { sameRequestsSuite } from '../../helpers/gc3cSame';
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

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  keepConsoleErrors(vi.spyOn as any);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the demo list: the same requests in both looks', () => {
  sameRequestsSuite({
    Page: DemoAssessmentsListPage,
    route: { pathname: '/demo/assessments' },
    flows: [
      { name: 'opening: session, avatar, the list', scenario: () => ({ session: PERSONA, fetch: { [DEMO_LIST]: { body: { demos: DEMOS } } } }) },
      { name: 'a visitor without a session: /login', scenario: () => ({ session: null }) },
      { name: 'the list refused', scenario: () => ({ session: PERSONA, fetch: { [DEMO_LIST]: { status: 500, body: { error: 'Falla inventada' } } } }) },
      { name: 'the list rejected', scenario: () => ({ session: PERSONA, fetch: { [DEMO_LIST]: 'reject' } }) },
      {
        name: 'the frame’s sign-out',
        scenario: () => ({ session: PERSONA, avatar: null, fetch: { [DEMO_LIST]: { body: { demos: [] } } } }),
        act: async () => {
          await g.props.MainLayout.onLogout();
          await settle();
        },
      },
    ],
  });
});
