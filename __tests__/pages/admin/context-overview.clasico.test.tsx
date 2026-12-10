// @vitest-environment jsdom
/**
 * Release GC3, part B (redesign, Gestor de Cambio): today's «Resumen Respuestas»
 * (`pages/admin/context-questions/overview.tsx`) pinned BEFORE the new view is added beside it (gc3.md Part 3).
 *
 * Each case renders the page's default export with no look provider (the context's default: today's look) and
 * everything outside the page faked (`__tests__/helpers/gc3bFakes.tsx`), and keeps ONE digest
 * (`__tests__/helpers/pin.ts`) of the rendered markup and the ordered log of what the page asked for (auth,
 * Supabase, fetch, router, toasts), per stage. After the change the digests must be unchanged.
 *
 * To see a case's text set GC3B_RESUMEN_CLASICO_SHOW to its name (or `all`), with GC3B_RESUMEN_CLASICO_OUT naming
 * a scratch folder. To accept a change ON PURPOSE set GC3B_RESUMEN_CLASICO_ACCEPT. Every account, school and
 * answer is invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { fakeFetch, fx, hookSignature, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { overviewScenario, session } from '../../helpers/gc3bOverviewFixtures';

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3bFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3bFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3bFakes');
  return { useSupabaseClient: () => f.client };
});
vi.mock('react-hot-toast', async () => {
  const f = await import('../../helpers/gc3bFakes');
  return { toast: f.toast, default: f.toast };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../../helpers/gc3bFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', async () => ({
  ResponsiveFunctionalPageHeader: (await import('../../helpers/gc3bFakes')).FakeHeader,
}));

import ContextQuestionsOverview from '@/pages/admin/context-questions/overview';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'context-overview.clasico.digests.json'), 'GC3B_RESUMEN_CLASICO');

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function stage(scenario: Scenario): Promise<string[]> {
  reset(scenario);
  const view = render(<ContextQuestionsOverview />);
  const first = serialise(view.container);
  await settle();
  return [first, serialise(view.container), logText()];
}

describe('«Resumen Respuestas» today (pinned before GC3)', () => {
  pinned('R1. no session: sent to /login', () => stage(overviewScenario({ session: null })));
  pinned('R2. getSession pending: the spinner only (RR-1)', () => stage(overviewScenario({ session: 'pending' })));
  pinned('R3. not an admin: sent to /dashboard, nothing drawn (RR-2)', () => stage(overviewScenario({ roles: ['docente'] })));
  pinned('R4. admin by the role table: tiles and the table with every answer kind (RR-3, RR-6)', () => stage(overviewScenario()));
  pinned('R5. admin by metadata: the same page', () =>
    stage(overviewScenario({ session: session({ metadataAdmin: true }), roles: [] }))
  );
  pinned('R6. the overview pending: «Cargando datos...» (RR-4)', () =>
    stage({ ...overviewScenario(), fetch: () => 'pending' })
  );
  pinned('R7. no schools: «No hay escuelas registradas.» (RR-5)', () =>
    stage(overviewScenario({ overview: { schools: [], structuralContextBySchool: {}, customResponsesBySchool: {}, questions: [] } }))
  );
  pinned('R8. the overview fails: toast «Error al cargar la vista general»', () => stage(overviewScenario({ status: 500 })));
  pinned('R9. a session without a token: toast «Error de autenticacion»', () =>
    stage(overviewScenario({ session: session({ token: false }) }))
  );
  pinned('R10. the page component’s hooks, in order', async () => {
    reset(overviewScenario());
    const view = render(<ContextQuestionsOverview />);
    await settle();
    return [hookSignature(view.container, ContextQuestionsOverview), String(fx.frames.length > 0)];
  });
  digestsFileHolds(10);
});
