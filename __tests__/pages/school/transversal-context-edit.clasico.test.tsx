// @vitest-environment jsdom
/**
 * Release GC3, part B (redesign, Gestor de Cambio): today's «Cuestionario Transversal»
 * (`pages/school/transversal-context/edit.tsx`) pinned BEFORE its class strings are chosen by look (gc3.md B2,
 * Part 3). After the change every digest must be unchanged: the page keeps ONE tree, today's class strings byte
 * for byte, and the history pieces are not moved.
 *
 * Each case renders the page's default export with no look provider (today's look) and everything outside the
 * page faked (`__tests__/helpers/gc3bFakes.tsx`); the two change histories are markers that print their props and
 * write down each mount. One digest (`__tests__/helpers/pin.ts`) keeps the rendered markup and the ordered log
 * (auth, Supabase, fetch with bodies, router, toasts, mounts), per stage; one case keeps the page's hooks.
 *
 * To see a case's text set GC3B_EDIT_CLASICO_SHOW to its name (or `all`), with GC3B_EDIT_CLASICO_OUT naming a
 * scratch folder. To accept a change ON PURPOSE set GC3B_EDIT_CLASICO_ACCEPT. Every account, school and answer is
 * invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { fakeFetch, hookSignature, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { ADMIN, CONSULTOR, OTHER_SCHOOL_ID, SAVED_CONTEXT, editScenario } from '../../helpers/gc3bEditFixtures';
import { fillEverything } from '../../helpers/gc3bEditSteps';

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
vi.mock('@/components/school/ChangeHistorySection', async () => ({
  default: (await import('../../helpers/gc3bFakes')).pieceMarker('ChangeHistorySection'),
}));

import TransversalContextEdit from '@/pages/school/transversal-context/edit';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'transversal-context-edit.clasico.digests.json'), 'GC3B_EDIT_CLASICO');

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Step = () => void | Promise<void>;

async function stages(scenario: Scenario, steps: Step[] = []): Promise<string[]> {
  reset(scenario);
  const view = render(<TransversalContextEdit />);
  const out = [serialise(view.container)];
  await settle();
  out.push(serialise(view.container), logText());
  for (const step of steps) {
    await step();
    await settle();
    out.push(serialise(view.container), logText());
  }
  return out;
}

const submit = () => fireEvent.click(screen.getByTestId('context-submit'));
/** The one required generic question, already answered, so a submit passes today's validation. */
const ANSWERED = [{ question_id: 'q-text', response: 'Proyecto inventado' }];

describe('«Cuestionario Transversal» today (pinned before GC3)', () => {
  pinned('E1. no session: sent to /login', () => stages(editScenario({ session: null })));
  pinned('E2. getSession pending: «Cargando...» (CE-1)', () => stages(editScenario({ session: 'pending' })));
  pinned('E3. no roles: «Acceso Denegado» (CE-2)', () => stages(editScenario({ roles: [] })));
  pinned('E4. a consultor: «Acceso Denegado» (CE-2)', () => stages(editScenario({ roles: CONSULTOR })));
  pinned('E5. an admin without a school: still loading (CE-1)', () => stages(editScenario({ roles: ADMIN })));
  pinned('E6. a directivo, no context yet: every question kind (CE-3)', () => stages(editScenario()));
  pinned('E7. an admin with ?school_id and a saved context; the year changed: the warning (CE-3)', () =>
    stages(editScenario({ roles: ADMIN, query: { school_id: String(OTHER_SCHOOL_ID) }, context: SAVED_CONTEXT }), [
      () => fireEvent.click(screen.getByRole('button', { name: 'Año 3' })),
    ])
  );
  pinned('E8. submitted empty: today’s required-field errors', () => stages(editScenario(), [submit]));
  pinned('E9. everything answered, then saved: both posts, the toasts, back to the dashboard', () =>
    stages(editScenario({ context: SAVED_CONTEXT }), [...fillEverything(), submit])
  );
  pinned('E10. the save blocked by courses: «No se guardó el contexto» with the counts', () =>
    stages(
      editScenario({
        context: SAVED_CONTEXT,
        responses: ANSWERED,
        post: {
          status: 409,
          body: {
            code: 'courses_have_dependencies',
            error: 'Mensaje inventado de cursos bloqueados',
            blockedCourses: [
              { id: 'c1', course_name: '3° Básico A', grade_level: '3_basico', activeAssignments: 1, inactiveAssignments: 2, instances: 1, archivedInstances: 1 },
              { id: 'c2', course_name: 'Kinder A', grade_level: 'kinder', activeAssignments: 2, instances: 3, archivedInstances: 2 },
            ],
          },
        },
      }),
      [submit]
    )
  );
  pinned('E11. the context already exists: the save error', () =>
    stages(editScenario({ context: SAVED_CONTEXT, responses: ANSWERED, post: { status: 409, body: { code: 'context_already_exists' } } }), [submit])
  );
  pinned('E12. the save fails: today’s toast', () =>
    stages(editScenario({ context: SAVED_CONTEXT, responses: ANSWERED, post: { status: 500, body: { error: 'Error inventado' } } }), [submit])
  );
  pinned('E13. the answers fail to save: no redirect', () =>
    stages(editScenario({ context: SAVED_CONTEXT, customPost: { status: 500, body: { error: 'x' } } }), [...fillEverything(), submit])
  );
  pinned('E14. saving: «Guardando...» with today’s spinner', () =>
    stages(editScenario({ context: SAVED_CONTEXT, responses: ANSWERED, post: 'pending' }), [submit])
  );
  pinned('E15. the questions fail: today’s toast; earlier answers are shown', () =>
    stages(editScenario({ questions: 'throw' }))
  );
  pinned('E16. saved answers are shown; Programa Inicia «No» clears hours and year', () =>
    stages(
      editScenario({
        context: SAVED_CONTEXT,
        responses: [
          { question_id: 'q-text', response: 'Proyecto inventado' },
          { question_id: 'q-scale', response: 3 },
          { question_id: 'q-bool', response: false },
          { question_id: 'q-select', response: 'Completa' },
          { question_id: 'q-multi', response: ['Ajedrez'] },
        ],
      }),
      [() => fireEvent.click(screen.getAllByRole('button', { name: 'No' })[0])]
    )
  );
  pinned('E17. the page component’s hooks, in order', async () => {
    reset(editScenario());
    const view = render(<TransversalContextEdit />);
    await settle();
    return [hookSignature(view.container, TransversalContextEdit)];
  });
  digestsFileHolds(17);
});
