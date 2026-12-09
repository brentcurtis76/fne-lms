/**
 * The look-choice cases of release GC3, part C, shared by its five screens: the page under the REAL `LookProvider`
 * (Supabase's session and AuthContext faked by `lookAuthHarness.tsx`, invented accounts), as GC2's
 * `directivo-dashboard.look.test.tsx`. The calling file mocks `@supabase/auth-helpers-react` (with the harness's
 * `useSessionContext`), `@/contexts/AuthContext` (the harness's `useAuth`) and everything of `gc3cFakes.tsx`; it
 * does NOT mock the look.
 */
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { LookProvider } from '@/contexts/LookContext';
import { AuthHarness, account, auth } from './lookAuthHarness';
import { g, requests, reset, settle, type Scenario } from './gc3cFakes';

export interface LookSuite {
  Page: React.ComponentType;
  scenario: () => Scenario;
  route: { pathname: string; query?: Record<string, string> };
  /** Anything the page needs before it is drawn (its storage). */
  prepare?: () => void;
  /** True when the new view is drawn (read from the page's markup or the frame's props). */
  nuevoShown: () => boolean;
}

const ME = 'cuenta-inventada-gc3c';

export function lookSuite({ Page, scenario, route, prepare, nuevoShown }: LookSuite) {
  const start = () => {
    reset(scenario(), route);
    prepare?.();
  };
  const tree = () => (
    <AuthHarness>
      <LookProvider>
        <Page />
      </LookProvider>
    </AuthHarness>
  );

  /** Today's page as the classic pin renders it: no look provider at all (the context's default, today's look). */
  async function classicReference(): Promise<string> {
    cleanup();
    start();
    const view = render(<Page />);
    await settle();
    const html = view.container.innerHTML;
    cleanup();
    return html;
  }

  it.each([
    ['a non-tester holding «ui_look: nuevo»', { ...account(ME, 'not-a-tester'), learning_preferences: { ui_look: 'nuevo' } }],
    ['a tester on today’s look', account(ME, 'clasico')],
  ])('%s gets today’s page, the same markup as without the provider', async (_name, profile) => {
    const reference = await classicReference();
    start();
    auth.startWith(profile);
    const view = render(tree());
    await settle();
    expect(nuevoShown()).toBe(false);
    expect(view.container.innerHTML).toBe(reference);
  });

  it('before the profile has arrived: today’s page', async () => {
    const reference = await classicReference();
    start();
    auth.startWith(null);
    const view = render(tree());
    await auth.signIn(ME);
    await settle();
    expect(nuevoShown()).toBe(false);
    expect(view.container.innerHTML).toBe(reference);
  });

  it('a tester on «Diseño nuevo» gets the new view', async () => {
    start();
    auth.startWith(account(ME, 'nuevo'));
    render(tree());
    await settle();
    expect(nuevoShown()).toBe(true);
  });

  it('the look arrives late: the view swaps once, nothing is asked again, the frame is not mounted again', async () => {
    start();
    auth.startWith(null);
    render(tree());
    await auth.signIn(ME);
    await settle();
    expect(nuevoShown()).toBe(false);
    const before = JSON.stringify(requests());
    const mounts = g.layoutMounts;
    await auth.profileArrives(account(ME, 'nuevo'));
    await settle();
    expect(nuevoShown()).toBe(true);
    expect(JSON.stringify(requests())).toBe(before);
    expect(g.layoutMounts).toBe(mounts);
  });
}
