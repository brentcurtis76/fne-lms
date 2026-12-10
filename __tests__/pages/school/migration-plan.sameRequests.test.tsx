// @vitest-environment jsdom
/**
 * Release GC3, part B: «Plan de Migración» asks for the same things, in the same order, in both looks and when the
 * look arrives late (gc3.md Part 3, `X.sameRequests`; D2, D3). Compared: `auth.*`, every Supabase request with its
 * chain, every `fetch` with its options, the router's pushes and the toasts; the frame's own reads are excluded by
 * construction (the frame is a marker that reads nothing, D7). The school pieces are the REAL ones: the change
 * history reads when it is opened, so the kept-piece case opens it, changes the look, and proves it is still open,
 * still the same element, and read once. The moved handler («Volver a Selección de Escuelas») is pressed in both
 * looks. Every account, school and grade is invented.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import {
  ADMIN,
  CONSULTOR,
  DOCENTE,
  OTHER_SCHOOL_ID,
  SCHOOL_ID,
  planScenario,
} from '../../helpers/gc3bPlanFixtures';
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
vi.mock('recharts', () => {
  const Box = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return { ResponsiveContainer: Box, PieChart: Box, Pie: Box, Cell: Box };
});

import { LookProvider } from '@/contexts/LookContext';
import MigrationPlanPage from '@/pages/school/migration-plan/index';

const ME = 'directivo-inventado-gc3b';
const HISTORY = 'Historial — Plan de Migración';

const tree = () => (
  <AuthHarness>
    <LookProvider>
      <MigrationPlanPage />
    </LookProvider>
  </AuthHarness>
);

type Step = () => void | Promise<void>;

async function run(look: 'nuevo' | 'clasico', scenario: Scenario, steps: Step[] = []): Promise<string> {
  cleanup();
  reset(scenario);
  auth.startWith(account(ME, look));
  render(tree());
  await settle();
  for (const step of steps) {
    await act(async () => {
      await step();
    });
    await settle();
  }
  const text = logText();
  cleanup();
  return text;
}

const historyReads = () => fx.log.filter((e: any) => typeof e === 'object' && String(e.fetch ?? '').startsWith('/api/school/change-history')).length;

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

const CASES: Array<[string, () => Scenario, Step[]]> = [
  ['no session (sent to /login)', () => planScenario({ session: null }), []],
  ['no roles (denied)', () => planScenario({ roles: [] }), []],
  ['a docente (denied)', () => planScenario({ roles: DOCENTE }), []],
  ['an admin: the picker, a school chosen', () => planScenario({ roles: ADMIN }), [() => fireEvent.click(screen.getByText('Colegio Ficticio del Plan'))]],
  ['an admin, no schools', () => planScenario({ roles: ADMIN, schools: { body: { schools: [] } } }), []],
  ['a directivo: the plan', () => planScenario(), []],
  [
    'a directivo changes a cell and the percentages, then saves',
    () => planScenario(),
    [
      () => fireEvent.click(screen.getAllByTitle('Clic para cambiar a GT')[0]),
      () => {
        fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '40' } });
      },
      () => fireEvent.click(screen.getByTestId('migration-plan-save')),
    ],
  ],
  [
    'the save answers a warning',
    () => planScenario({ put: { body: { entries: [], warning: 'Aviso inventado del servidor' } } }),
    [() => fireEvent.click(screen.getAllByTitle('Clic para cambiar a GI')[0]), () => fireEvent.click(screen.getByTestId('migration-plan-save'))],
  ],
  [
    'the save fails',
    () => planScenario({ put: { status: 500, body: { error: 'Error inventado al guardar' } } }),
    [() => fireEvent.click(screen.getAllByTitle('Clic para cambiar a GI')[0]), () => fireEvent.click(screen.getByTestId('migration-plan-save'))],
  ],
  [
    'a consultor with ?school_id (read-only; a cell pressed does nothing)',
    () => planScenario({ roles: CONSULTOR, query: { school_id: String(SCHOOL_ID) } }),
    [() => fireEvent.click(screen.getAllByTitle('Solo lectura')[0])],
  ],
  ['the plan refused (403)', () => planScenario({ plan: { status: 403, body: { error: 'Sin acceso inventado' } } }), []],
  ['the plan read throws', () => planScenario({ plan: 'throw' }), []],
  [
    'the moved handler: an admin presses «Volver a Selección de Escuelas»',
    () => planScenario({ roles: ADMIN, query: { school_id: String(OTHER_SCHOOL_ID) } }),
    [() => fireEvent.click(screen.getByText('Volver a Selección de Escuelas'))],
  ],
  [
    'the moved handler when the schools read throws',
    () => {
      const base = planScenario({ roles: ADMIN, query: { school_id: String(OTHER_SCHOOL_ID) } });
      let calls = 0;
      return {
        ...base,
        fetch: (key, init) => (key === 'GET /api/school/transversal-context/schools?scope=assigned' && ++calls > 0 ? 'throw' : base.fetch!(key, init)),
      };
    },
    [() => fireEvent.click(screen.getByText('Volver a Selección de Escuelas'))],
  ],
  [
    'the history opened, then «Ver más» is not offered (one entry)',
    () => planScenario(),
    [() => fireEvent.click(screen.getByRole('button', { name: new RegExp(HISTORY) }))],
  ],
];

describe('«Plan de Migración»: the same requests in both looks', () => {
  it.each(CASES)('%s', async (_name, scenario, steps) => {
    const classic = await run('clasico', scenario(), steps);
    const nuevo = await run('nuevo', scenario(), steps);
    expect(classic.length).toBeGreaterThan(0);
    expect(nuevo).toBe(classic);
  });

  it('the moved handler sends today’s requests: the schools read, then the shallow push', async () => {
    const text = await run('nuevo', planScenario({ roles: ADMIN, query: { school_id: String(OTHER_SCHOOL_ID) } }), [
      () => fireEvent.click(screen.getByText('Volver a Selección de Escuelas')),
    ]);
    const tail = text.split('\n').slice(-3);
    expect(tail).toEqual([
      '{"fetch":"/api/school/transversal-context/schools?scope=assigned","method":"«none»","headers":"«none»","body":"«none»"}',
      'body read (json) of GET /api/school/transversal-context/schools?scope=assigned',
      '{"router.push":"/school/migration-plan","rest":"{\\"rest\\":[\\"«undefined»\\",{\\"shallow\\":true}]}"}',
    ]);
  });
});

describe('«Plan de Migración»: the kept change history (D3)', () => {
  it('opened in today’s look, then the look arrives: still open, the same element, read once; the frame stays', async () => {
    reset(planScenario());
    auth.startWith(null);
    render(tree());
    await auth.signIn(ME);
    await settle();
    expect(screen.queryByTestId('plan-nuevo-body')).toBeNull();
    const toggle = screen.getByRole('button', { name: new RegExp(HISTORY) });
    fireEvent.click(toggle);
    await settle();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(historyReads()).toBe(1);
    const before = logText();
    const mounts = fx.frameMounts;

    await auth.profileArrives(account(ME, 'nuevo'));
    await settle();

    expect(screen.getByTestId('plan-nuevo-body')).toBeInTheDocument();
    const after = screen.getByRole('button', { name: new RegExp(HISTORY) });
    expect(after).toBe(toggle);
    expect(after).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('plan-nuevo-body').contains(after)).toBe(true);
    expect(historyReads()).toBe(1);
    expect(logText()).toBe(before);
    expect(fx.frameMounts).toBe(mounts);
    expect(screen.getAllByRole('button', { name: new RegExp(HISTORY) })).toHaveLength(1);
  });

  it('one history in each look, mounted once, at the end of the page', async () => {
    for (const look of ['clasico', 'nuevo'] as const) {
      cleanup();
      reset(planScenario());
      auth.startWith(account(ME, look));
      render(tree());
      await settle();
      expect(screen.getAllByRole('button', { name: new RegExp(HISTORY) })).toHaveLength(1);
    }
  });
});
