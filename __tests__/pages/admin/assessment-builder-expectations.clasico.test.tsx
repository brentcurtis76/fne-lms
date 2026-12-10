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
import {
  FREC_RULES,
  IND,
  clickLabel,
  clickHolding,
  clickOn,
  clickText,
  expectativasScenario,
  freqId,
  tick,
  typeInto,
} from '../../helpers/gc4BFakes';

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

type Step = (root: HTMLElement) => Promise<void>;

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

/** The n-th checkbox of the matrix. */
const checkbox = (n: number): Step => async (root) => {
  const all = Array.from(root.querySelectorAll('input[type="checkbox"]'));
  const box = all[n] as HTMLElement | undefined;
  if (!box) throw new Error(`No checkbox #${n}`);
  box.setAttribute('data-pick', 'yes');
  await tick(root, '[data-pick="yes"]');
  box.removeAttribute('data-pick');
};

/** The n-th level select (0-4) of the matrix. */
const levelSelect = (n: number, value: string): Step => async (root) => {
  const all = Array.from(root.querySelectorAll('select')).filter((s) => s.querySelector('option[value="4"]'));
  const el = all[n] as HTMLElement | undefined;
  if (!el) throw new Error(`No level select #${n}`);
  el.setAttribute('data-pick', 'yes');
  await typeInto(root, '[data-pick="yes"]', value);
  el.removeAttribute('data-pick');
};

/** The n-th tolerance select (0-2) of the matrix. */
const toleranceSelect = (n: number, value: string): Step => async (root) => {
  const all = Array.from(root.querySelectorAll('select')).filter(
    (s) => s.querySelector('option[value="2"]') && !s.querySelector('option[value="3"]')
  );
  const el = all[n] as HTMLElement | undefined;
  if (!el) throw new Error(`No tolerance select #${n}`);
  el.setAttribute('data-pick', 'yes');
  await typeInto(root, '[data-pick="yes"]', value);
  el.removeAttribute('data-pick');
};

const typeFreq = (gen: 'GT' | 'GI', year: number, value: string): Step => (root) =>
  typeInto(root, `#${freqId(IND.frec, gen, year)}`, value);
const freqUnit = (gen: 'GT' | 'GI', year: number, value: string): Step => (root) =>
  typeInto(root, `[data-testid="${freqId(IND.frec, gen, year)}-unit"]`, value);
const text = (t: string, nth = 0): Step => (root) => clickText(root, t, nth);
const holding = (t: string): Step => (root) => clickHolding(root, t);
const label = (l: string): Step => (root) => clickLabel(root, l);
const weight = (name: string, year: number, value: string): Step => (root) =>
  typeInto(root, `[aria-label="Peso de ${name} (%) Año ${year}"]`, value);
const tab = (year: number): Step => (root) => clickOn(root, `#year-tab-${year}`);

export const CASES: Array<[string, () => Scenario, Step[]]> = [
  ['X1. no session: sent to /login', () => expectativasScenario({ session: null }), []],
  ['X2. getSession pending: «Cargando...» (X-1)', () => expectativasScenario({ session: 'pending' }), []],
  ['X3. the GET pending: «Cargando...» (X-1)', () => expectativasScenario({ get: 'pending' }), []],
  ['X4. neither admin nor consultor: «No tienes permiso…» (X-2)', () => expectativasScenario({ roles: ['docente'] }), []],
  [
    'X5. the GET fails: toast, back to the list, «Template no encontrado» (X-3)',
    () => expectativasScenario({ get: { status: 404, body: { error: 'Template inventado no existe' } } }),
    [],
  ],
  ['X6. admin, draft, dual: header, dual notice, weights, matrix, legend (X-4, X-5, X-6, X-8)', () => expectativasScenario(), []],
  ['X7. consultor: read-only line, everything disabled (X-4, X-8)', () => expectativasScenario({ roles: ['consultor'] }), []],
  ['X8. admin, published: «Solo lectura (publicado)» (X-4, X-8)', () => expectativasScenario({ status: 'published' }), []],
  ['X9. always GT: no dual notice, one row per indicator, no GT/GI legend (X-5, X-8)', () => expectativasScenario({ dual: false }), []],
  ['X10. no modules: «Sin indicadores», no weights, no legend (X-6, X-9)', () => expectativasScenario({ noModules: true }), []],
  [
    'X11. the weights box closed and opened again; descriptors opened and closed (X-6, X-8)',
    () => expectativasScenario(),
    [
      label('Cerrar distribución de pesos'),
      label('Abrir distribución de pesos'),
      text('Distribución de Pesos'),
      text('Distribución de Pesos'),
      label('Ver descriptores de nivel para Profundidad inventada'),
      label('Ver descriptores de nivel para Profundidad inventada'),
    ],
  ],
  [
    'X12. the weight tree: open a process and a practice, edit weights (totals not 100, refused), even them, save the year (X-6)',
    () => expectativasScenario({ savedYear2: true }),
    [
      holding('Proceso inventado uno'),
      text('Distribuir equitativamente', 0),
      weight('Proceso inventado uno', 1, '70'),
      weight('Práctica inventada A', 1, '10'),
      holding('Práctica inventada A'),
      weight('Cobertura inventada', 1, '50'),
      text('Guardar Año 1'),
      text('Distribuir equitativamente', 2),
      text('Distribuir equitativamente', 1),
      weight('Proceso inventado uno', 1, '50'),
      text('Guardar Año 1'),
    ],
  ],
  [
    'X13. the year tabs, the copy menu and copying a year (X-6)',
    () => expectativasScenario({ savedYear2: true }),
    [tab(2), tab(3), text('Copiar de...'), text('Copiar de...'), text('Copiar de...'), text('Año 2', 1), tab(1)],
  ],
  [
    'X14. saving a year: refused by the sum, then the server’s words (X-6)',
    () => expectativasScenario({ put: { status: 500, body: { error: 'Error inventado de pesos' } } }),
    [tab(4), weight('Proceso inventado dos', 4, '30'), text('Guardar Año 4'), weight('Proceso inventado dos', 4, '33'), text('Guardar Año 4')],
  ],
  [
    'X15. edits in every kind of cell, the dirty bar, saved from the header (X-8, X-10)',
    () => expectativasScenario(),
    [
      levelSelect(0, '4'),
      levelSelect(5, '2'),
      checkbox(0),
      checkbox(3),
      typeFreq('GT', 3, '4'),
      freqUnit('GT', 3, 'mes'),
      typeFreq('GI', 1, '0'),
      toleranceSelect(0, '0'),
      toleranceSelect(1, '1'),
      text('Guardar Cambios'),
    ],
  ],
  [
    'X16. a whole-number check fails: the count error, the focus, the bar’s save (X-7, X-10)',
    () => expectativasScenario(),
    [typeFreq('GT', 2, '1.5'), text('Guardar'), typeFreq('GT', 2, ''), typeFreq('GI', 2, 'x'), text('Guardar Cambios')],
  ],
  [
    'X17. frequency rules: a stored count out of range, then a typed one, blocked (X-7)',
    () => expectativasScenario({ frecRules: FREC_RULES, storedOutOfRange: true }),
    [text('Guardar Cambios'), typeFreq('GT', 3, '3'), text('Guardar Cambios'), typeFreq('GT', 3, '4'), text('Guardar Cambios')],
  ],
  [
    'X18. the PUT fails: toast with the server’s details (X-10)',
    () => expectativasScenario({ put: { status: 400, body: { error: 'Validación inventada', details: ['uno', 'dos'] } } }),
    [checkbox(1), text('Guardar')],
  ],
  [
    'X19. the PUT pending: «Guardando...» in the header and the bar (X-4, X-10)',
    () => expectativasScenario({ put: 'pending' }),
    [checkbox(1), text('Guardar Cambios')],
  ],
];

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
