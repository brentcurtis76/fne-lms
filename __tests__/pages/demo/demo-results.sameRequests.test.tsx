// @vitest-environment jsdom
/**
 * Release GC3, part C: the demo results ask for the same things in the same order in both looks (gc3.md Part 3,
 * `X.sameRequests`): the session, the avatar, the two session-storage reads, the replace back to the form when
 * nothing is stored, opening and closing cards, «Volver al instrumento», «Cambiar Año/Generación», «Reiniciar Demo»
 * (its two removes, then the push, no question), the frame's sign-out. All data invented; the clock is fixed.
 */
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { datesInUtc, fakeFetch, g, installStorage, keepConsoleErrors, settle } from '../../helpers/gc3cFakes';
import { byText, click, sameRequestsSuite } from '../../helpers/gc3cSame';
import { KEY_TEMPLATE, PERSONA_DEMO, TEMPLATE_ID, stored } from '../../helpers/gc3cDemoResultados';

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
vi.mock('recharts', async () => {
  const f = await import('../../helpers/gc3cFakes');
  const names = ['BarChart', 'Bar', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'RadarChart', 'PolarGrid', 'PolarAngleAxis', 'PolarRadiusAxis', 'Radar', 'Legend'];
  return Object.fromEntries(names.map((n) => [n, f.marker(`recharts.${n}`, true)]));
});

import DemoAssessmentResults from '@/pages/demo/assessments/[templateId]/results';

const head = (name: string) => [...document.querySelectorAll('button')].find((b) => b.querySelector('h4')?.textContent === name);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-15T12:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  keepConsoleErrors(vi.spyOn as any);
  datesInUtc(vi.spyOn as any);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the demo results: the same requests in both looks', () => {
  sameRequestsSuite({
    Page: DemoAssessmentResults,
    route: { pathname: '/demo/assessments/[templateId]/results', query: { templateId: TEMPLATE_ID } },
    prepare: () => installStorage('sessionStorage', stored()),
    flows: [
      { name: 'opening: session, avatar, the two stored entries', scenario: () => ({ session: PERSONA_DEMO }) },
      { name: 'a visitor without a session: /login', scenario: () => ({ session: null }) },
      { name: 'nothing stored: replace back to the form', scenario: () => ({ session: PERSONA_DEMO }), prepare: () => installStorage('sessionStorage', {}) },
      {
        name: 'half stored: replace back to the form',
        scenario: () => ({ session: PERSONA_DEMO }),
        prepare: () => installStorage('sessionStorage', { [KEY_TEMPLATE]: stored()[KEY_TEMPLATE] }),
      },
      {
        name: 'cards opened and closed; «Volver al instrumento»; «Cambiar Año/Generación»',
        scenario: () => ({ session: PERSONA_DEMO }),
        act: async () => {
          await click(head('Práctica Demo Segunda'));
          await click(head('Práctica Demo Primera Con Nombre'));
          g.log.push({ open: document.querySelectorAll('table').length });
          await click(byText('Volver al instrumento'));
          await click(byText('Cambiar Año/Generación'));
        },
      },
      {
        name: '«Reiniciar Demo»: the two removes and the push, no question; then the frame’s sign-out',
        scenario: () => ({ session: PERSONA_DEMO, avatar: null }),
        act: async () => {
          const confirm = vi.fn(() => true);
          vi.stubGlobal('confirm', confirm);
          await click(byText('Reiniciar Demo'));
          g.log.push({ confirms: confirm.mock.calls.length });
          await g.props.MainLayout.onLogout();
          await settle();
        },
      },
    ],
  });
});
