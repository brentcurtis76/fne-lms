// @vitest-environment jsdom
/**
 * Release GC4, part B: which view «Calibración» draws under the REAL look provider (gc4.md Part 3, `P.look`):
 * today's for a non-tester holding «ui_look: nuevo», for a tester on today's look and before the profile
 * arrives (the same markup as without any provider); the new one for a tester on «Diseño nuevo». The session
 * and AuthContext are faked by `__tests__/helpers/lookAuthHarness.tsx`; every account and template is invented.
 */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, reset, settle } from '../../helpers/gc3bFakes';
import { ADMIN_ID, expectativasScenario } from '../../helpers/gc4BFakes';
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

async function classicReference(): Promise<string> {
  cleanup();
  reset(expectativasScenario());
  const view = render(<ExpectationsEditor />);
  await settle();
  const html = view.container.innerHTML;
  cleanup();
  return html;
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

describe('«Calibración»: the page’s choice with the real look provider', () => {
  it.each([
    ['a non-tester holding «ui_look: nuevo»', { ...account(ADMIN_ID, 'not-a-tester'), learning_preferences: { ui_look: 'nuevo' } }],
    ['a tester on today’s look', account(ADMIN_ID, 'clasico')],
  ])('%s gets today’s page, the same markup as without the provider', async (_name, profile) => {
    const reference = await classicReference();
    reset(expectativasScenario());
    auth.startWith(profile);
    const view = render(tree());
    await settle();
    expect(screen.queryByTestId('expectativas-nuevo')).toBeNull();
    expect(screen.getByText('Cómo calibrar el template:')).toBeInTheDocument();
    expect(view.container.innerHTML).toBe(reference);
    expect(fx.frames.at(-1)?.breadcrumbs).toEqual([]);
  });

  it('before the profile has arrived: today’s page', async () => {
    const reference = await classicReference();
    reset(expectativasScenario());
    auth.startWith(null);
    const view = render(tree());
    await auth.signIn(ADMIN_ID);
    await settle();
    expect(screen.queryByTestId('expectativas-nuevo')).toBeNull();
    expect(view.container.innerHTML).toBe(reference);
  });

  it('a tester on «Diseño nuevo» gets the new view, with the breadcrumbs', async () => {
    reset(expectativasScenario());
    auth.startWith(account(ADMIN_ID, 'nuevo'));
    render(tree());
    await settle();
    expect(screen.getByTestId('expectativas-nuevo')).toBeInTheDocument();
    expect(document.querySelector('[data-marker="ResponsiveFunctionalPageHeader"]')).toBeNull();
    expect(fx.frames.at(-1)?.breadcrumbs).toEqual([
      { label: 'Gestor de Cambio' },
      { label: 'Constructor de Registros', href: '/admin/assessment-builder' },
    ]);
  });
});
