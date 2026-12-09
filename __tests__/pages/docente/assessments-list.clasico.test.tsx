// @vitest-environment jsdom
/**
 * Redesign 6, area Gestor de Cambio, release GC3, part C: today's «Mis Registros» (`pages/docente/assessments/
 * index.tsx`) pinned BEFORE the page gets its look choice. Each case keeps ONE digest (`__tests__/helpers/pin.ts`)
 * of the rendered markup and the ordered log of what the page asked for (`__tests__/helpers/gc3cFakes.tsx`).
 * Dates are printed as on a UTC clock (`datesInUtc`). GC3_DOCENTE_LIST_CLASICO_SHOW / _OUT show a case's text;
 * _ACCEPT accepts a change on purpose. All data invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { g, datesInUtc, fakeFetch, hookSignature, keepConsoleErrors, reset, settle, type Scenario } from '../../helpers/gc3cFakes';
import { ASSESSMENTS, DOCENTE, LIST_ALL, NOT_NEWER, listFor } from '../../helpers/gc3cDocente';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'assessments-list.clasico.digests.json'), 'GC3_DOCENTE_LIST_CLASICO');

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
vi.mock('@/components/tutorials/HelpButton', async () => ({ default: (await import('../../helpers/gc3cFakes')).marker('HelpButton') }));

import DocenteAssessmentsPage from '@/pages/docente/assessments';

const scenario = (over: Partial<Scenario> = {}): Scenario => ({
  session: DOCENTE,
  fetch: { [LIST_ALL]: { body: { assessments: ASSESSMENTS } } },
  ...over,
});

let view: ReturnType<typeof render>;
async function draw(s: Scenario) {
  reset(s, { pathname: '/docente/assessments' });
  view = render(<DocenteAssessmentsPage />);
  await settle();
}
function snap(): string[] {
  const out = [serialise(view.asFragment()), serialise(g.log)];
  g.log = [];
  return out;
}
const filter = () => document.querySelector('[data-testid="assessment-status-filter"]') as HTMLElement;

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

describe("today's «Mis Registros» (pinned before GC3)", () => {
  pinned('DL-P1. no session: /login and «Cargando...»; a session never answered', async () => {
    await draw(scenario({ session: null }));
    const none = snap();
    cleanup();
    await draw(scenario({ session: 'pending' }));
    return [...none, ...snap()];
  });

  pinned('DL-P2. the list held: «Cargando registros...»', async () => {
    await draw(scenario({ fetch: { [LIST_ALL]: 'pending' } }));
    return snap();
  });

  pinned('DL-P3. none assigned', async () => {
    await draw(scenario({ fetch: { [LIST_ALL]: { body: { assessments: [] } } } }));
    const empty = snap();
    cleanup();
    await draw(scenario({ fetch: { [LIST_ALL]: { body: {} } } }));
    return [...empty, ...snap()];
  });

  pinned('DL-P4. the three sections; «Actualizado»; GT and GI; grade and course; archived note; dates', async () => {
    await draw(scenario());
    return snap();
  });

  pinned('DL-P5. «Actualizado» only beside a completed other version; one registro: singular count', async () => {
    await draw(scenario({ fetch: { [LIST_ALL]: { body: { assessments: NOT_NEWER } } } }));
    const four = snap();
    cleanup();
    await draw(scenario({ fetch: { [LIST_ALL]: { body: { assessments: [ASSESSMENTS[1]] } } } }));
    return [...four, ...snap()];
  });

  pinned('DL-P6. the filter: one read per choice, «Cargando registros...» while it loads', async () => {
    await draw(
      scenario({
        fetch: {
          [LIST_ALL]: { body: { assessments: ASSESSMENTS } },
          [listFor('completed')]: { body: { assessments: [ASSESSMENTS[2]] } },
          [listFor('archived')]: 'pending',
        },
      })
    );
    snap();
    fireEvent.change(filter(), { target: { value: 'completed' } });
    await settle();
    const completed = snap();
    fireEvent.change(filter(), { target: { value: 'archived' } });
    await settle();
    return [...completed, ...snap()];
  });

  pinned('DL-P7. the list refused: with a text, without one, rejected', async () => {
    await draw(scenario({ fetch: { [LIST_ALL]: { status: 500, body: { error: 'Falla inventada' } } } }));
    const a = snap();
    cleanup();
    await draw(scenario({ fetch: { [LIST_ALL]: { status: 500, body: {} } } }));
    const b = snap();
    cleanup();
    await draw(scenario({ fetch: { [LIST_ALL]: 'reject' } }));
    return [...a, ...b, ...snap()];
  });

  pinned('DL-P8. no avatar; the frame’s sign-out', async () => {
    await draw(scenario({ avatar: null }));
    const first = snap();
    await g.props.MainLayout.onLogout();
    await settle();
    return [...first, ...snap()];
  });

  pinned('DL-P9. the page component’s hooks, in order', async () => {
    await draw(scenario());
    return [hookSignature(view.container, DocenteAssessmentsPage)];
  });
});

digestsFileHolds(9);
