/**
 * Release GC4, part B (redesign, Gestor de Cambio): the invented data and small steps the four tests of the
 * «Calibración» (expectations) page (`pages/admin/assessment-builder/[templateId]/expectations.tsx`) share.
 * The fakes themselves (router, Supabase, fetch, toasts, frame, header, link) are release 3's
 * `__tests__/helpers/gc3bFakes.tsx`, used as they are; this file only builds scenarios for them.
 *
 * Every person, template, module, indicator and address here is invented.
 */
import { act, fireEvent } from '@testing-library/react';
import type { Answer, Row, Scenario } from './gc3bFakes';

/** One step of a story: something done on the page. */
export type Step = (root: HTMLElement) => Promise<void>;

export const ADMIN_ID = 'admin-inventado-gc4b';
export const TEMPLATE_ID = 'tpl-expectativas-inventado';

export const IND = {
  prof: 'ind-prof-inventado',
  cob: 'ind-cob-inventado',
  frec: 'ind-frec-inventado',
  tras: 'ind-tras-inventado',
  det: 'ind-det-inventado',
  prof2: 'ind-prof2-inventado',
};

const empty = () => ({
  year1: null, year1Unit: null, year2: null, year2Unit: null, year3: null, year3Unit: null,
  year4: null, year4Unit: null, year5: null, year5Unit: null, tolerance: 1,
});

/** The frequency rules of the invented frequency indicator: 0 to 6, in steps of 2. */
export const FREC_RULES = { min: 0, max: 6, step: 2, unit: 'semana', allowed_units: ['semana', 'mes'] };

interface BodyOpts {
  status?: string;
  dual?: boolean;
  noModules?: boolean;
  /** Frequency rules on the frequency indicator (none: no range check). */
  frecRules?: unknown;
  /** A stored frequency count the rules refuse (year 2, GT). */
  storedOutOfRange?: boolean;
  /** Saved weights for year 2. */
  savedYear2?: boolean;
}

/** The body of GET …/expectations for these options. */
export function expectationsBody(opts: BodyOpts = {}) {
  const dual = opts.dual ?? true;
  const gi = (values: Record<string, unknown> = {}) => (dual ? { ...empty(), ...values } : null);
  const indicators = [
    {
      indicatorId: IND.prof,
      indicatorCode: 'P-01',
      indicatorName: 'Profundidad inventada',
      indicatorCategory: 'profundidad',
      levelDescriptors: {
        level0: 'Nada inventado',
        level1: 'Poco inventado',
        level2: 'Algo inventado',
        level3: 'Bastante inventado',
        level4: 'Todo inventado',
      },
      expectationsGT: { ...empty(), year1: 1, year2: 2, year3: 3, tolerance: 1 },
      expectationsGI: gi({ year1: 0, year2: 1, tolerance: 2 }),
    },
    {
      indicatorId: IND.cob,
      indicatorCode: 'C-01',
      indicatorName: 'Cobertura inventada',
      indicatorCategory: 'cobertura',
      expectationsGT: { ...empty(), year1: 1 },
      expectationsGI: gi(),
    },
    {
      indicatorId: IND.frec,
      indicatorName: 'Frecuencia inventada',
      indicatorCategory: 'frecuencia',
      frequencyUnitOptions: ['semana', 'mes'],
      frequencyConfig: opts.frecRules,
      expectationsGT: { ...empty(), year1: 2, year1Unit: 'mes', ...(opts.storedOutOfRange ? { year2: 5, year2Unit: 'semana' } : {}) },
      expectationsGI: gi(),
    },
    {
      indicatorId: IND.tras,
      indicatorCode: 'T-01',
      indicatorName: 'Traspaso inventado',
      indicatorCategory: 'traspaso',
      expectationsGT: empty(),
      expectationsGI: gi({ year4: 1 }),
    },
    {
      indicatorId: IND.det,
      indicatorCode: 'D-01',
      indicatorName: 'Detalle inventado',
      indicatorCategory: 'detalle',
      expectationsGT: { ...empty(), year5: 1 },
      expectationsGI: gi({ year5: 1 }),
    },
  ];
  const second = [
    {
      indicatorId: IND.prof2,
      indicatorCode: 'P-02',
      indicatorName: 'Segunda profundidad inventada',
      indicatorCategory: 'profundidad',
      expectationsGT: empty(),
      expectationsGI: gi(),
    },
  ];
  const modules = opts.noModules
    ? []
    : [
        { moduleId: 'mod-a', moduleName: 'Práctica inventada A', moduleOrder: 1, indicators },
        { moduleId: 'mod-b', moduleName: 'Práctica inventada B', moduleOrder: 2, indicators: second },
      ];
  const objectives = opts.noModules
    ? []
    : [
        {
          objectiveId: 'obj-1',
          objectiveName: 'Proceso inventado uno',
          objectiveWeight: 2,
          modules: [
            {
              moduleId: 'mod-a',
              moduleName: 'Práctica inventada A',
              moduleWeight: 1,
              indicators: indicators.map((i) => ({ ...i, indicatorWeight: 1 })),
            },
            {
              moduleId: 'mod-b',
              moduleName: 'Práctica inventada B',
              moduleWeight: 3,
              indicators: second.map((i) => ({ ...i, indicatorWeight: 1 })),
            },
          ],
        },
        { objectiveId: 'obj-2', objectiveName: 'Proceso inventado dos', objectiveWeight: 1, modules: [] },
      ];
  return {
    template: {
      id: TEMPLATE_ID,
      name: 'EVA_Inventado_2026_V1',
      area: 'evaluacion',
      status: opts.status ?? 'draft',
      version: '1.0',
      gradeId: 902,
      grade: { name: 'Primero Inventado' },
      isAlwaysGT: !dual,
      requiresDualExpectations: dual,
    },
    modules,
    objectives,
    yearWeights: opts.savedYear2
      ? { 2: { objectives: [{ id: 'obj-1', weight: 40 }, { id: 'obj-2', weight: 60 }], modules: [], indicators: [] } }
      : {},
  };
}

export function session(id = ADMIN_ID) {
  return { user: { id }, access_token: 'synthetic-token-gc4b' };
}

const API = `/api/admin/assessment-builder/templates/${TEMPLATE_ID}/expectations`;

/** The expectations page: the GET, and the answer of each PUT. */
export function expectativasScenario(
  opts: BodyOpts & {
    session?: any | null | 'pending';
    roles?: string[];
    get?: Answer;
    put?: Answer;
  } = {}
): Scenario {
  const roles = opts.roles ?? ['admin'];
  return {
    session: opts.session === undefined ? session() : opts.session,
    pathname: '/admin/assessment-builder/[templateId]/expectations',
    query: { templateId: TEMPLATE_ID },
    table: (table: string): Row => {
      if (table === 'profiles') return { data: { avatar_url: null } };
      if (table === 'user_roles') return { data: roles.map((role_type) => ({ role_type })) };
      return { data: null };
    },
    fetch: (key) => {
      if (key === `GET ${API}`) return opts.get ?? { body: expectationsBody(opts) };
      if (key === `PUT ${API}`) return opts.put ?? { body: { success: true } };
      return { status: 404, body: {} };
    },
  };
}

/** Lets every pending promise and effect run. */
export async function flush(rounds = 6) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

type Root = ParentNode;

/** Clicks the button or link whose whole text is `text` (the first one, or the `nth`). */
export async function clickText(root: Root, text: string, nth = 0) {
  const all = Array.from(root.querySelectorAll('button, a')).filter((el) => el.textContent?.trim() === text);
  const el = all[nth];
  if (!el) throw new Error(`No button «${text}» (#${nth})`);
  fireEvent.click(el);
  await flush();
}

/** Clicks the element this selector finds. */
export async function clickOn(root: Root, selector: string) {
  const el = root.querySelector(selector);
  if (!el) throw new Error(`Nothing at ${selector}`);
  fireEvent.click(el);
  await flush();
}

/** Clicks the element whose `aria-label` is `label`. */
export async function clickLabel(root: Root, label: string) {
  await clickOn(root, `[aria-label="${label}"]`);
}

/** Types `value` into the element this selector finds. */
export async function typeInto(root: Root, selector: string, value: string) {
  const el = root.querySelector(selector);
  if (!el) throw new Error(`Nothing at ${selector}`);
  fireEvent.change(el, { target: { value } });
  await flush();
}

/** Ticks or unticks the checkbox this selector finds. */
export async function tick(root: Root, selector: string) {
  const el = root.querySelector(selector) as HTMLInputElement | null;
  if (!el) throw new Error(`Nothing at ${selector}`);
  fireEvent.click(el);
  await flush();
}

/** The id of a frequency cell (as the page builds it). */
export const freqId = (indicatorId: string, gen: 'GT' | 'GI', year: number) => `freq-${indicatorId}-${gen}-year${year}`;

/** Clicks the first button whose text holds `text` (a weight row holds its name, its input and «%»). */
export async function clickHolding(root: Root, text: string, nth = 0) {
  const el = Array.from(root.querySelectorAll('button')).filter((b) => b.textContent?.includes(text))[nth];
  if (!el) throw new Error(`No button holding «${text}» (#${nth})`);
  fireEvent.click(el);
  await flush();
}

// ── The stories the pin (classic) and the same-requests test share ──
// Each step finds what it works on by today's ids, test ids, `aria-label`s, words or order of cells, all of which
// the new view keeps, so the same story runs in both looks.

/** The n-th checkbox of the matrix. */
export const checkbox = (n: number): Step => async (root) => {
  const all = Array.from(root.querySelectorAll('input[type="checkbox"]'));
  const box = all[n] as HTMLElement | undefined;
  if (!box) throw new Error(`No checkbox #${n}`);
  box.setAttribute('data-pick', 'yes');
  await tick(root, '[data-pick="yes"]');
  box.removeAttribute('data-pick');
};

/** The n-th level select (0-4) of the matrix. */
export const levelSelect = (n: number, value: string): Step => async (root) => {
  const all = Array.from(root.querySelectorAll('select')).filter((s) => s.querySelector('option[value="4"]'));
  const el = all[n] as HTMLElement | undefined;
  if (!el) throw new Error(`No level select #${n}`);
  el.setAttribute('data-pick', 'yes');
  await typeInto(root, '[data-pick="yes"]', value);
  el.removeAttribute('data-pick');
};

/** The n-th tolerance select (0-2) of the matrix. */
export const toleranceSelect = (n: number, value: string): Step => async (root) => {
  const all = Array.from(root.querySelectorAll('select')).filter(
    (s) => s.querySelector('option[value="2"]') && !s.querySelector('option[value="3"]')
  );
  const el = all[n] as HTMLElement | undefined;
  if (!el) throw new Error(`No tolerance select #${n}`);
  el.setAttribute('data-pick', 'yes');
  await typeInto(root, '[data-pick="yes"]', value);
  el.removeAttribute('data-pick');
};

export const typeFreq = (gen: 'GT' | 'GI', year: number, value: string): Step => (root) =>
  typeInto(root, `#${freqId(IND.frec, gen, year)}`, value);
export const freqUnit = (gen: 'GT' | 'GI', year: number, value: string): Step => (root) =>
  typeInto(root, `[data-testid="${freqId(IND.frec, gen, year)}-unit"]`, value);
export const text = (t: string, nth = 0): Step => (root) => clickText(root, t, nth);
export const holding = (t: string): Step => (root) => clickHolding(root, t);
export const label = (l: string): Step => (root) => clickLabel(root, l);
export const weight = (name: string, year: number, value: string): Step => (root) =>
  typeInto(root, `[aria-label="Peso de ${name} (%) Año ${year}"]`, value);
export const tab = (year: number): Step => (root) => clickOn(root, `#year-tab-${year}`);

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

