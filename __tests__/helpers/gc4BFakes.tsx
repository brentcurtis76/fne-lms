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
