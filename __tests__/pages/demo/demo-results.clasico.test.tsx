// @vitest-environment jsdom
/**
 * Redesign 6, area Gestor de Cambio, release GC3, part C: today's demo results
 * (`pages/demo/assessments/[templateId]/results.tsx`) pinned BEFORE the page gets its look choice, with today's
 * scoring (`calculateDemoScores`) and results pieces drawn for real, only the chart library replaced by markers.
 * Each case keeps ONE digest (`__tests__/helpers/pin.ts`) of the markup and the ordered log (`gc3cFakes.tsx`,
 * session storage included). The clock is fixed (the page prints today's date). GC3_DEMO_RESULTS_CLASICO_SHOW /
 * _OUT / _ACCEPT as in the other pins. All data invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { g, datesInUtc, fakeFetch, hookSignature, installStorage, keepConsoleErrors, reset, settle, type Scenario } from '../../helpers/gc3cFakes';
import { KEY_RESPONSES, KEY_TEMPLATE, PERSONA_DEMO, TEMPLATE_ID, stored } from '../../helpers/gc3cDemoResultados';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'demo-results.clasico.digests.json'), 'GC3_DEMO_RESULTS_CLASICO');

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
vi.mock('recharts', async () => {
  const f = await import('../../helpers/gc3cFakes');
  const names = ['BarChart', 'Bar', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'RadarChart', 'PolarGrid', 'PolarAngleAxis', 'PolarRadiusAxis', 'Radar', 'Legend'];
  return Object.fromEntries(names.map((n) => [n, f.marker(`recharts.${n}`, true)]));
});

import DemoAssessmentResults from '@/pages/demo/assessments/[templateId]/results';

let view: ReturnType<typeof render>;
async function draw(s: Scenario, storage: Record<string, string>, query: Record<string, string> = { templateId: TEMPLATE_ID }, refuse = false) {
  reset(s, { pathname: '/demo/assessments/[templateId]/results', query });
  installStorage('sessionStorage', storage, refuse);
  view = render(<DemoAssessmentResults />);
  await settle();
}
function snap(): string[] {
  const out = [serialise(view.asFragment()), serialise(g.log)];
  g.log = [];
  return out;
}
const S = (over: Partial<Scenario> = {}): Scenario => ({ session: PERSONA_DEMO, ...over });
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLElement;
const headers = () => [...document.querySelectorAll('button')].filter((b) => b.querySelector('h4'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-15T12:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  keepConsoleErrors(vi.spyOn as any);
  datesInUtc(vi.spyOn as any);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("today's demo results (pinned before GC3)", () => {
  pinned('MR-P1. no session: /login; a session never answered', async () => {
    await draw(S({ session: null }), stored());
    const none = snap();
    cleanup();
    await draw(S({ session: 'pending' }), stored());
    return [...none, ...snap()];
  });

  pinned('MR-P2. nothing stored, half stored, unreadable, storage refusing: back to the form (replace)', async () => {
    await draw(S(), {});
    const a = snap();
    cleanup();
    await draw(S(), { [KEY_TEMPLATE]: stored()[KEY_TEMPLATE] });
    const b = snap();
    cleanup();
    await draw(S(), { [KEY_TEMPLATE]: '{no es json', [KEY_RESPONSES]: '{}' });
    const c = snap();
    cleanup();
    await draw(S(), stored(), { templateId: TEMPLATE_ID }, true);
    return [...a, ...b, ...c, ...snap()];
  });

  pinned('MR-P3. a router without templateId: «Cargando...», no storage read', async () => {
    await draw(S(), stored(), {});
    return snap();
  });

  pinned('MR-P4. scored: objectives, three modules (radar), GT year 2, the banner and buttons', async () => {
    await draw(S(), stored());
    return snap();
  });

  pinned('MR-P5. modules only, two modules, GI', async () => {
    await draw(S(), stored({ flat: true, twoModules: true, generationType: 'GI' }));
    return snap();
  });

  pinned('MR-P6. module cards opened and closed', async () => {
    await draw(S(), stored());
    snap();
    fireEvent.click(headers()[1]);
    await settle();
    const opened = snap();
    fireEvent.click(headers()[0]);
    await settle();
    return [...opened, ...snap()];
  });

  pinned('MR-P7. «Volver al instrumento», «Cambiar Año/Generación», «Reiniciar Demo» (no question)', async () => {
    await draw(S(), stored());
    snap();
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    fireEvent.click(button('Volver al instrumento'));
    await settle();
    const back = snap();
    fireEvent.click(button('Cambiar Año/Generación'));
    await settle();
    const year = snap();
    fireEvent.click(button('Reiniciar Demo'));
    await settle();
    return [...back, ...year, ...snap(), `confirm calls: ${confirm.mock.calls.length}`];
  });

  pinned('MR-P8. no avatar; the frame’s sign-out', async () => {
    await draw(S({ avatar: null }), stored());
    const first = snap();
    await g.props.MainLayout.onLogout();
    await settle();
    return [...first, ...snap()];
  });

  pinned('MR-P9. the page component’s hooks, in order', async () => {
    await draw(S(), stored());
    return [hookSignature(view.container, DemoAssessmentResults)];
  });
});

digestsFileHolds(9);
