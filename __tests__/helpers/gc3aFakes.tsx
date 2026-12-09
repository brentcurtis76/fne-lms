/**
 * Fakes for the «Contexto Transversal» tests of release GC3, part A (redesign, Gestor de Cambio): the router,
 * the Supabase client, `fetch`, the toasts, the frame and today's header, each writing what it is asked into
 * ONE ordered log, and a look that a test can set (for the tests that do not use the real look provider).
 * Every account, school, course, person and address here is invented.
 */
import React from 'react';
import { act } from '@testing-library/react';

export type Answer =
  | { status?: number; body?: unknown }
  | 'pending'
  | 'reject'
  | { hold: string; status?: number; body?: unknown };

export interface RoleRow {
  role_type: string;
  school_id: number | null;
}

export interface Scenario {
  /** The user id of the session; `null` = signed out; 'pending' = never answers. */
  session: string | null | 'pending';
  roles: RoleRow[];
  query?: Record<string, string>;
  /**
   * Answers per `METHOD address-prefix`, taking over the defaults below; the longest matching prefix
   * wins. A list is consumed in order and its last answer repeats.
   */
  fetch?: Record<string, Answer | Answer[]>;
}

export const SCHOOL_ID = 42;
export const OTHER_SCHOOL_ID = 77;

export const SCHOOLS = [
  { id: SCHOOL_ID, name: 'Escuela Inventada Norte' },
  { id: OTHER_SCHOOL_ID, name: 'Colegio Ficticio Sur' },
];

export const CONTEXT = {
  id: 'ctx-inventado',
  school_id: SCHOOL_ID,
  total_students: 1234,
  grade_levels: ['1_medio', '3_basico', 'kinder'],
  courses_per_level: { kinder: 1, '3_basico': 3, '1_medio': 2 },
  implementation_year_2026: 2,
  period_system: 'semestral',
  programa_inicia_completed: true,
  programa_inicia_hours: 40,
  updated_at: '2026-03-01T12:00:00Z',
  created_at: '2026-02-01T12:00:00Z',
};

const question = (id: string, widget: string, text: string, type = 'text', display_order = 1) => ({
  id,
  question_key: id,
  question_text: text,
  question_type: type,
  widget_type: widget,
  is_required: false,
  is_active: true,
  display_order,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
});

export const QUESTIONS = [
  question('q-total', 'total_students', '¿Cuántos estudiantes tiene la escuela?', 'number', 1),
  question('q-grades', 'grade_levels', 'Niveles educativos', 'multiselect', 2),
  question('q-courses', 'courses_per_level', 'Cursos por nivel', 'number', 3),
  question('q-year', 'implementation_year', 'Año de implementación', 'number', 4),
  question('q-period', 'period_system', 'Sistema de períodos', 'select', 5),
  question('q-inicia', 'programa_inicia', 'Programa Inicia', 'boolean', 6),
  question('q-gen-text', 'generic', '¿Qué espera del programa?', 'text', 7),
  question('q-gen-bool', 'generic', '¿Tiene biblioteca?', 'boolean', 8),
  question('q-gen-multi', 'generic', 'Talleres que ofrece', 'multiselect', 9),
  question('q-gen-empty', 'generic', 'Comentario libre', 'text', 10),
  { ...question('q-inactive', 'generic', 'Pregunta inactiva', 'text', 11), is_active: false },
  question('q-unknown', 'otro_widget', 'Widget desconocido', 'text', 12),
];

export const RESPONSES = [
  { id: 'r1', school_id: SCHOOL_ID, question_id: 'q-gen-text', response: 'Más trabajo colaborativo' },
  { id: 'r2', school_id: SCHOOL_ID, question_id: 'q-gen-bool', response: true },
  { id: 'r3', school_id: SCHOOL_ID, question_id: 'q-gen-multi', response: ['Teatro', 'Ajedrez'] },
];

export const COMPLETION = {
  transversal_context: {
    is_completed: true,
    completed_at: '2026-03-01T12:00:00Z',
    completed_by_name: 'Directiva Inventada',
    last_updated_at: '2026-03-05T12:00:00Z',
    last_updated_by_name: 'Director Ficticio',
  },
  context_responses: {
    is_completed: false,
    completed_at: null,
    completed_by_name: null,
    last_updated_at: null,
    last_updated_by_name: null,
  },
};

const assignment = (id: string, docenteId: string, name: string | null, active = true) => ({
  id,
  docente_id: docenteId,
  is_active: active,
  assigned_at: '2026-03-02T00:00:00Z',
  profiles: name === null ? null : { id: docenteId, name, email: `${id}@ejemplo.invalid` },
});

export const COURSE_FREE = 'c-libre';
export const COURSE_LOCKED = 'c-bloqueado';
export const COURSE_CONFLICT = 'c-conflicto';
export const COURSE_OTHER = 'c-medio';

export const COURSES = [
  {
    id: COURSE_FREE,
    grade_level: '3_basico',
    course_name: '3° Básico A',
    school_course_docente_assignments: [assignment('a-old', 'd-old', 'Docente Antigua', false)],
  },
  {
    id: COURSE_LOCKED,
    grade_level: '3_basico',
    course_name: '3° Básico B',
    school_course_docente_assignments: [assignment('a-uno', 'd-uno', 'Docente Inventada Uno')],
  },
  {
    id: COURSE_CONFLICT,
    grade_level: '3_basico',
    course_name: '3° Básico C',
    school_course_docente_assignments: [assignment('a-dos', 'd-dos', 'Docente Inventado Dos'), assignment('a-tres', 'd-tres', null)],
  },
  { id: COURSE_OTHER, grade_level: '1_medio', course_name: '1° Medio A', school_course_docente_assignments: [] },
];

export const DOCENTES = [
  { id: 'd-uno', name: 'Docente Inventada Uno', email: 'uno@ejemplo.invalid', roles: ['docente'] },
  { id: 'd-cuatro', name: 'Docente Inventado Cuatro', email: 'cuatro@ejemplo.invalid', roles: ['docente', 'lider_generacion'] },
  { id: 'd-cinco', name: null, email: 'cinco@ejemplo.invalid', roles: [] },
];

export const VIAS = {
  vias: [
    { area: 'liderazgo', label: 'Liderazgo', templates: [{ id: 't1', name: 'LID Equipo' }], responsible: null, pendingTemplates: [] },
    {
      area: 'proposito',
      label: 'Propósito',
      templates: [
        { id: 't2', name: 'PRO Uno' },
        { id: 't3', name: 'PRO Dos' },
      ],
      responsible: { id: 'p-ana', name: 'Persona Inventada', email: 'persona@ejemplo.invalid', assignedAt: '2026-10-08' },
      pendingTemplates: [{ id: 't3', name: 'PRO Dos' }],
    },
  ],
  candidates: [
    { id: 'p-ana', name: 'Persona Inventada', email: 'persona@ejemplo.invalid' },
    { id: 'p-luis', name: 'Persona Ficticia', email: null },
  ],
  canWrite: true,
};

export const HISTORY = {
  history: [
    {
      id: 'h1',
      school_id: SCHOOL_ID,
      feature: 'transversal_context',
      action: 'update',
      changed_fields: ['total_students', 'grade_levels', 'campo_raro'],
      previous_state: { total_students: 1200, grade_levels: ['kinder'] },
      new_state: { total_students: 1234, grade_levels: ['kinder', '3_basico'], campo_raro: true },
      user_id: 'u1',
      user_name: 'Directiva Inventada',
      created_at: '2026-03-05T11:00:00Z',
    },
    {
      id: 'h2',
      school_id: SCHOOL_ID,
      feature: 'transversal_context',
      action: 'initial_save',
      changed_fields: [],
      previous_state: null,
      new_state: null,
      user_id: 'u2',
      user_name: 'Director Ficticio',
      created_at: '2026-01-05T11:00:00Z',
    },
  ],
  total: 3,
};

export const HISTORY_MORE = {
  history: [
    {
      id: 'h3',
      school_id: SCHOOL_ID,
      feature: 'transversal_context',
      action: 'delete',
      changed_fields: ['period_system'],
      previous_state: { period_system: 'trimestral' },
      new_state: null,
      user_id: 'u2',
      user_name: 'Director Ficticio',
      created_at: '2025-11-05T11:00:00Z',
    },
  ],
  total: 3,
};

/** The default answer of each address the page and its pieces ask for. */
function defaultAnswer(method: string, url: string): Answer {
  if (method === 'GET') {
    if (url.startsWith('/api/school/transversal-context/schools')) return { body: { schools: SCHOOLS } };
    if (url.startsWith('/api/school/transversal-context?school_id=')) return { body: { context: CONTEXT, courseStructure: COURSES } };
    if (url.startsWith('/api/school/transversal-context/questions')) return { body: { questions: QUESTIONS } };
    if (url.startsWith('/api/school/transversal-context/custom-responses')) return { body: { responses: RESPONSES } };
    if (url.startsWith('/api/school/completion-status')) return { body: { status: COMPLETION } };
    if (url.startsWith('/api/school/transversal-context/docentes')) return { body: { docentes: DOCENTES } };
    if (url.startsWith('/api/school/transversal-context/via-responsibles')) return { body: VIAS };
    if (url.startsWith('/api/school/change-history')) {
      return { body: url.includes('offset=0') ? HISTORY : HISTORY_MORE };
    }
  }
  if (method === 'POST') {
    if (url.startsWith('/api/school/transversal-context/assign-docente')) {
      return { body: { success: true, message: 'Docente asignado correctamente' } };
    }
    if (url.startsWith('/api/school/transversal-context/replace-docente')) {
      return { body: { success: true, message: 'Docente cambiado correctamente' } };
    }
    if (url.startsWith('/api/school/transversal-context/via-responsibles')) {
      return { body: { mode: 'assigned', details: [{ templateName: 'LID Equipo', outcome: 'created' }] } };
    }
  }
  return { status: 404, body: { error: 'dirección no prevista' } };
}

export const fakes = {
  scenario: null as unknown as Scenario,
  log: [] as unknown[],
  held: {} as Record<string, () => void>,
  consumed: {} as Record<string, number>,
  look: 'clasico' as 'clasico' | 'nuevo',
  lookListeners: new Set<() => void>(),
  router: {
    pathname: '/school/transversal-context',
    asPath: '/school/transversal-context',
    query: {} as Record<string, string>,
    isReady: true,
    push: (url: unknown, ...rest: unknown[]) => {
      fakes.log.push(rest.length ? { 'router.push': url, rest } : { 'router.push': url });
      return Promise.resolve(true);
    },
    replace: (url: unknown) => {
      fakes.log.push({ 'router.replace': url });
      return Promise.resolve(true);
    },
    events: { on: () => {}, off: () => {} },
  },
};

export function resetFakes(scenario: Scenario, look: 'clasico' | 'nuevo' = 'clasico') {
  fakes.scenario = scenario;
  fakes.log = [];
  fakes.held = {};
  fakes.consumed = {};
  fakes.look = look;
  fakes.router.query = { ...(scenario.query ?? {}) };
  const search = new URLSearchParams(fakes.router.query).toString();
  fakes.router.asPath = `/school/transversal-context${search ? `?${search}` : ''}`;
}

/** The router hook: one router object, as Next hands out while the address does not change. */
export function useFakeRouter() {
  return fakes.router;
}

/** The look as `useLook()` answers it, for the tests that set it by hand. */
export function useFakeLook() {
  const look = React.useSyncExternalStore(
    (l: () => void) => {
      fakes.lookListeners.add(l);
      return () => fakes.lookListeners.delete(l);
    },
    () => fakes.look
  );
  return { look, setLook: () => {} };
}

/** The look changes (a late profile): every reader renders again. */
export async function setLook(look: 'clasico' | 'nuevo') {
  await act(async () => {
    fakes.look = look;
    fakes.lookListeners.forEach((l) => l());
  });
}

function query(table: string) {
  const ops: unknown[][] = [];
  const answer = () => {
    fakes.log.push({ supabase: table, ops });
    const s = fakes.scenario;
    if (table === 'user_roles') return Promise.resolve({ data: s.roles, error: null });
    if (table === 'profiles') return Promise.resolve({ data: { avatar_url: 'https://ejemplo.invalid/avatar-inventado.png' }, error: null });
    if (table === 'schools') {
      const id = ops.find((op) => op[0] === 'eq' && op[1] === 'id')?.[2];
      const school = SCHOOLS.find((x) => x.id === id);
      return Promise.resolve({ data: school ? { name: school.name } : null, error: null });
    }
    return Promise.resolve({ data: null, error: null });
  };
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'order']) {
    q[m] = (...args: unknown[]) => {
      ops.push([m, ...args]);
      return q;
    };
  }
  q.single = () => {
    ops.push(['single']);
    return answer();
  };
  q.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => answer().then(res, rej);
  return q;
}

export const client = {
  auth: {
    getSession: () => {
      fakes.log.push('auth.getSession');
      const s = fakes.scenario.session;
      if (s === 'pending') return new Promise(() => {});
      return Promise.resolve({ data: { session: s ? { user: { id: s } } : null }, error: null });
    },
    signOut: () => {
      fakes.log.push('auth.signOut');
      return Promise.resolve({ error: null });
    },
  },
  from: (table: string) => query(table),
};

export const toast = Object.assign((m: unknown, o?: unknown) => fakes.log.push(o ? { toast: m, options: o } : { toast: m }), {
  success: (m: unknown) => fakes.log.push({ 'toast.success': m }),
  error: (m: unknown, o?: unknown) => fakes.log.push(o ? { 'toast.error': m, options: o } : { 'toast.error': m }),
});

function pick(method: string, url: string): Answer {
  const key = `${method} ${url}`;
  const own = fakes.scenario.fetch ?? {};
  const match = Object.keys(own)
    .filter((prefix) => key.startsWith(prefix))
    .sort((a, b) => b.length - a.length)[0];
  if (match === undefined) return defaultAnswer(method, url);
  const given = own[match];
  if (!Array.isArray(given)) return given;
  const at = fakes.consumed[match] ?? 0;
  fakes.consumed[match] = at + 1;
  return given[Math.min(at, given.length - 1)];
}

export function fakeFetch(input: unknown, init?: { method?: string; body?: unknown }) {
  const url = String(input);
  const method = (init?.method ?? 'GET').toUpperCase();
  fakes.log.push(init?.body !== undefined ? { fetch: `${method} ${url}`, body: init.body } : { fetch: `${method} ${url}` });
  const answer = pick(method, url);
  if (answer === 'pending') return new Promise(() => {});
  if (answer === 'reject') return Promise.reject(new Error('Fallo de red inventado'));
  const make = (a: { status?: number; body?: unknown }) => {
    const status = a.status ?? 200;
    return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(a.body) };
  };
  if ('hold' in answer) {
    return new Promise((resolve) => {
      fakes.held[answer.hold] = () => resolve(make(answer));
    });
  }
  return Promise.resolve(make(answer));
}

/** Only the requests: what the page and its pieces asked of the network, Supabase and the session. */
export function requestsOf(log: unknown[]): unknown[] {
  return log.filter(
    (entry) =>
      entry === 'auth.getSession' ||
      entry === 'auth.signOut' ||
      (typeof entry === 'object' && entry !== null && ('fetch' in entry || 'supabase' in entry))
  );
}

/** Props as text: functions, elements and `undefined` are named. */
export function describeProps(props: Record<string, unknown>): string {
  const rest = { ...props };
  delete rest.children;
  return JSON.stringify(rest, (_key, value) => {
    if (value === undefined) return '«undefined»';
    if (typeof value === 'function') return '«function»';
    if (React.isValidElement(value)) {
      const type: any = value.type;
      const name = typeof type === 'string' ? type : type?.displayName || type?.name || '«anonymous»';
      return { element: name };
    }
    return value;
  });
}

/** The frame, replaced by a marker that prints the props the page gives it (its own reads are not run). */
export function FakeMainLayout(props: Record<string, unknown> & { children?: React.ReactNode }) {
  return (
    <div data-marker="MainLayout" data-props={describeProps(props)}>
      {props.children}
    </div>
  );
}

/** Today's header, replaced by a marker. */
export function FakeHeader(props: Record<string, unknown> & { children?: React.ReactNode }) {
  return (
    <header data-marker="ResponsiveFunctionalPageHeader" data-props={describeProps(props)}>
      {props.children}
    </header>
  );
}

/** Next's link: a legacy link puts its address on its own `<a>`; any other draws an `<a>`. */
export function FakeLink({ children, href, legacyBehavior, passHref, prefetch, ...rest }: any) {
  void passHref;
  void prefetch;
  if (legacyBehavior && React.isValidElement(children)) {
    return React.cloneElement(children as React.ReactElement<any>, { href });
  }
  return (
    <a href={typeof href === 'string' ? href : String(href)} {...rest}>
      {children}
    </a>
  );
}

export async function settle(rounds = 8) {
  for (let i = 0; i < rounds; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await Promise.resolve();
    });
  }
}

/** Lets a held answer go, then settles. */
export async function release(name: string) {
  const go = fakes.held[name];
  if (!go) throw new Error(`No answer is held under «${name}»`);
  delete fakes.held[name];
  await act(async () => {
    go();
  });
  await settle();
}

/** Lets the timers of a test run (the focus-return of the vía dialog waits one turn). */
export async function tick(ms = 5) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

export const DIRECTIVO: RoleRow[] = [{ role_type: 'equipo_directivo', school_id: SCHOOL_ID }];
export const ADMIN: RoleRow[] = [{ role_type: 'admin', school_id: null }];
export const CONSULTOR: RoleRow[] = [{ role_type: 'consultor', school_id: null }];
export const DOCENTE: RoleRow[] = [{ role_type: 'docente', school_id: SCHOOL_ID }];

/**
 * React's made ids (`:r1q:`, also inside Radix's `radix-:r1q:`) count up across the whole test run, so they
 * depend on what ran before. In a pinned text each is replaced by its order of first appearance.
 */
export function stableIds(text: string): string {
  const seen = new Map<string, string>();
  return text.replace(/:r[0-9a-z]+:/g, (id) => {
    if (!seen.has(id)) seen.set(id, `:id${seen.size + 1}:`);
    return seen.get(id)!;
  });
}
