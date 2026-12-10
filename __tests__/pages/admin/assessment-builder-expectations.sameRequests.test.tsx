// @vitest-environment jsdom
/**
 * Release GC4, part B: «Calibración» asks for the same things, in the same order, in both looks and when the
 * look arrives late (gc4.md Part 3, `P.sameRequests`). Every story of the classic pin (`CASES` in
 * `__tests__/helpers/gc4BFakes.tsx`) is played in both looks, and these are compared: `auth.getSession`, every
 * Supabase read with its chain, every `fetch` with its options (the GET, each PUT with its body: expectations
 * or one year's weights), the router's pushes, the toasts, and where the focus is after each step (the save
 * moves it to the first refused frequency cell). The frame's own reads are excluded by construction (the frame
 * is a marker that reads nothing, D10). Every account and template is invented.
 */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { ADMIN_ID, CASES, expectativasScenario, type Step } from '../../helpers/gc4BFakes';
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
import ExpectationsEditor from '@/pages/admin/assessment-builder/[templateId]/expectations';

const tree = () => (
  <AuthHarness>
    <LookProvider>
      <ExpectationsEditor />
    </LookProvider>
  </AuthHarness>
);

async function run(look: 'nuevo' | 'clasico', scenario: Scenario, steps: Step[] = []): Promise<string> {
  cleanup();
  reset(scenario);
  auth.startWith(account(ADMIN_ID, look));
  const view = render(tree());
  await settle();
  const focus: string[] = [];
  for (const step of steps) {
    await step(view.container);
    focus.push(`focus: ${document.activeElement?.id || document.activeElement?.tagName}`);
  }
  const text = [logText(), ...focus].join('\n');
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

describe('«Calibración»: the same requests in both looks', () => {
  it.each(CASES)('%s', async (_name, scenario, steps) => {
    const classic = await run('clasico', scenario(), steps);
    const nuevo = await run('nuevo', scenario(), steps);
    expect(classic).toContain('auth.getSession');
    expect(nuevo).toBe(classic);
  });

  it('the stories that write send what they should (the comparison is not empty)', async () => {
    const byName = Object.fromEntries(CASES.map(([name, scenario, steps]) => [name.split('.')[0], { scenario, steps }]));
    const save = await run('nuevo', byName.X15.scenario(), byName.X15.steps);
    expect(save).toContain('{\\"expectations\\":[');
    expect(save).toContain('"toast.success":"5 expectativas guardadas"');
    const year = await run('nuevo', byName.X12.scenario(), byName.X12.steps);
    expect(year).toContain('{\\"yearWeights\\":[{\\"year\\":1,');
    expect(year).toContain('"toast.success":"Pesos del Año 1 guardados"');
    const count = await run('nuevo', byName.X16.scenario(), byName.X16.steps);
    expect(count).toContain('focus: freq-ind-frec-inventado-GT-year2');
    expect(count).not.toContain('"method":"PUT"');
    const copy = await run('nuevo', byName.X13.scenario(), byName.X13.steps);
    expect(copy).toContain('"toast.success":"Pesos copiados del Año 2 al Año 3"');
  });

  it('the look arrives late: the view swaps once, nothing is asked again, the frame stays mounted', async () => {
    const classic = await run('clasico', expectativasScenario());
    reset(expectativasScenario());
    auth.startWith(null);
    render(tree());
    await auth.signIn(ADMIN_ID);
    await settle();
    expect(screen.queryByTestId('expectativas-nuevo')).toBeNull();
    expect(logText()).toBe(classic);
    const mounts = fx.frameMounts;

    await auth.profileArrives(account(ADMIN_ID, 'nuevo'));
    await settle();

    expect(screen.getByTestId('expectativas-nuevo')).toBeInTheDocument();
    expect(logText()).toBe(classic);
    expect(fx.frameMounts).toBe(mounts);
    expect(document.querySelectorAll('[data-marker="MainLayout"]')).toHaveLength(1);
  });
});
