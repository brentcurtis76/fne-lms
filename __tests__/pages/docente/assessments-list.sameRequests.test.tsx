// @vitest-environment jsdom
/**
 * Release GC3, part C: «Mis Registros» asks for the same things in the same order in both looks (gc3.md Part 3,
 * `X.sameRequests`): the session, the avatar, the list, a read per filter choice, the refusals, the frame's
 * sign-out. Every account and registro is invented.
 */
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { datesInUtc, fakeFetch, g, keepConsoleErrors, settle } from '../../helpers/gc3cFakes';
import { change, sameRequestsSuite } from '../../helpers/gc3cSame';
import { ASSESSMENTS, DOCENTE, LIST_ALL, listFor } from '../../helpers/gc3cDocente';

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

const filter = () => document.querySelector('[data-testid="assessment-status-filter"]');

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  keepConsoleErrors(vi.spyOn as any);
  datesInUtc(vi.spyOn as any);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('«Mis Registros»: the same requests in both looks', () => {
  sameRequestsSuite({
    Page: DocenteAssessmentsPage,
    route: { pathname: '/docente/assessments' },
    flows: [
      { name: 'opening: session, avatar, the list', scenario: () => ({ session: DOCENTE, fetch: { [LIST_ALL]: { body: { assessments: ASSESSMENTS } } } }) },
      { name: 'no session: /login', scenario: () => ({ session: null }) },
      { name: 'the list refused', scenario: () => ({ session: DOCENTE, fetch: { [LIST_ALL]: { status: 500, body: { error: 'Falla inventada' } } } }) },
      {
        name: 'the filter: one read per choice, then back to all',
        scenario: () => ({
          session: DOCENTE,
          fetch: {
            [LIST_ALL]: { body: { assessments: ASSESSMENTS } },
            [listFor('completed')]: { body: { assessments: [ASSESSMENTS[2]] } },
            [listFor('in_progress')]: { body: { assessments: [] } },
          },
        }),
        act: async () => {
          await change(filter(), 'completed');
          await change(filter(), 'in_progress');
          await change(filter(), '');
        },
      },
      {
        name: 'the frame’s sign-out',
        scenario: () => ({ session: DOCENTE, avatar: null, fetch: { [LIST_ALL]: { body: { assessments: [] } } } }),
        act: async () => {
          await g.props.MainLayout.onLogout();
          await settle();
        },
      },
    ],
  });
});
