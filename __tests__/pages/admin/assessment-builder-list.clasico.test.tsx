// @vitest-environment jsdom
/**
 * Release GC4, part A (redesign, Gestor de Cambio): today's «Constructor de Registros» list
 * (`pages/admin/assessment-builder/index.tsx`) pinned BEFORE the new view is added beside it (gc4.md Part 3).
 *
 * Each case renders the page's default export with no look provider (the context's default: today's look) and
 * everything outside the page faked (`__tests__/helpers/gc3bFakes.tsx`, scenarios from `gc4AFakes.tsx`), and keeps
 * ONE digest (`__tests__/helpers/pin.ts`) of the rendered markup and the ordered log of what the page asked for
 * (auth, Supabase, fetch, router, toasts, and every `window.confirm` with its exact words), per stage. After the
 * change the digests must be unchanged.
 *
 * To see a case's text set GC4A_LISTA_CLASICO_SHOW to its name (or `all`), with GC4A_LISTA_CLASICO_OUT naming a
 * scratch folder. To accept a change ON PURPOSE set GC4A_LISTA_CLASICO_ACCEPT. Every account and template is
 * invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The machine must not reach the digests (send-back 1, point 5). With `threads: false` Vitest runs every jsdom
// file of a run in ONE child process, one after the other, so the zone of the shell or one left by an earlier file
// reached the dates of the rows. The zone is fixed here, before anything else runs, to one the digests were
// produced under (America/Santiago; Node reads a change of `process.env.TZ` at run time in a child process), and
// given back after the file.
const ORIGINAL_TZ = vi.hoisted(() => {
  const before = process.env.TZ;
  process.env.TZ = 'America/Santiago';
  return before;
});
afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe('the machine does not reach the pins', () => {
  it('the zone fixed at the top of this file took (America/Santiago)', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Santiago');
    expect(new Date('2026-11-02T12:00:00Z').getHours()).toBe(9);
  });
});
import { makePin, serialise } from '../../helpers/pin';
import { fakeFetch, hookSignature, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { T_DRAFT, T_LID, T_OLD, T_PUB, clickAction, clickText, flush, listaScenario, stubConfirm } from '../../helpers/gc4AFakes';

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
  ResponsiveFunctionalPageHeader: (await import('../../helpers/gc4AFakes')).SearchingHeader,
}));

import AssessmentBuilderIndex from '@/pages/admin/assessment-builder/index';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'assessment-builder-list.clasico.digests.json'), 'GC4A_LISTA_CLASICO');

/**
 * Today's hooks in the page's fiber: the fake router's two (`useSyncExternalStore`), then the page's 24 (19 useState, 4
 * useEffect, 1 useCallback). Only these are pinned: GC4 adds `useConfirm` after them, and `useLook` makes no entry.
 */
const TODAYS_HOOKS = 26;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open(scenario: Scenario) {
  reset(scenario);
  const view = render(<AssessmentBuilderIndex />);
  const first = serialise(view.container);
  await settle();
  return { view, stages: [first, serialise(view.container)] };
}

async function stage(scenario: Scenario): Promise<string[]> {
  const { stages } = await open(scenario);
  return [...stages, logText()];
}

/** Opens the list, then runs `steps`, keeping the markup after each. */
async function story(scenario: Scenario, steps: Array<(root: HTMLElement) => Promise<void>>): Promise<string[]> {
  const { view, stages } = await open(scenario);
  for (const step of steps) {
    await step(view.container);
    stages.push(serialise(view.container));
  }
  return [...stages, logText()];
}

describe('«Constructor de Registros» list today (pinned before GC4)', () => {
  pinned('L1. no session: sent to /login', () => stage(listaScenario({ session: null })));
  pinned('L2. getSession pending: «Cargando...» (L-1)', () => stage(listaScenario({ session: 'pending' })));
  pinned('L3. not admin nor consultor: «Acceso Denegado» (L-2)', () => stage(listaScenario({ roles: ['docente'] })));
  pinned('L4. admin, active tab: vía card, filters, «Nuevo Template», three rows with their actions (L-3, L-4, L-8)', () =>
    stage(listaScenario())
  );
  pinned('L5. consultor: Ver only, no «Nuevo Template» (L-4, L-8)', () => stage(listaScenario({ roles: ['consultor'] })));
  pinned('L6. the templates pending: «Cargando templates...» (L-5)', () =>
    stage(listaScenario({ templates: 'pending' }))
  );
  pinned('L7. no templates: «No hay templates todavía» and «Crear Template» (L-7)', () =>
    stage(listaScenario({ active: [] }))
  );
  pinned('L8. no templates, consultor: no «Crear Template» (L-7)', () =>
    stage(listaScenario({ active: [], roles: ['consultor'] }))
  );
  pinned('L9. a search with no result: «No se encontraron templates» (L-7)', () =>
    story(listaScenario(), [
      async (root) => {
        fireEvent.change(root.querySelector('[data-fake="search"]')!, { target: { value: 'zzz-inventado' } });
        await flush();
      },
    ])
  );
  pinned('L10. the filters: status and vía change the request', () =>
    story(listaScenario(), [
      async (root) => {
        const [status, area] = Array.from(root.querySelectorAll('select'));
        fireEvent.change(status, { target: { value: 'draft' } });
        await flush();
        fireEvent.change(area, { target: { value: 'evaluacion' } });
        await flush();
      },
    ])
  );
  pinned('L11. archived tab: rows with Ver, Restaurar, Eliminar; no vía card (L-3, L-8)', () =>
    story(listaScenario(), [(root) => clickText(root, 'Archivados')])
  );
  pinned('L12. archived tab, empty: «No hay templates archivados» (L-6)', () =>
    story(listaScenario({ archived: [] }), [(root) => clickText(root, 'Archivados')])
  );
  pinned('L13. delete a draft, answered «no»: the question, nothing sent (L-9)', () => {
    stubConfirm([false]);
    return story(listaScenario(), [(root) => clickAction(root, T_DRAFT.name, 'Eliminar')]);
  });
  pinned('L14. delete a draft, answered «yes»: DELETE, toast, row gone (L-9)', () => {
    stubConfirm([true]);
    return story(listaScenario(), [(root) => clickAction(root, T_DRAFT.name, 'Eliminar')]);
  });
  pinned('L15. archive, answered «no»: the question, nothing sent (L-10)', () => {
    stubConfirm([false]);
    return story(listaScenario(), [(root) => clickAction(root, T_PUB.name, 'Archivar')]);
  });
  pinned('L16. archive, answered «yes»: POST archive, toast, row gone (L-10)', () => {
    stubConfirm([true]);
    return story(listaScenario(), [(root) => clickAction(root, T_PUB.name, 'Archivar')]);
  });
  pinned('L17. delete an archived template with data: the pop-up with counts, «Cancelar» (L-11)', () =>
    story(listaScenario(), [
      (root) => clickText(root, 'Archivados'),
      (root) => clickAction(root, T_OLD.name, 'Eliminar'),
      (root) => clickText(root, 'Cancelar'),
    ])
  );
  pinned('L18. delete an archived template with data: «Eliminando...» while it runs (L-11)', () =>
    story(listaScenario({ fetch: (key) => (key.endsWith('?confirm=true') ? 'pending' : undefined) }), [
      (root) => clickText(root, 'Archivados'),
      (root) => clickAction(root, T_OLD.name, 'Eliminar'),
      (root) => clickText(root, 'Eliminar Permanentemente'),
    ])
  );
  pinned('L18b. delete an archived template with data, confirmed: DELETE ?confirm=true, toast, gone (L-11)', () =>
    story(listaScenario(), [
      (root) => clickText(root, 'Archivados'),
      (root) => clickAction(root, T_OLD.name, 'Eliminar'),
      (root) => clickText(root, 'Eliminar Permanentemente'),
    ])
  );
  pinned('L19. delete an archived template without data: deleted at once (L-11)', () =>
    story(listaScenario({ deleteProbe: { body: { success: true } } }), [
      (root) => clickText(root, 'Archivados'),
      (root) => clickAction(root, T_OLD.name, 'Eliminar'),
    ])
  );
  pinned('L20. restore an archived template', () =>
    story(listaScenario(), [(root) => clickText(root, 'Archivados'), (root) => clickAction(root, T_OLD.name, 'Restaurar')])
  );
  pinned('L21. duplicate: the pop-up with the grade select, «Cancelar» (L-12)', () =>
    story(listaScenario(), [
      (root) => clickAction(root, T_PUB.name, 'Duplicar'),
      (root) => clickText(root, 'Cancelar'),
    ])
  );
  pinned('L22. duplicate: name emptied (disabled), grade changed, «Duplicar Template»: POST and push (L-12)', () =>
    story(listaScenario(), [
      (root) => clickAction(root, T_DRAFT.name, 'Duplicar'),
      async (root) => {
        fireEvent.change(root.querySelector('#duplicate-name')!, { target: { value: '  ' } });
        await flush();
      },
      async (root) => {
        fireEvent.change(root.querySelector('#duplicate-name')!, { target: { value: 'Copia inventada' } });
        fireEvent.change(root.querySelector('#duplicate-grade')!, { target: { value: '901' } });
        await flush();
      },
      (root) => clickText(root, 'Duplicar Template'),
    ])
  );
  pinned('L23. duplicate a school-level vía: the note, no grade; «Duplicando...» (L-12)', () =>
    story(listaScenario({ fetch: (key) => (key.endsWith('/duplicate') ? 'pending' : undefined) }), [
      (root) => clickAction(root, T_LID.name, 'Duplicar'),
      (root) => clickText(root, 'Duplicar Template'),
    ])
  );
  pinned('L24. the templates fail: toast', () =>
    stage(listaScenario({ templates: { status: 500, body: { error: 'Error inventado' } } }))
  );
  pinned('L25. the page component’s hooks, in order (today’s 24)', async () => {
    reset(listaScenario());
    const view = render(<AssessmentBuilderIndex />);
    await settle();
    const signature = hookSignature(view.container, AssessmentBuilderIndex).split('\n').slice(1, 1 + TODAYS_HOOKS);
    return [signature.join('\n')];
  });
  digestsFileHolds(26);
});
