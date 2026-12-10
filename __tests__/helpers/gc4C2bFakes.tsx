/**
 * Release GC4, part C2b (redesign, Gestor de Cambio): the invented data and the stories the four page tests of
 * the template editor (`pages/admin/assessment-builder/[templateId]/index.tsx`) share. The fakes themselves
 * (router, Supabase, fetch, toasts, frame, header, link) are release 3's `__tests__/helpers/gc3bFakes.tsx`, used
 * as they are; this file only builds scenarios for them and the steps a story takes.
 *
 * The steps look for what they work on in the whole document (the kit's pop-ups are drawn in a portal at the end
 * of `<body>`), by today's ids, test ids, `aria-label`s, `title`s and words, all of which the new view keeps, so
 * the same story runs in both looks.
 *
 * Every person, address, template, objective, module and indicator here is invented.
 */
import { act, fireEvent } from '@testing-library/react';
import type { Answer, Row, Scenario } from './gc3bFakes';

/** One step of a story: something done on the page. */
export type Step = (root: HTMLElement) => Promise<void>;

export const ADMIN_ID = 'admin-inventado-gc4c2b';
export const TEMPLATE_ID = 'tpl-editor-inventado-c2b';
const API = `/api/admin/assessment-builder/templates/${TEMPLATE_ID}`;

const STAMP = '2026-03-04T12:00:00Z';

function plantilla(over: Record<string, unknown> = {}) {
  return {
    id: TEMPLATE_ID,
    area: 'evaluacion',
    version: '2',
    name: 'Registro inventado C2b',
    description: 'Descripción inventada del registro',
    status: 'draft',
    grade_id: 903,
    scoring_config: {},
    created_at: STAMP,
    updated_at: STAMP,
    is_archived: false,
    ...over,
  };
}

const OBJETIVOS = [
  { id: 'obj-1', template_id: TEMPLATE_ID, name: 'Objetivo inventado uno', description: 'Un objetivo inventado', display_order: 1, weight: 1, created_at: STAMP, updated_at: STAMP },
  { id: 'obj-2', template_id: TEMPLATE_ID, name: 'Objetivo inventado dos', display_order: 2, weight: 1, created_at: STAMP, updated_at: STAMP },
];

function modulos(indicatorCount: number) {
  return [
    {
      id: 'mod-1', template_id: TEMPLATE_ID, objective_id: 'obj-1', name: 'Práctica inventada uno',
      description: 'Una práctica inventada', instructions: 'Instrucciones inventadas', display_order: 1, weight: 1,
      created_at: STAMP, updated_at: STAMP, indicator_count: indicatorCount,
    },
    {
      id: 'mod-2', template_id: TEMPLATE_ID, objective_id: 'obj-1', name: 'Práctica inventada dos',
      display_order: 2, weight: 1, created_at: STAMP, updated_at: STAMP, indicator_count: 0,
    },
  ];
}

function indicador(over: Record<string, unknown>) {
  return {
    moduleId: 'mod-1', code: undefined, description: undefined, frequencyConfig: undefined, frequencyUnitOptions: undefined,
    level0Descriptor: undefined, level1Descriptor: undefined, level2Descriptor: undefined, level3Descriptor: undefined,
    level4Descriptor: undefined, detalleOptions: undefined, evaluationGuidance: undefined, weight: 1,
    visibilityCondition: null, createdAt: STAMP, updatedAt: STAMP,
    ...over,
  };
}

export const INDICADORES = [
  indicador({ id: 'ind-cob', code: 'EVA1.1.1', name: 'Cobertura inventada', category: 'cobertura', displayOrder: 1 }),
  indicador({
    id: 'ind-frec', code: 'EVA1.1.2', name: 'Frecuencia inventada', category: 'frecuencia', displayOrder: 2,
    frequencyConfig: { unit: 'semana', min: 0, max: 6, step: 1, allowed_units: ['semana', 'mes'] },
    frequencyUnitOptions: ['semana', 'mes'],
  }),
  indicador({
    id: 'ind-prof', code: 'EVA1.1.3', name: 'Profundidad inventada', category: 'profundidad', displayOrder: 3,
    description: 'Qué mira la profundidad inventada', evaluationGuidance: 'Una guía inventada',
    level0Descriptor: 'Nada inventado', level1Descriptor: 'Poco inventado', level2Descriptor: 'Algo inventado',
    level3Descriptor: 'Bastante inventado', level4Descriptor: 'Todo inventado',
  }),
  indicador({ id: 'ind-tras', name: 'Traspaso inventado', category: 'traspaso', displayOrder: 4 }),
  indicador({ id: 'ind-det', name: 'Detalle inventado', category: 'detalle', displayOrder: 5, detalleOptions: ['Opción uno', 'Opción dos'] }),
];

export const DEMO_USERS = [
  { id: 'da-1', user_id: 'user-demo-1', email: 'demo.uno@ejemplo.invalid', full_name: 'Demo Inventada Uno', granted_at: STAMP },
];
export const SEARCH_USERS = [
  { id: 'user-demo-1', email: 'demo.uno@ejemplo.invalid', full_name: 'Demo Inventada Uno' },
  { id: 'user-demo-2', email: 'demo.dos@ejemplo.invalid', full_name: 'Demo Inventada Dos' },
  { id: 'user-demo-3', email: 'demo.tres@ejemplo.invalid', full_name: '' },
];

export interface EditorOpts {
  session?: any | null | 'pending';
  roles?: string[];
  status?: 'draft' | 'published';
  archived?: boolean;
  usage?: boolean;
  /** No objectives and no modules: the empty tree. */
  empty?: boolean;
  /** The modules carry no indicators (publish refused). */
  noIndicators?: boolean;
  /** The answer of the template GET (default: the template). */
  get?: Answer;
  /** The answer of the delivery preview. */
  preview?: Answer;
  /** The answer of the versions GET. */
  versions?: Answer;
  /** The answer of the DELETE probe (no `?confirm=true`). */
  deleteProbe?: Answer;
  /** The answer of every write (PUT/POST/DELETE) not named above. */
  write?: Answer;
}

export function session(id = ADMIN_ID) {
  return { user: { id }, access_token: 'synthetic-token-gc4c2b' };
}

/** The editor page: its reads and the answer of each write. After a restore the template reads as live again. */
export function editorScenario(opts: EditorOpts = {}): Scenario {
  const roles = opts.roles ?? ['admin'];
  const live = { restored: false };
  const templateBody = () => ({
    template: plantilla({
      status: opts.status ?? 'draft',
      is_archived: live.restored ? false : opts.archived ?? false,
    }),
    ...(opts.usage ? { usageStats: { instanceCount: 4, responseCount: 7, hasResponses: true } } : {}),
  });
  return {
    session: opts.session === undefined ? session() : opts.session,
    pathname: '/admin/assessment-builder/[templateId]',
    query: { templateId: TEMPLATE_ID },
    table: (table: string): Row => {
      if (table === 'profiles') return { data: { avatar_url: null } };
      if (table === 'user_roles') return { data: roles.map((role_type) => ({ role_type })) };
      return { data: null };
    },
    fetch: (key, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body as string) : {};
      switch (key) {
        case `GET ${API}`:
          return opts.get ?? { body: templateBody() };
        case `GET ${API}/objectives`:
          return { body: { objectives: opts.empty ? [] : OBJETIVOS } };
        case `GET ${API}/modules`:
          return { body: { modules: opts.empty ? [] : modulos(opts.noIndicators ? 0 : INDICADORES.length) } };
        case `GET ${API}/modules/mod-1/indicators`:
          return { body: { indicators: opts.noIndicators ? [] : INDICADORES } };
        case `GET ${API}/modules/mod-2/indicators`:
          return { body: { indicators: [] } };
        case `GET ${API}/delivery-preview`:
          return opts.preview ?? { body: { target: 'course_docente', courses: 3, schools: 1 } };
        case `GET ${API}/versions`:
          return (
            opts.versions ?? {
              body: {
                versions: [
                  { id: 'ver-2', version: '2', createdAt: STAMP, stats: { objectives: 2, modules: 2, indicators: 5 } },
                  { id: 'ver-1', version: '1', createdAt: '2026-01-04T12:00:00Z', stats: { objectives: 0, modules: 1, indicators: 1 } },
                ],
              },
            }
          );
        case `GET ${API}/demo-access`:
          return { body: { demo_access: DEMO_USERS } };
        case `DELETE ${API}`:
          return opts.deleteProbe ?? { body: { success: true } };
        case `POST ${API}/archive?action=restore`:
          live.restored = true;
          return opts.write ?? { body: { success: true } };
        case `PUT ${API}`:
          return opts.write ?? { body: { template: plantilla({ name: body.name, description: body.description }) } };
        case `POST ${API}/objectives`:
          return opts.write ?? { body: { objective: { ...OBJETIVOS[1], id: 'obj-nuevo', name: body.name, description: body.description } } };
        case `PUT ${API}/objectives/obj-1`:
          return opts.write ?? { body: { objective: { ...OBJETIVOS[0], name: body.name, description: body.description } } };
        case `POST ${API}/modules`:
          return opts.write ?? { body: { module: { ...modulos(0)[1], id: 'mod-nuevo', name: body.name, objective_id: body.objective_id } } };
        case `PUT ${API}/modules/mod-1`:
          return opts.write ?? { body: { module: { ...modulos(5)[0], name: body.name } } };
        case `POST ${API}/modules/mod-1/indicators`:
          return opts.write ?? { body: { indicator: indicador({ ...body, id: 'ind-nuevo', displayOrder: 6 }) } };
        case `PUT ${API}/modules/mod-1/indicators/ind-prof`:
          return opts.write ?? { body: { indicator: { ...INDICADORES[2], ...body }, expectationWarnings: ['Año 2 inventado'] } };
        case `POST ${API}/publish`:
          return opts.write ?? { body: { template: { version: '3' }, message: 'Template publicado (inventado)' } };
        case `POST ${API}/duplicate`:
          return opts.write ?? { body: { template: { id: 'tpl-copia-inventada' } } };
        default:
          if (key.startsWith('GET /api/admin/users/search')) return { body: { users: SEARCH_USERS } };
          return opts.write ?? { body: { success: true } };
      }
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

/** Types `value` into the element this selector finds. */
export async function typeInto(root: Root, selector: string, value: string) {
  const el = root.querySelector(selector);
  if (!el) throw new Error(`Nothing at ${selector}`);
  fireEvent.change(el, { target: { value } });
  await flush();
}

/** Types into the field after the label whose whole text is `label` (the template's inline form has no ids). */
export async function typeAfterLabel(root: Root, label: string, value: string) {
  const el = Array.from(root.querySelectorAll('label')).find((l) => l.textContent?.trim() === label);
  const field = el?.parentElement?.querySelector('input, textarea');
  if (!field) throw new Error(`No field after «${label}»`);
  fireEvent.change(field, { target: { value } });
  await flush();
}

/** Presses Escape where the focus is (it bubbles to the document, where both the page and the kit listen). */
export async function escape() {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', code: 'Escape' });
  await flush();
}

// The steps of the stories.
export const text = (t: string, nth = 0): Step => (root) => clickText(root, t, nth);
export const label = (l: string): Step => (root) => clickOn(root, `[aria-label="${l}"]`);
export const titled = (t: string): Step => (root) => clickOn(root, `[title="${t}"]`);
export const testid = (id: string): Step => (root) => clickOn(root, `[data-testid="${id}"]`);
export const click = (selector: string): Step => (root) => clickOn(root, selector);
export const type = (selector: string, value: string): Step => (root) => typeInto(root, selector, value);
export const typeLabelled = (l: string, value: string): Step => (root) => typeAfterLabel(root, l, value);
/** Clicks the first button whose text holds `t` (a search result holds the name and the address). */
export const holding = (t: string): Step => async (root) => {
  const el = Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.includes(t));
  if (!el) throw new Error(`No button holding «${t}»`);
  fireEvent.click(el);
  await flush();
};
export const esc: Step = () => escape();
/** Waits past the demo search's 300 ms pause. */
export const wait: Step = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
  });
  await flush();
};

const EXP_OBJ = 'Expandir proceso generativo: Objetivo inventado uno';
const EXP_MOD = 'Práctica inventada uno';
/** Opens the first objective and its first module (the module's indicators are fetched). */
const openTree: Step[] = [label(EXP_OBJ), holding(EXP_MOD)];

/** The editor's stories: [name, scenario, steps]. The pin and the same-requests test play the same list. */
export const CASES: Array<[string, () => Scenario, Step[]]> = [
  ['E1. no session: sent to /login', () => editorScenario({ session: null }), []],
  ['E2. getSession pending: «Cargando...» (E-1)', () => editorScenario({ session: 'pending' }), []],
  ['E3. the template GET pending: «Cargando...» (E-1)', () => editorScenario({ get: 'pending' }), []],
  ['E4. neither admin nor consultor: «No tienes permiso…» (E-2)', () => editorScenario({ roles: ['docente'] }), []],
  [
    'E5. the template GET fails: toast, back to the list, «Template no encontrado» (E-3)',
    () => editorScenario({ get: { status: 404, body: { error: 'Template inventado no existe' } } }),
    [],
  ],
  [
    'E6. admin, draft: card, draft bar, the tree opened down to the indicators (E-5, E-6, E-11)',
    () => editorScenario(),
    [...openTree, holding('Práctica inventada dos'), holding('Práctica inventada dos'), label('Contraer proceso generativo: Objetivo inventado uno')],
  ],
  ['E7. consultor, draft: read only (E-5, E-6, E-11)', () => editorScenario({ roles: ['consultor'] }), openTree],
  [
    'E8. admin, published with answers: banner, published bar, demo section (E-4, E-9, E-12)',
    () => editorScenario({ status: 'published', usage: true }),
    [],
  ],
  ['E9. admin, archived: archived bar, no edit (E-8)', () => editorScenario({ status: 'published', archived: true }), [label(EXP_OBJ)]],
  ['E10. no objectives: the empty tree, publish off (E-11, E-6)', () => editorScenario({ empty: true }), []],
  [
    'E11. the inline edit of the name and description: cancel, then save (E-5)',
    () => editorScenario(),
    [
      label('Editar información del template'),
      typeLabelled('Nombre', 'Nombre cancelado'),
      text('Cancelar'),
      label('Editar información del template'),
      typeLabelled('Nombre', 'Registro inventado renombrado'),
      typeLabelled('Descripción', 'Otra descripción inventada'),
      text('Guardar'),
    ],
  ],
  [
    'E12. the inline questions, one at a time: draft delete, objective, module, indicator (E-10)',
    () => editorScenario(),
    [
      ...openTree,
      titled('Eliminar template'),
      label('Eliminar proceso generativo: Objetivo inventado dos'),
      text('Cancelar'),
      label('Eliminar práctica generativa: Práctica inventada dos'),
      esc,
      label('Eliminar indicador: Traspaso inventado'),
      text('¿Eliminar?'),
      label('Eliminar proceso generativo: Objetivo inventado dos'),
      text('¿Eliminar?'),
      label('Eliminar práctica generativa: Práctica inventada dos'),
      text('¿Eliminar?'),
      titled('Eliminar template'),
      text('¿Eliminar?'),
    ],
  ],
  [
    'E13. publish: the step, its preview line, Cancelar, Escape, then «Sí, publicar» (E-7)',
    () => editorScenario(),
    [testid('publish-btn'), testid('publish-cancel-btn'), testid('publish-btn'), esc, testid('publish-btn'), testid('publish-confirm-btn')],
  ],
  [
    'E14. publish: the preview line when the preview fails (E-7)',
    () => editorScenario({ preview: { status: 500, body: {} } }),
    [testid('publish-btn')],
  ],
  ['E15. publish refused: modules without indicators (E-7)', () => editorScenario({ noIndicators: true }), [testid('publish-btn')]],
  [
    'E16. the objective pop-up: new (refused empty, Escape, saved), then edited and saved (E-13)',
    () => editorScenario(),
    [
      testid('add-objective-btn'),
      text('Crear'),
      esc,
      testid('add-objective-btn'),
      type('#objective-name', 'Objetivo inventado tres'),
      type('#objective-description', 'Descripción inventada tres'),
      text('Crear'),
      label('Editar proceso generativo: Objetivo inventado uno'),
      type('#objective-name', 'Objetivo inventado uno bis'),
      text('Actualizar'),
    ],
  ],
  [
    'E17. the module pop-up: new under an objective (Cancelar, then saved), then edited (E-13)',
    () => editorScenario(),
    [
      label(EXP_OBJ),
      testid('add-module-btn'),
      text('Cancelar'),
      testid('add-module-btn'),
      type('#module-name', 'Práctica inventada tres'),
      type('#module-instructions', 'Instrucciones inventadas tres'),
      text('Crear'),
      label('Editar práctica generativa: Práctica inventada uno'),
      type('#module-name', 'Práctica inventada uno bis'),
      text('Actualizar'),
    ],
  ],
  [
    'E18. the indicator pop-up: new frequency indicator (hint, refused, saved), edited depth indicator (E-13)',
    () => editorScenario(),
    [
      ...openTree,
      testid('add-indicator-btn'),
      type('#indicator-name', 'Frecuencia inventada nueva'),
      type('#indicator-category', 'frecuencia'),
      type('#frequency-max', ''),
      testid('indicator-save-btn'),
      type('#frequency-max', '8'),
      testid('frequency-allowed-unit-dia'),
      testid('indicator-save-btn'),
      label('Editar indicador: Profundidad inventada'),
      type('#indicator-name', 'Profundidad inventada bis'),
      testid('indicator-save-btn'),
    ],
  ],
  [
    'E19. the indicator pop-up: a detail indicator with its options, and Escape (E-13)',
    () => editorScenario(),
    [
      ...openTree,
      label('Editar indicador: Detalle inventado'),
      text('Agregar opción'),
      label('Eliminar opción'),
      esc,
      label('Editar indicador: Cobertura inventada'),
      text('Cancelar'),
    ],
  ],
  ['E20. the versions: the list, closed by «Cerrar» (E-13)', () => editorScenario({ status: 'published' }), [label('Ver historial de versiones'), text('Cerrar')]],
  [
    'E21. the versions: none yet, then loading, closed by Escape (E-13)',
    () => editorScenario({ versions: { body: { versions: [] } } }),
    [label('Ver historial de versiones'), esc],
  ],
  [
    'E22. the evaluator preview: opened (indicators fetched), answered, closed by its X (E-13)',
    () => editorScenario(),
    [
      label(EXP_OBJ),
      label('Vista previa del evaluador: Práctica inventada uno'),
      click('input[name="preview-ind-cob"]'),
      label('Cerrar vista previa'),
    ],
  ],
  [
    'E23. archive a published template: ask, cancel, ask, yes (E-9, E-10)',
    () => editorScenario({ status: 'published' }),
    [titled('Archivar template'), text('Cancelar'), titled('Archivar template'), text('¿Archivar?')],
  ],
  [
    'E24. duplicate a published template: ask, yes (E-9, E-10)',
    () => editorScenario({ status: 'published' }),
    [titled('Crear copia borrador'), text('¿Confirmar?')],
  ],
  [
    'E25. delete an archived template with data: the pop-up, Cancelar, again, «Eliminar Permanentemente» (E-8, E-13)',
    () =>
      editorScenario({
        status: 'published',
        archived: true,
        deleteProbe: { status: 409, body: { requiresConfirmation: true, counts: { instances: 2, responses: 5, snapshots: 1, modules: 2 } } },
      }),
    [titled('Eliminar template'), esc, text('Cancelar'), titled('Eliminar template'), text('Eliminar Permanentemente')],
  ],
  [
    'E26. «Editar (Nueva Versión)» of an archived template, then restore it (E-8, E-10, E-1)',
    () => editorScenario({ status: 'published', archived: true }),
    [text('Editar (Nueva Versión)'), text('Cancelar'), label(EXP_OBJ), text('Restaurar')],
  ],
  [
    'E27. demo access: open, copy the link, search, choose, grant, revoke (E-12)',
    () => editorScenario({ status: 'published' }),
    [
      holding('Acceso Demo'),
      text('Copiar enlace demo'),
      type('input[placeholder="Buscar por nombre o email..."]', 'demo'),
      wait,
      holding('Demo Inventada Dos'),
      holding('demo.tres@ejemplo.invalid'),
      holding('demo.tres@ejemplo.invalid'),
      holding('demo.tres@ejemplo.invalid'),
      text('Otorgar Acceso'),
      text('Revocar'),
    ],
  ],
];

/**
 * The busy states of Part 2 (send-back 1, point 3): each pop-up while its save is on its way, the versions while
 * they load, and the publish step while its delivery preview loads. The answer that would end the state never
 * comes ('pending'), so the last stage is the busy one. Pinned by the classic pin only.
 */
export const BUSY_CASES: Array<[string, () => Scenario, Step[]]> = [
  [
    'E29. the objective pop-up while saving: «Guardando...» (E-13)',
    () => editorScenario({ write: 'pending' }),
    [testid('add-objective-btn'), type('#objective-name', 'Objetivo inventado tres'), text('Crear')],
  ],
  [
    'E30. the module pop-up while saving: «Guardando...» (E-13)',
    () => editorScenario({ write: 'pending' }),
    [
      label(EXP_OBJ),
      testid('add-module-btn'),
      type('#module-name', 'Práctica inventada tres'),
      type('#module-instructions', 'Instrucciones inventadas tres'),
      text('Crear'),
    ],
  ],
  [
    'E31. the indicator pop-up while saving: «Guardando...» (E-13)',
    () => editorScenario({ write: 'pending' }),
    [...openTree, label('Editar indicador: Profundidad inventada'), testid('indicator-save-btn')],
  ],
  ['E32. the versions pop-up while the versions load (E-13)', () => editorScenario({ versions: 'pending' }), [label('Ver historial de versiones')]],
  ['E33. publish: the step while its delivery preview loads (E-7)', () => editorScenario({ preview: 'pending' }), [testid('publish-btn')]],
];
