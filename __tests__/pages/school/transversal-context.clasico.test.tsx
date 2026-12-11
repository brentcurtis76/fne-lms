// @vitest-environment jsdom
/**
 * Release GC3, part A (redesign, Gestor de Cambio): today's «Contexto Transversal»
 * (`pages/school/transversal-context/index.tsx`) with its three school pieces, pinned BEFORE the new view is
 * added beside it.
 *
 * Each case renders the page's default export with no look provider (the look counts as today's), the
 * pieces it draws real, and everything outside the page replaced by the fakes of
 * `__tests__/helpers/gc3aFakes.tsx`. It keeps ONE digest (`__tests__/helpers/pin.ts`) of, per stage, the
 * whole document's markup (the pop-up windows draw into the body) and the ordered log of what was asked for
 * (every `fetch` with its method, address and body; every Supabase read with its table and filters; every
 * `auth.*` call; every router push; every toast). The cases and their steps are `gc3aScripts.tsx`.
 *
 * To see a case's text set GC3A_CT_CLASICO_SHOW to its name (or `all`), with GC3A_CT_CLASICO_OUT naming a
 * scratch folder. To accept a change ON PURPOSE set GC3A_CT_CLASICO_ACCEPT. Nothing is accepted without it.
 * The clock is fixed (the history prints relative times). Every person, school and course is invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { fakeFetch, fakes, resetFakes, settle, stableIds } from '../../helpers/gc3aFakes';
import { SCRIPTS } from '../../helpers/gc3aScripts';

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3aFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3aFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3aFakes');
  return { useSupabaseClient: () => f.client };
});
vi.mock('react-hot-toast', async () => {
  const f = await import('../../helpers/gc3aFakes');
  return { toast: f.toast, default: f.toast };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../../helpers/gc3aFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', async () => ({
  ResponsiveFunctionalPageHeader: (await import('../../helpers/gc3aFakes')).FakeHeader,
}));

vi.mock('@/lib/diseno/statusClient', () => ({ DISENO_STATUS_PATH: '/api/school/diseno-2027/status', fetchDisenoStatus: async () => false }))
import TransversalContextDashboard from '@/pages/school/transversal-context/index';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'transversal-context.clasico.digests.json'), 'GC3A_CT_CLASICO');

beforeEach(() => {
  // What an earlier test file left on the body (a pop-up's scroll lock) is not this page's.
  for (const a of Array.from(document.body.attributes)) document.body.removeAttribute(a.name);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-03-06T12:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('today’s «Contexto Transversal», pinned', () => {
  for (const script of SCRIPTS) {
    pinned(script.name, async () => {
      resetFakes(script.scenario);
      render(<TransversalContextDashboard />);
      await settle();
      const stages: string[] = [];
      let seen = 0;
      const stage = (label: string) => {
        stages.push(stableIds(`── ${label}\n${serialise(document.body)}\n${JSON.stringify(fakes.log.slice(seen), null, 1)}`));
        seen = fakes.log.length;
      };
      stage('first drawing');
      for (const s of script.steps) {
        // eslint-disable-next-line no-await-in-loop
        await s.run();
        stage(s.label);
      }
      return stages;
    });
  }
  digestsFileHolds(SCRIPTS.length);
});
