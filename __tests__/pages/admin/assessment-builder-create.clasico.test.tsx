// @vitest-environment jsdom
/**
 * Release GC4, part A (redesign, Gestor de Cambio): today's «Crear nuevo template» page
 * (`pages/admin/assessment-builder/create.tsx`) pinned BEFORE the new view is added beside it (gc4.md Part 3).
 *
 * Each case renders the page's default export with no look provider (the context's default: today's look) and
 * everything outside the page faked (`__tests__/helpers/gc3bFakes.tsx`, scenarios from `gc4AFakes.tsx`), and keeps
 * ONE digest (`__tests__/helpers/pin.ts`) of the rendered markup and the ordered log of what the page asked for,
 * per stage. The clock's date is fixed (the suggested name carries the year). After the change the digests must be
 * unchanged.
 *
 * To see a case's text set GC4A_CREAR_CLASICO_SHOW to its name (or `all`), with GC4A_CREAR_CLASICO_OUT naming a
 * scratch folder. To accept a change ON PURPOSE set GC4A_CREAR_CLASICO_ACCEPT. Every account and grade is invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { fakeFetch, hookSignature, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { clickText, crearScenario, flush } from '../../helpers/gc4AFakes';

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

import CreateTemplate from '@/pages/admin/assessment-builder/create';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'assessment-builder-create.clasico.digests.json'), 'GC4A_CREAR_CLASICO');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T15:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function story(scenario: Scenario, steps: Array<(root: HTMLElement) => Promise<void>> = []): Promise<string[]> {
  reset(scenario);
  const view = render(<CreateTemplate />);
  const stages = [serialise(view.container)];
  await settle();
  stages.push(serialise(view.container));
  for (const step of steps) {
    await step(view.container);
    stages.push(serialise(view.container));
  }
  return [...stages, logText()];
}

const change = (selector: string, value: string) => async (root: HTMLElement) => {
  fireEvent.change(root.querySelector(selector)!, { target: { value } });
  await flush();
};
const submit = async (root: HTMLElement) => {
  fireEvent.submit(root.querySelector('form')!);
  await flush();
};

describe('«Crear nuevo template» today (pinned before GC4)', () => {
  pinned('C1. no session: sent to /login', () => story(crearScenario({ session: null })));
  pinned('C2. getSession pending: «Cargando...» (C-1)', () => story(crearScenario({ session: 'pending' })));
  pinned('C3. consultor: toast and back to the list, «Cargando...» meanwhile (C-1)', () =>
    story(crearScenario({ roles: ['consultor'] }))
  );
  pinned('C4. neither admin nor consultor: «No tienes permiso…» (C-2)', () => story(crearScenario({ roles: ['docente'] })));
  pinned('C5. admin: the empty form, grade select ready (C-3, C-4)', () => story(crearScenario()));
  pinned('C6. a grade chosen: the suggested name and its note; then the name edited: no note (C-4, C-6)', () =>
    story(crearScenario(), [change('#grade_id', '902'), change('#name', 'Nombre propio inventado')])
  );
  pinned('C7. a school-level vía: the note, no grade, a grade-less name (C-4, C-6)', () =>
    story(crearScenario(), [change('#area', 'liderazgo')])
  );
  pinned('C8. sent empty: the name and grade errors (C-5)', () => story(crearScenario(), [submit]));
  pinned('C9. a two-letter name: its error (C-5)', () =>
    story(crearScenario(), [change('#grade_id', '901'), change('#name', 'ab'), submit])
  );
  pinned('C10. the vía rules fail: the rules error on the vía (C-5)', () =>
    story(crearScenario({ rules: { data: null, error: { message: 'synthetic' } } }), [change('#name', 'Nombre inventado'), submit])
  );
  pinned('C11. grades pending: the grade select disabled (C-4)', () => story(crearScenario({ grades: 'pending' })));
  pinned('C12. sent: «Guardando...» while the POST runs (C-7)', () =>
    story(crearScenario({ post: 'pending' }), [change('#grade_id', '902'), submit])
  );
  pinned('C13. sent: POST, toast, to the new template', () =>
    story(crearScenario(), [change('#grade_id', '902'), change('#description', '  Descripción inventada  '), submit])
  );
  pinned('C14. the POST fails: toast with the server’s words', () =>
    story(crearScenario({ post: { status: 400, body: { error: 'Error inventado del servidor' } } }), [
      change('#grade_id', '902'),
      submit,
    ])
  );
  pinned('C15. «Cancelar» and «Volver a la lista» are links to the list', () =>
    story(crearScenario(), [(root) => clickText(root, 'Cancelar')])
  );
  pinned('C16. the page component’s hooks, in order', async () => {
    reset(crearScenario());
    const view = render(<CreateTemplate />);
    await settle();
    return [hookSignature(view.container, CreateTemplate)];
  });
  digestsFileHolds(16);
});
