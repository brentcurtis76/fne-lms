// @vitest-environment jsdom
/**
 * Redesign 6, area Gestor de Cambio, release GC3, part C: today's demo list (`pages/demo/assessments/index.tsx`)
 * pinned BEFORE the page gets its look choice. Each case keeps ONE digest (`__tests__/helpers/pin.ts`) of the
 * rendered markup and the ordered log of what the page asked for (`__tests__/helpers/gc3cFakes.tsx`).
 * GC3_DEMO_LIST_CLASICO_SHOW / _OUT show a case's text; _ACCEPT accepts a change on purpose. All data invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { g, fakeFetch, hookSignature, keepConsoleErrors, reset, settle, type Scenario } from '../../helpers/gc3cFakes';
import { DEMO_LIST, DEMOS, PERSONA } from '../../helpers/gc3cDemos';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'demo-list.clasico.digests.json'), 'GC3_DEMO_LIST_CLASICO');

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3cFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3cFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3cFakes');
  return { useSupabaseClient: () => f.client };
});
vi.mock('react-hot-toast', async () => {
  const f = await import('../../helpers/gc3cFakes');
  return { toast: f.toast, default: f.toast, Toaster: () => null };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../../helpers/gc3cFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', async () => {
  const f = await import('../../helpers/gc3cFakes');
  return { ResponsiveFunctionalPageHeader: f.marker('ResponsiveFunctionalPageHeader', true) };
});

import DemoAssessmentsListPage from '@/pages/demo/assessments';

const scenario = (over: Partial<Scenario> = {}): Scenario => ({ session: PERSONA, fetch: { [DEMO_LIST]: { body: { demos: DEMOS } } }, ...over });

let view: ReturnType<typeof render>;
async function draw(s: Scenario) {
  reset(s, { pathname: '/demo/assessments' });
  view = render(<DemoAssessmentsListPage />);
  await settle();
}
function snap(): string[] {
  const out = [serialise(view.asFragment()), serialise(g.log)];
  g.log = [];
  return out;
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  keepConsoleErrors(vi.spyOn as any);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("today's demo list (pinned before GC3)", () => {
  pinned('ML-P1. no session: /login and «Cargando...»; a session never answered', async () => {
    await draw(scenario({ session: null }));
    const none = snap();
    cleanup();
    await draw(scenario({ session: 'pending' }));
    return [...none, ...snap()];
  });

  pinned('ML-P2. the list held: the banner and «Cargando demos...»', async () => {
    await draw(scenario({ fetch: { [DEMO_LIST]: 'pending' } }));
    return snap();
  });

  pinned('ML-P3. no demos', async () => {
    await draw(scenario({ fetch: { [DEMO_LIST]: { body: { demos: [] } } } }));
    const empty = snap();
    cleanup();
    await draw(scenario({ fetch: { [DEMO_LIST]: { body: {} } } }));
    return [...empty, ...snap()];
  });

  pinned('ML-P4. three demos: areas known and unknown, with and without description', async () => {
    await draw(scenario());
    return snap();
  });

  pinned('ML-P5. the list refused: with a text, without one, rejected', async () => {
    await draw(scenario({ fetch: { [DEMO_LIST]: { status: 403, body: { error: 'Sin acceso inventado' } } } }));
    const a = snap();
    cleanup();
    await draw(scenario({ fetch: { [DEMO_LIST]: { status: 500, body: {} } } }));
    const b = snap();
    cleanup();
    await draw(scenario({ fetch: { [DEMO_LIST]: 'reject' } }));
    return [...a, ...b, ...snap()];
  });

  pinned('ML-P6. no avatar; the frame’s sign-out', async () => {
    await draw(scenario({ avatar: null }));
    const first = snap();
    await g.props.MainLayout.onLogout();
    await settle();
    return [...first, ...snap()];
  });

  pinned('ML-P7. the page component’s hooks, in order', async () => {
    await draw(scenario());
    return [hookSignature(view.container, DemoAssessmentsListPage)];
  });
});

digestsFileHolds(7);
