// @vitest-environment jsdom
/**
 * Release GC4, part B (redesign, Gestor de Cambio): today's «Calibración» page
 * (`pages/admin/assessment-builder/[templateId]/expectations.tsx`) pinned BEFORE the new view is added beside it
 * (gc4.md Part 3).
 *
 * Each case renders the page's default export with no look provider (the context's default: today's look) and
 * everything outside the page faked (`__tests__/helpers/gc3bFakes.tsx`, scenarios from `gc4BFakes.tsx`), and keeps
 * ONE digest (`__tests__/helpers/pin.ts`) of the rendered markup and the ordered log of what the page asked for,
 * per stage. After the change the digests must be unchanged.
 *
 * To see a case's text set GC4B_EXP_CLASICO_SHOW to its name (or `all`), with GC4B_EXP_CLASICO_OUT naming a
 * scratch folder. To accept a change ON PURPOSE set GC4B_EXP_CLASICO_ACCEPT. Every account and template is invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { fakeFetch, hookSignature, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { CASES, expectativasScenario, type Step } from '../../helpers/gc4BFakes';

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

import ExpectationsEditor from '@/pages/admin/assessment-builder/[templateId]/expectations';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'assessment-builder-expectations.clasico.digests.json'), 'GC4B_EXP_CLASICO');

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function story(scenario: Scenario, steps: Step[] = []): Promise<string[]> {
  reset(scenario);
  const view = render(<ExpectationsEditor />);
  const stages = [serialise(view.container)];
  await settle();
  stages.push(serialise(view.container));
  for (const step of steps) {
    await step(view.container);
    stages.push(serialise(view.container), `focus: ${document.activeElement?.id || document.activeElement?.tagName}`);
  }
  return [...stages, logText()];
}

describe('«Calibración» today (pinned before GC4)', () => {
  for (const [name, scenario, steps] of CASES) pinned(name, () => story(scenario(), steps));
  pinned('X20. the page component’s hooks, in order', async () => {
    reset(expectativasScenario());
    const view = render(<ExpectationsEditor />);
    await settle();
    return [hookSignature(view.container, ExpectationsEditor)];
  });
  digestsFileHolds(CASES.length + 1);
});
