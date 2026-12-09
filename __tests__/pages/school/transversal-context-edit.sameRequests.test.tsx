// @vitest-environment jsdom
/**
 * Release GC3, part B: «Cuestionario Transversal» asks for the same things, in the same order, in both looks and
 * when the look arrives late (gc3.md Part 3, `X.sameRequests`). Compared: `auth.*`, every Supabase request with its
 * chain, every `fetch` with its options and body, the router's pushes and the toasts; the frame's own reads are
 * excluded by construction (the frame is a marker, D7). The page keeps one tree (B2), so its two change histories
 * (the REAL ones here) are never mounted again: one is opened, the look changes, it is still open, the same element,
 * read once. The page moves no handler. Every account, school and answer is invented.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { ADMIN, CONSULTOR, OTHER_SCHOOL_ID, SAVED_CONTEXT, editScenario } from '../../helpers/gc3bEditFixtures';
import { fillEverything } from '../../helpers/gc3bEditSteps';
import { AuthHarness, account, auth } from '../../helpers/lookAuthHarness';
import { E } from '@/components/gestor-nuevo/contexto-editar/contextoEditarClases';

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
import TransversalContextEdit from '@/pages/school/transversal-context/edit';

const ME = 'directivo-inventado-gc3b-edit';
const ANSWERED = [{ question_id: 'q-text', response: 'Proyecto inventado' }];
const HISTORY = 'Historial — Contexto Estructural';

const tree = () => (
  <AuthHarness>
    <LookProvider>
      <TransversalContextEdit />
    </LookProvider>
  </AuthHarness>
);

type Step = () => void | Promise<void>;
const submit = () => fireEvent.click(screen.getByTestId('context-submit'));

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
  ['no session', () => editScenario({ session: null }), []],
  ['no roles (denied)', () => editScenario({ roles: [] }), []],
  ['a consultor (denied)', () => editScenario({ roles: CONSULTOR }), []],
  ['an admin without a school', () => editScenario({ roles: ADMIN }), []],
  ['an admin with ?school_id', () => editScenario({ roles: ADMIN, query: { school_id: String(OTHER_SCHOOL_ID) }, context: SAVED_CONTEXT }), []],
  ['submitted empty (validation)', () => editScenario(), [submit]],
  ['everything answered, then saved', () => editScenario({ context: SAVED_CONTEXT }), [...fillEverything(), submit]],
  [
    'the save blocked by courses',
    () =>
      editScenario({
        context: SAVED_CONTEXT,
        responses: ANSWERED,
        post: { status: 409, body: { code: 'courses_have_dependencies', error: 'Mensaje inventado', blockedCourses: [] } },
      }),
    [submit],
  ],
  ['the context already exists', () => editScenario({ context: SAVED_CONTEXT, responses: ANSWERED, post: { status: 409, body: { code: 'context_already_exists' } } }), [submit]],
  ['the save fails', () => editScenario({ context: SAVED_CONTEXT, responses: ANSWERED, post: { status: 500, body: { error: 'Error inventado' } } }), [submit]],
  ['the answers fail to save', () => editScenario({ context: SAVED_CONTEXT, customPost: { status: 500, body: {} } }), [...fillEverything(), submit]],
  ['the questions fail', () => editScenario({ questions: 'throw' }), []],
  ['both histories opened', () => editScenario(), [
    () => fireEvent.click(screen.getByRole('button', { name: new RegExp(HISTORY) })),
    () => fireEvent.click(screen.getByRole('button', { name: /Historial — Preguntas de Contexto/ })),
  ]],
];

describe('«Cuestionario Transversal»: the same requests in both looks', () => {
  it.each(CASES)('%s', async (_name, scenario, steps) => {
    const classic = await run('clasico', scenario(), steps);
    const nuevo = await run('nuevo', scenario(), steps);
    expect(classic.length).toBeGreaterThan(0);
    expect(nuevo).toBe(classic);
  });
});

describe('«Cuestionario Transversal»: the histories stay mounted when the look changes (one tree)', () => {
  it('opened in today’s look, then the look arrives: still open, the same element, read once; the frame stays', async () => {
    reset(editScenario());
    auth.startWith(null);
    render(tree());
    await auth.signIn(ME);
    await settle();
    expect(document.querySelector('form')!.getAttribute('class')).toBe('space-y-6');
    const toggle = screen.getByRole('button', { name: new RegExp(HISTORY) });
    fireEvent.click(toggle);
    await settle();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(historyReads()).toBe(1);
    const before = logText();
    const mounts = fx.frameMounts;
    const form = document.querySelector('form');

    await auth.profileArrives(account(ME, 'nuevo'));
    await settle();

    expect(document.querySelector('form')!.getAttribute('class')).toBe(E.formulario);
    // One tree: the same form and the same history element, only their classes chosen again.
    expect(document.querySelector('form')).toBe(form);
    const after = screen.getByRole('button', { name: new RegExp(HISTORY) });
    expect(after).toBe(toggle);
    expect(after).toHaveAttribute('aria-expanded', 'true');
    expect(historyReads()).toBe(1);
    expect(logText()).toBe(before);
    expect(fx.frameMounts).toBe(mounts);
  });
});
