// @vitest-environment jsdom
/**
 * Release GC4, part C2b (redesign, Gestor de Cambio): today's template editor
 * (`pages/admin/assessment-builder/[templateId]/index.tsx`) pinned BEFORE the new view is wired beside it
 * (gc4.md Part 3).
 *
 * Each case renders the page's default export with no look provider (the context's default: today's look) and
 * everything outside the page faked (`__tests__/helpers/gc3bFakes.tsx`, scenarios and stories from
 * `gc4C2bFakes.tsx`), and keeps ONE digest (`__tests__/helpers/pin.ts`) of the rendered markup and the ordered
 * log of what the page asked for, per stage. After the change the digests must be unchanged.
 *
 * To see a case's text set GC4C2B_EDITOR_CLASICO_SHOW to its name (or `all`), with GC4C2B_EDITOR_CLASICO_OUT
 * naming a scratch folder. To accept a change ON PURPOSE set GC4C2B_EDITOR_CLASICO_ACCEPT. Every account and
 * template is invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { fakeFetch, hookSignature, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { CASES, editorScenario, type Step } from '../../helpers/gc4C2bFakes';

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

import TemplateEditor from '@/pages/admin/assessment-builder/[templateId]/index';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'assessment-builder-editor.clasico.digests.json'), 'GC4C2B_EDITOR_CLASICO');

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
  const view = render(<TemplateEditor />);
  const stages = [serialise(view.container)];
  await settle();
  stages.push(serialise(view.container));
  for (const step of steps) {
    await step(document.body);
    stages.push(serialise(view.container));
  }
  return [...stages, logText()];
}

describe('the template editor today (pinned before GC4 C2b)', () => {
  for (const [name, scenario, steps] of CASES) pinned(name, () => story(scenario(), steps));
  pinned('E28. the page component’s hooks, in order', async () => {
    reset(editorScenario());
    const view = render(<TemplateEditor />);
    await settle();
    return [hookSignature(view.container, TemplateEditor)];
  });
  digestsFileHolds(CASES.length + 1);
});
