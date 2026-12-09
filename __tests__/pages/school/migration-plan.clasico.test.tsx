// @vitest-environment jsdom
/**
 * Release GC3, part B (redesign, Gestor de Cambio): today's «Plan de Migración»
 * (`pages/school/migration-plan/index.tsx`) pinned BEFORE the new view and the kept history are added
 * (gc3.md Part 3).
 *
 * Each case renders the page's default export with no look provider (today's look) and everything outside the
 * page faked (`__tests__/helpers/gc3bFakes.tsx`): the frame, today's header, the charts and the two school pieces
 * are markers that print the props the page gives them; the history piece also writes down each of its mounts.
 * One digest (`__tests__/helpers/pin.ts`) keeps the rendered markup and the ordered log of what the page asked for,
 * per stage. After the change the digests may differ ONLY by the kept host and slot elements around the history
 * (gc3.md Part 3; the report shows both texts side by side).
 *
 * To see a case's text set GC3B_PLAN_CLASICO_SHOW to its name (or `all`), with GC3B_PLAN_CLASICO_OUT naming a
 * scratch folder. To accept a change ON PURPOSE set GC3B_PLAN_CLASICO_ACCEPT. Every account, school and grade is
 * invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { fakeFetch, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import {
  ADMIN,
  CONSULTOR,
  DOCENTE,
  OTHER_SCHOOL_ID,
  SCHOOL_ID,
  YEAR5_GI_ENTRIES,
  planScenario,
} from '../../helpers/gc3bPlanFixtures';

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
vi.mock('@/components/school/CompletionStatusBadge', async () => {
  const f = await import('../../helpers/gc3bFakes');
  return { default: (props: any) => <div data-marker="CompletionStatusBadge" data-props={f.describeProps(props)} /> };
});
vi.mock('recharts', async () => {
  const f = await import('../../helpers/gc3bFakes');
  const marker = (name: string) =>
    function Marker(props: any) {
      return (
        <div data-marker={`recharts.${name}`} data-props={f.describeProps(props)}>
          {props.children}
        </div>
      );
    };
  return { PieChart: marker('PieChart'), Pie: marker('Pie'), Cell: marker('Cell'), ResponsiveContainer: marker('ResponsiveContainer') };
});

import MigrationPlanPage from '@/pages/school/migration-plan/index';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'migration-plan.clasico.digests.json'), 'GC3B_PLAN_CLASICO');

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    // jsdom has both.
  }
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Step = () => void | Promise<void>;

async function stages(scenario: Scenario, steps: Step[] = []): Promise<string[]> {
  reset(scenario);
  const view = render(<MigrationPlanPage />);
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

const click = (el: Element) => fireEvent.click(el);
const cellTitled = (title: string, index = 0) => screen.getAllByTitle(title)[index];

describe('«Plan de Migración» today (pinned before GC3)', () => {
  pinned('P1. no session: sent to /login', () => stages(planScenario({ session: null })));
  pinned('P2. getSession pending: «Cargando...» (PM-1)', () => stages(planScenario({ session: 'pending' })));
  pinned('P3. no roles: «Acceso Denegado» (PM-2)', () => stages(planScenario({ roles: [] })));
  pinned('P4. a docente: «Acceso Denegado» (PM-2)', () => stages(planScenario({ roles: DOCENTE })));
  pinned('P5. an admin without a school: the picker; a school chosen (PM-3)', () =>
    stages(planScenario({ roles: ADMIN }), [() => click(screen.getByText('Colegio Ficticio del Plan'))])
  );
  pinned('P6. an admin without a school and no schools: «Sin Escuela Asignada» (PM-4)', () =>
    stages(planScenario({ roles: ADMIN, schools: { body: { schools: [] } } }))
  );
  pinned('P7. a directivo: the main page, a saved plan, year 2 current, the completion badge (PM-5, PM-6, PM-8, PM-9, PM-10)', () =>
    stages(planScenario())
  );
  pinned('P8. a directivo changes a cell and the GI percentages, then saves (PM-6, PM-9)', () =>
    stages(planScenario(), [
      () => click(cellTitled('Clic para cambiar a GT', 0)),
      () => {
        fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '40' } });
      },
      () => {
        fireEvent.change(screen.getAllByRole('spinbutton')[1], { target: { value: '150' } });
      },
      () => click(screen.getByTestId('migration-plan-save')),
    ])
  );
  pinned('P9. the save answers a warning: today’s toast with its icon', () =>
    stages(planScenario({ put: { body: { entries: [], warning: 'Aviso inventado del servidor' } } }), [
      () => click(cellTitled('Clic para cambiar a GI', 0)),
      () => click(screen.getByTestId('migration-plan-save')),
    ])
  );
  pinned('P10. the save fails: today’s toast, the changes kept', () =>
    stages(planScenario({ put: { status: 500, body: { error: 'Error inventado al guardar' } } }), [
      () => click(cellTitled('Clic para cambiar a GI', 0)),
      () => click(screen.getByTestId('migration-plan-save')),
    ])
  );
  pinned('P11. a consultor with ?school_id: read-only cells, no save (PM-8, PM-9)', () =>
    stages(planScenario({ roles: CONSULTOR, query: { school_id: String(SCHOOL_ID) } }), [
      () => click(cellTitled('Solo lectura', 3)),
    ])
  );
  pinned('P12. a plan never saved: «Plan sin guardar…», save enabled (PM-9)', () => stages(planScenario({ entries: [] })));
  pinned('P13. year 5 with a GI grade: «Advertencia» (PM-7)', () => stages(planScenario({ entries: YEAR5_GI_ENTRIES })));
  pinned('P14. the plan is refused (403): «Acceso Denegado» and today’s toast (PM-2)', () =>
    stages(planScenario({ plan: { status: 403, body: { error: 'Sin acceso inventado' } } }))
  );
  pinned('P15. the plan read throws: «Acceso Denegado» (PM-2)', () => stages(planScenario({ plan: 'throw' })));
  pinned('P16. an admin with ?school_id: «Volver a Selección de Escuelas» (the moved handler)', () =>
    stages(planScenario({ roles: ADMIN, query: { school_id: String(OTHER_SCHOOL_ID) } }), [
      () => click(screen.getByText('Volver a Selección de Escuelas')),
    ])
  );
  pinned('P17. no grades: no projection, no history (PM-6, PM-10)', () => stages(planScenario({ grades: [] })));
  pinned('P18. the completion status fails: no badge; no current year', () =>
    stages(planScenario({ completion: { status: 500, body: {} }, transformationYear: null }))
  );
  digestsFileHolds(18);
});
