// @vitest-environment jsdom
/**
 * Release GC3, part B: which classes «Cuestionario Transversal» draws under the REAL look provider (gc3.md Part 3,
 * `X.look`): today's for a non-tester holding «ui_look: nuevo», for a tester on today's look and before the profile
 * arrives (the same markup as without any provider); the new look's for a tester on «Diseño nuevo». The page keeps
 * one tree, so the new look is told by its classes (`contextoEditarClases.ts`). Every account is invented.
 */
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, reset, settle } from '../../helpers/gc3bFakes';
import { editScenario } from '../../helpers/gc3bEditFixtures';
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

const tree = () => (
  <AuthHarness>
    <LookProvider>
      <TransversalContextEdit />
    </LookProvider>
  </AuthHarness>
);

async function classicReference(): Promise<string> {
  cleanup();
  reset(editScenario());
  const view = render(<TransversalContextEdit />);
  await settle();
  const html = view.container.innerHTML;
  cleanup();
  return html;
}

const formClass = () => document.querySelector('form')?.getAttribute('class');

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

describe('«Cuestionario Transversal»: the page’s choice with the real look provider', () => {
  it.each([
    ['a non-tester holding «ui_look: nuevo»', { ...account(ME, 'not-a-tester'), learning_preferences: { ui_look: 'nuevo' } }],
    ['a tester on today’s look', account(ME, 'clasico')],
  ])('%s gets today’s page, the same markup as without the provider', async (_name, profile) => {
    const reference = await classicReference();
    reset(editScenario());
    auth.startWith(profile);
    const view = render(tree());
    await settle();
    expect(formClass()).toBe('space-y-6');
    expect(view.container.innerHTML).toBe(reference);
    expect(fx.frames.at(-1)?.breadcrumbs).toEqual([]);
  });

  it('before the profile has arrived: today’s page', async () => {
    const reference = await classicReference();
    reset(editScenario());
    auth.startWith(null);
    const view = render(tree());
    await auth.signIn(ME);
    await settle();
    expect(view.container.innerHTML).toBe(reference);
  });

  it('a tester on «Diseño nuevo» gets the new look’s classes and the breadcrumbs', async () => {
    reset(editScenario());
    auth.startWith(account(ME, 'nuevo'));
    render(tree());
    await settle();
    expect(formClass()).toBe(E.formulario);
    expect(fx.frames.at(-1)?.breadcrumbs).toEqual([
      { label: 'Gestor de Cambio' },
      { label: 'Contexto Transversal' },
      { label: 'Cuestionario Transversal' },
    ]);
  });
});
