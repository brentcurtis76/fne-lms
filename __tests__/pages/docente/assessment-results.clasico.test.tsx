// @vitest-environment jsdom
/**
 * Redesign 6, area Gestor de Cambio, release GC3, part C: today's docente results
 * (`pages/docente/assessments/[instanceId]/results.tsx`) pinned BEFORE the page gets its look choice, with today's
 * results pieces (`components/assessment/results/*`) drawn for real and only the chart library replaced by markers.
 * Each case keeps ONE digest (`__tests__/helpers/pin.ts`) of the markup and the ordered log (`gc3cFakes.tsx`).
 * Dates are printed as on a UTC clock. GC3_DOCENTE_RESULTS_CLASICO_SHOW / _OUT / _ACCEPT as in the other pins.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { g, datesInUtc, fakeFetch, hookSignature, keepConsoleErrors, reset, settle, type Scenario } from '../../helpers/gc3cFakes';
import { DOCENTE } from '../../helpers/gc3cDocente';
import { brechas, modulo, resultados } from '../../helpers/gc3cResultados';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'assessment-results.clasico.digests.json'), 'GC3_DOCENTE_RESULTS_CLASICO');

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
vi.mock('recharts', async () => {
  const f = await import('../../helpers/gc3cFakes');
  const names = ['BarChart', 'Bar', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'RadarChart', 'PolarGrid', 'PolarAngleAxis', 'PolarRadiusAxis', 'Radar', 'Legend'];
  return Object.fromEntries(names.map((n) => [n, f.marker(`recharts.${n}`, true)]));
});

import AssessmentResults from '@/pages/docente/assessments/[instanceId]/results';

const GET = 'GET /api/docente/assessments/ins-inventada/results';
const scenario = (over: Partial<Scenario> = {}): Scenario => ({ session: DOCENTE, fetch: { [GET]: { body: resultados() } }, ...over });

let view: ReturnType<typeof render>;
async function draw(s: Scenario, query: Record<string, string> = { instanceId: 'ins-inventada' }) {
  reset(s, { pathname: '/docente/assessments/[instanceId]/results', query });
  view = render(<AssessmentResults />);
  await settle();
}
function snap(): string[] {
  const out = [serialise(view.asFragment()), serialise(g.log)];
  g.log = [];
  return out;
}
const headers = () => [...document.querySelectorAll('button')].filter((b) => b.querySelector('h4'));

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

describe("today's docente results (pinned before GC3)", () => {
  pinned('DR-P1. no session: /login; a session never answered; a router without instanceId', async () => {
    await draw(scenario({ session: null }));
    const none = snap();
    cleanup();
    await draw(scenario({ session: 'pending' }));
    const pending = snap();
    cleanup();
    await draw(scenario(), {});
    return [...none, ...pending, ...snap()];
  });

  pinned('DR-P2. the results held: «Cargando...»', async () => {
    await draw(scenario({ fetch: { [GET]: 'pending' } }));
    return snap();
  });

  pinned('DR-P3. the results refused: toast, back to the list, «No se encontraron resultados»', async () => {
    await draw(scenario({ fetch: { [GET]: { status: 403, body: { error: 'Sin acceso inventado' } } } }));
    const a = snap();
    cleanup();
    await draw(scenario({ fetch: { [GET]: { status: 500, body: {} } } }));
    const b = snap();
    cleanup();
    await draw(scenario({ fetch: { [GET]: 'reject' } }));
    return [...a, ...b, ...snap()];
  });

  pinned('DR-P4. objectives, gaps with six critical, three modules (radar), GT, meets', async () => {
    await draw(scenario());
    return snap();
  });

  pinned('DR-P5. modules only, no gaps, two modules (no radar), GI, in development, one strength only', async () => {
    await draw(
      scenario({
        fetch: {
          [GET]: { body: resultados({ objectives: false, gap: null, modules: [modulo('m1', 37), modulo('m2', 100)], generationType: 'GI', meets: false, overallLevel: 1, overallLevelLabel: 'Incipiente', totalScore: 37.4, strongest: 'Práctica Inventada m2', weakest: 'Práctica Inventada m2' }) },
        },
      })
    );
    return snap();
  });

  pinned('DR-P6. gaps with no critical but behind ones (seven); no strengths at all; no modules', async () => {
    await draw(scenario({ fetch: { [GET]: { body: resultados({ gap: brechas(0, 7), strongest: null, weakest: null }) } } }));
    const behind = snap();
    cleanup();
    await draw(scenario({ fetch: { [GET]: { body: resultados({ objectives: false, modules: [], gap: brechas(0, 0) }) } } }));
    return [...behind, ...snap()];
  });

  pinned('DR-P7. opening and closing module cards', async () => {
    await draw(scenario());
    snap();
    fireEvent.click(headers()[1]);
    await settle();
    const second = snap();
    fireEvent.click(headers()[0]);
    await settle();
    return [...second, ...snap()];
  });

  pinned('DR-P8. no avatar; the frame’s sign-out', async () => {
    await draw(scenario({ avatar: null }));
    const first = snap();
    await g.props.MainLayout.onLogout();
    await settle();
    return [...first, ...snap()];
  });

  pinned('DR-P9. the page component’s hooks, in order', async () => {
    await draw(scenario());
    return [hookSignature(view.container, AssessmentResults)];
  });
});

digestsFileHolds(9);
