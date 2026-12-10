// @vitest-environment jsdom
/**
 * Release GC3, part C: the docente results ask for the same things in the same order in both looks (gc3.md Part 3,
 * `X.sameRequests`): the session, the avatar, the results, a refusal (toast and back to the list), opening and
 * closing module cards (the page's `toggleModule`, passed down), the frame's sign-out. All data invented.
 */
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { datesInUtc, fakeFetch, g, keepConsoleErrors, settle } from '../../helpers/gc3cFakes';
import { click, sameRequestsSuite } from '../../helpers/gc3cSame';
import { DOCENTE } from '../../helpers/gc3cDocente';
import { resultados } from '../../helpers/gc3cResultados';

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
vi.mock('recharts', async () => {
  const f = await import('../../helpers/gc3cFakes');
  const names = ['BarChart', 'Bar', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'RadarChart', 'PolarGrid', 'PolarAngleAxis', 'PolarRadiusAxis', 'Radar', 'Legend'];
  return Object.fromEntries(names.map((n) => [n, f.marker(`recharts.${n}`, true)]));
});

import AssessmentResults from '@/pages/docente/assessments/[instanceId]/results';

const GET = 'GET /api/docente/assessments/ins-inventada/results';
/** A module card's head in either look: the button holding the module's name. */
const head = (name: string) => [...document.querySelectorAll('button')].find((b) => b.querySelector('h4')?.textContent === name);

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

describe('the docente results: the same requests in both looks', () => {
  sameRequestsSuite({
    Page: AssessmentResults,
    route: { pathname: '/docente/assessments/[instanceId]/results', query: { instanceId: 'ins-inventada' } },
    flows: [
      { name: 'opening: session, avatar, the results', scenario: () => ({ session: DOCENTE, fetch: { [GET]: { body: resultados() } } }) },
      { name: 'no session: /login', scenario: () => ({ session: null }) },
      { name: 'the results refused: toast, back to the list', scenario: () => ({ session: DOCENTE, fetch: { [GET]: { status: 404, body: { error: 'No existe inventado' } } } }) },
      { name: 'the results rejected', scenario: () => ({ session: DOCENTE, fetch: { [GET]: 'reject' } }) },
      {
        name: 'module cards opened and closed, then the frame’s sign-out',
        scenario: () => ({ session: DOCENTE, avatar: null, fetch: { [GET]: { body: resultados() } } }),
        act: async () => {
          await click(head('Práctica Inventada m2'));
          await click(head('Práctica Inventada Con Un Nombre Largo'));
          g.log.push({ open: [...document.querySelectorAll('table')].length });
          await g.props.MainLayout.onLogout();
          await settle();
        },
      },
    ],
  });
});
