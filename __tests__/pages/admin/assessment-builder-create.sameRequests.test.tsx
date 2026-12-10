// @vitest-environment jsdom
/**
 * Release GC4, part A: «Crear nuevo template» asks for the same things, in the same order, in both looks and
 * when the look arrives late (gc4.md Part 3, `P.sameRequests`). The page's own requests are compared:
 * `auth.getSession`, every Supabase read with its chain, every `fetch` with its options (the count behind the
 * suggested name and the POST with its body), the router's pushes and the toasts. The frame's own reads are
 * excluded by construction (the frame is a marker that reads nothing, D10). Every account and grade is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { ADMIN_ID, crearScenario, flush } from '../../helpers/gc4AFakes';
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
import CreateTemplate from '@/pages/admin/assessment-builder/create';

const tree = () => (
  <AuthHarness>
    <LookProvider>
      <CreateTemplate />
    </LookProvider>
  </AuthHarness>
);

type Step = () => Promise<void>;

async function run(look: 'nuevo' | 'clasico', scenario: Scenario, steps: Step[] = []): Promise<string> {
  cleanup();
  reset(scenario);
  auth.startWith(account(ADMIN_ID, look));
  render(tree());
  await settle();
  for (const step of steps) await step();
  const text = logText();
  cleanup();
  return text;
}

const change = (selector: string, value: string): Step => async () => {
  fireEvent.change(document.querySelector(selector)!, { target: { value } });
  await flush();
};
const submit: Step = async () => {
  fireEvent.submit(document.querySelector('form')!);
  await flush();
};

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

const CASES: Array<[string, () => Scenario, Step[], string]> = [
  ['an admin opens the form', () => crearScenario(), [], '/grades'],
  ['a consultor (toast, back to the list)', () => crearScenario({ roles: ['consultor'] }), [], '"router.push":"/admin/assessment-builder"'],
  ['neither admin nor consultor', () => crearScenario({ roles: ['docente'] }), [], 'user_roles'],
  ['no session (sent to /login)', () => crearScenario({ session: null }), [], '"router.push":"/login"'],
  ['a grade chosen: the count behind the name', () => crearScenario(), [change('#grade_id', '902')], 'count_only=true'],
  ['a school-level vía: the grade-less count', () => crearScenario(), [change('#area', 'liderazgo')], 'grade_id=none'],
  ['sent empty: nothing sent', () => crearScenario(), [submit], 'ab_via_assignment_rules'],
  [
    'sent: the POST, the toast, the push',
    () => crearScenario(),
    [change('#grade_id', '901'), change('#description', 'Descripción inventada'), submit],
    '"router.push":"/admin/assessment-builder/tpl-nuevo"',
  ],
  [
    'the POST fails: the toast',
    () => crearScenario({ post: { status: 400, body: { error: 'Error inventado' } } }),
    [change('#grade_id', '901'), submit],
    '"toast.error":"Error inventado"',
  ],
  [
    'the vía rules fail, sent: nothing sent',
    () => crearScenario({ rules: { data: null, error: { message: 'synthetic' } } }),
    [change('#name', 'Nombre inventado'), submit],
    'ab_via_assignment_rules',
  ],
];

describe('«Crear nuevo template»: the same requests in both looks', () => {
  it.each(CASES)('%s', async (_name, scenario, steps, mark) => {
    const classic = await run('clasico', scenario(), steps);
    const nuevo = await run('nuevo', scenario(), steps);
    expect(classic).toContain(mark);
    expect(nuevo).toBe(classic);
  });

  it('the look arrives late: the view swaps once, nothing is asked again, the frame stays mounted', async () => {
    const classic = await run('clasico', crearScenario());
    reset(crearScenario());
    auth.startWith(null);
    render(tree());
    await auth.signIn(ADMIN_ID);
    await settle();
    expect(screen.queryByTestId('constructor-crear-nuevo')).toBeNull();
    expect(logText()).toBe(classic);
    const mounts = fx.frameMounts;

    await auth.profileArrives(account(ADMIN_ID, 'nuevo'));
    await settle();

    expect(screen.getByTestId('constructor-crear-nuevo')).toBeInTheDocument();
    expect(logText()).toBe(classic);
    expect(fx.frameMounts).toBe(mounts);
    expect(document.querySelectorAll('[data-marker="MainLayout"]')).toHaveLength(1);
  });
});
