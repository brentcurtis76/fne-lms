// @vitest-environment jsdom
/**
 * Redesign, area Gestor de Cambio, release GC1, step 0: today's «Panel de Resultados»
 * (`pages/directivo/assessments/dashboard.tsx`) pinned BEFORE its data code moves into a hook and
 * its markup into the classic view.
 *
 * Each case renders the page's default export with everything outside the page replaced by fakes
 * this file controls, and keeps ONE digest (see `__tests__/helpers/pin.ts`) of two things together:
 * (a) the rendered markup of the whole page, serialised as Vitest serialises a snapshot, and (b) the
 * ordered log of what the page asked for (every `fetch` with its address and options; every read of
 * a response's body, read once as a real one; every Supabase read with its table, columns and
 * filters; every `auth.*` call; every router push; every toast; the browser's confirmation question;
 * storage reads and writes; the page's own error lines), from the first render to the settled screen
 * and after each action of a case. If a case fails, the panel changed: what it draws, what it asks
 * for, or in which order.
 *
 * To see a case's text set GC_RESULTADOS_CLASICO_SHOW to its name (or `all`), with
 * GC_RESULTADOS_CLASICO_OUT naming a scratch folder. To accept a change ON PURPOSE set
 * GC_RESULTADOS_CLASICO_ACCEPT to its name (or `all`). Nothing is accepted without that variable.
 *
 * The page reads no clock and no time zone; nothing of the machine reaches the digests.
 * Every person, school, course and address below is invented. Components the page only places
 * (the frame, the header, the charts) are replaced by markers that print the props the page gives
 * them; the functions it hands the charts are called by the cases and their answers logged.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../helpers/pin';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'directivo-dashboard.clasico.digests.json'), 'GC_RESULTADOS_CLASICO');

// ── The fakes. ──

type Answer = { status?: number; body?: unknown } | 'reject' | 'pending' | { hold: string; status?: number; body?: unknown };
type Row = { data?: unknown; error?: unknown } | 'pending' | 'throw';

interface Scenario {
  /** What `auth.getSession` answers: a session, `null`, or 'pending'. */
  session: any | null | 'pending';
  /** The active role types `user_roles` answers (ignored when `tables.user_roles` is given). */
  roles?: string[];
  /** Answers per table, consumed in order before the defaults below. */
  tables?: Record<string, Row[]>;
  /** Answers per `METHOD address`; a list is consumed in order and its last one repeats. */
  fetch?: Record<string, Answer | Answer[]>;
}

const mocks = vi.hoisted(() => {
  const state = {
    scenario: null as any,
    log: [] as unknown[],
    props: {} as Record<string, any[]>,
    held: {} as Record<string, () => void>,
    /** Like Next's router context: a new router object for each address (send to true per case). */
    freshRouter: false,
    version: 0,
    routers: {} as Record<number, any>,
    listeners: new Set<() => void>(),
    router: {
      pathname: '/directivo/assessments/dashboard',
      asPath: '/directivo/assessments/dashboard',
      query: {} as Record<string, string>,
      isReady: true,
      push: null as any,
      replace: null as any,
      events: null as any,
    },
    /** The address changes (a shallow push, or the browser's Back): the page renders again. */
    go(url: string) {
      const parsed = new URL(url, 'http://local.invalid');
      state.router.asPath = `${parsed.pathname}${parsed.search}`;
      state.router.query = Object.fromEntries(parsed.searchParams.entries());
      state.version += 1;
      state.listeners.forEach((listener) => listener());
    },
  };
  return state;
});

function log(entry: unknown) {
  mocks.log.push(entry);
}
const S = (): Scenario => mocks.scenario as Scenario;

mocks.router.push = vi.fn((url: unknown, ...rest: unknown[]) => {
  log(rest.length === 0 ? { 'router.push': url } : { 'router.push': url, rest: describeProps({ rest }) });
  if (typeof url === 'string' && url.startsWith('/directivo/assessments/dashboard')) mocks.go(url);
  return Promise.resolve(true);
});
mocks.router.replace = vi.fn((url: unknown, ...rest: unknown[]) => {
  log(rest.length === 0 ? { 'router.replace': url } : { 'router.replace': url, rest: describeProps({ rest }) });
  return Promise.resolve(true);
});
mocks.router.events = {
  on: vi.fn((name: unknown) => log(`router.events.on: ${String(name)}`)),
  off: vi.fn((name: unknown) => log(`router.events.off: ${String(name)}`)),
};

/** Props as text: functions, elements and `undefined` are named, so `undefined`, `null` and a text differ. */
function describeProps(props: Record<string, unknown>): string {
  const rest = { ...props };
  delete rest.children;
  return JSON.stringify(rest, (_key, value) => {
    if (value === undefined) return '«undefined»';
    if (typeof value === 'function') return '«function»';
    if (React.isValidElement(value)) {
      const type: any = value.type;
      const name = typeof type === 'string' ? type : type?.displayName || type?.name || '«anonymous»';
      return { element: name, props: value.props };
    }
    return value;
  });
}

function marker(name: string, withChildren = true) {
  return function Marker(props: any) {
    (mocks.props[name] ??= []).push(props);
    return (
      <div data-marker={name} data-props={describeProps(props)}>
        {withChildren ? props.children : null}
      </div>
    );
  };
}

function settleRow(row: Row): Promise<any> {
  if (row === 'pending') return new Promise(() => {});
  if (row === 'throw') return Promise.reject(new Error('Synthetic read failure'));
  return Promise.resolve(row);
}

const DEFAULT_ROWS: Record<string, () => Row> = {
  user_roles: () => ({ data: (S().roles ?? ['equipo_directivo']).map((role_type) => ({ role_type })), error: null }),
  profiles: () => ({ data: { avatar_url: 'https://example.invalid/avatar-inventado.png' }, error: null }),
};

/** A Supabase query: every filter is written down; awaiting it logs it and answers. */
function query(table: string): any {
  const ops: unknown[][] = [];
  const answer = () => {
    log({ supabase: table, ops });
    const queued = S().tables?.[table]?.shift();
    if (queued !== undefined) return settleRow(queued);
    const fallback = DEFAULT_ROWS[table];
    return settleRow(fallback ? fallback() : { data: null, error: null });
  };
  const q: any = {};
  for (const method of ['select', 'eq', 'in', 'order', 'neq', 'is', 'limit', 'match', 'filter', 'or', 'not', 'gte', 'lte']) {
    q[method] = (...args: unknown[]) => {
      ops.push([method, ...args]);
      return q;
    };
  }
  q.single = () => {
    ops.push(['single']);
    return answer();
  };
  q.maybeSingle = () => {
    ops.push(['maybeSingle']);
    return answer();
  };
  q.then = (resolve: (r: unknown) => unknown, reject?: (e: unknown) => unknown) => answer().then(resolve, reject);
  return q;
}

function logAuth(name: string, args: unknown[]) {
  log(args.length === 0 ? name : { [name]: args });
}

// One client object for the whole file, as in the app.
const client: any = {
  auth: {
    getSession: vi.fn((...args: unknown[]) => {
      logAuth('auth.getSession', args);
      const next = S().session;
      if (next === 'pending') return new Promise(() => {});
      return Promise.resolve({ data: { session: next }, error: null });
    }),
    signOut: vi.fn((...args: unknown[]) => {
      logAuth('auth.signOut', args);
      return Promise.resolve({ error: null });
    }),
  },
  from: vi.fn((table: string, ...rest: unknown[]) => {
    log(rest.length === 0 ? { 'supabase.from': table } : { 'supabase.from': table, rest: describeProps({ rest }) });
    return query(table);
  }),
  rpc: vi.fn((name: string, ...args: unknown[]) => {
    log({ rpc: name, args: describeProps({ args }) });
    return Promise.resolve({ data: null, error: null });
  }),
};

vi.mock('next/router', async () => {
  const ReactActual = await vi.importActual<typeof import('react')>('react');
  return {
    useRouter: () => {
      const version = ReactActual.useSyncExternalStore(
        (listener: () => void) => {
          mocks.listeners.add(listener);
          return () => mocks.listeners.delete(listener);
        },
        () => mocks.version
      );
      if (!mocks.freshRouter) return mocks.router;
      mocks.routers[version] ??= { ...mocks.router };
      return mocks.routers[version];
    },
  };
});
vi.mock('next/link', () => ({
  default: ({ children, href }: any) => <a href={typeof href === 'string' ? href : JSON.stringify(href)}>{children}</a>,
}));
vi.mock('@supabase/auth-helpers-react', () => ({
  useSupabaseClient: () => client,
  useSession: () => {
    log('unexpected useSession');
    return null;
  },
  useUser: () => {
    log('unexpected useUser');
    return null;
  },
}));
vi.mock('react-hot-toast', () => {
  const toast = Object.assign((message: unknown) => log({ toast: message }), {
    success: vi.fn((message: unknown, ...rest: unknown[]) =>
      log(rest.length === 0 ? { 'toast.success': message } : { 'toast.success': message, rest: describeProps({ rest }) })
    ),
    error: vi.fn((message: unknown, ...rest: unknown[]) =>
      log(rest.length === 0 ? { 'toast.error': message } : { 'toast.error': message, rest: describeProps({ rest }) })
    ),
    loading: vi.fn((message: unknown) => log({ 'toast.loading': message })),
    dismiss: vi.fn((...args: unknown[]) => log({ 'toast.dismiss': args })),
  });
  return { toast, default: toast, Toaster: () => null };
});
vi.mock('@/components/layout/MainLayout', () => ({ default: marker('MainLayout') }));
vi.mock('@/components/layout/FunctionalPageHeader', () => ({
  default: marker('FunctionalPageHeader'),
  ResponsiveFunctionalPageHeader: marker('ResponsiveFunctionalPageHeader'),
  MobileFunctionalPageHeader: marker('MobileFunctionalPageHeader'),
}));
vi.mock('recharts', () => {
  const names = ['BarChart', 'Bar', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'RadarChart',
    'PolarGrid', 'PolarAngleAxis', 'PolarRadiusAxis', 'Radar', 'Legend', 'PieChart', 'Pie', 'Cell', 'LineChart', 'Line',
    'AreaChart', 'Area'];
  return Object.fromEntries(names.map((name) => [name, marker(`recharts.${name}`)]));
});

import DirectivoDashboardPage from '@/pages/directivo/assessments/dashboard';

/**
 * The hooks of the page's own component, in order, read from React's fiber (React 18): a custom
 * hook makes no fiber of its own, so whatever hooks the page calls, directly or through a hook of
 * its own, are listed here; a view drawn below the page has a fiber of its own and is not. Each
 * hook is written as its kind and, for effects and memos, its kind of effect and the length of its
 * dependency list (not the values: functions there change on every render).
 */
function hookSignature(container: HTMLElement, component: unknown): string {
  const node = container.firstElementChild as (Element & Record<string, any>) | null;
  if (!node) return '«nothing drawn»';
  const key = Object.keys(node).find((k) => k.startsWith('__reactFiber$'));
  let fiber = key ? node[key] : null;
  while (fiber && fiber.type !== component) fiber = fiber.return;
  if (!fiber) return '«page fiber not found»';
  const kinds: string[] = [];
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const state = hook.memoizedState;
    const deps = (d: unknown) => (Array.isArray(d) ? `[${d.length}]` : String(d));
    if (hook.queue) {
      const reducer = hook.queue.lastRenderedReducer;
      kinds.push(reducer && reducer.name === 'basicStateReducer' ? 'state' : 'reducer');
    } else if (state && typeof state === 'object' && 'create' in state && 'tag' in state) {
      kinds.push(`effect(tag ${state.tag & ~1}, deps ${deps(state.deps)})`);
    } else if (state && typeof state === 'object' && !Array.isArray(state) && Object.keys(state).join() === 'current') {
      kinds.push('ref');
    } else if (Array.isArray(state) && state.length === 2) {
      kinds.push(`memo(deps ${deps(state[1])})`);
    } else {
      kinds.push(`other(${typeof state})`);
    }
  }
  return `${kinds.length} hooks:\n${kinds.join('\n')}`;
}

// ── The fetch fake: answers by method and address, can fail, stay pending or be held. ──

function defaultAnswer(key: string): Answer {
  if (key === 'GET /api/school/transversal-context/schools?scope=assigned') return { body: { schools: SCHOOLS } };
  const school = key.match(/^GET \/api\/directivo\/assessments\/school-results(?:\?school_id=(\d+))?$/);
  if (school) return { body: schoolResults(school[1] ? Number(school[1]) : 990100) };
  if (/^GET \/api\/directivo\/assessments\/course-results(\?school_id=\d+)?$/.test(key)) return { body: courseResults() };
  return { status: 404, body: { error: `unexpected ${key}` } };
}

function respond(key: string, status: number, body: unknown) {
  let used = false;
  // A body is read once, as a real `Response`'s is: every read is written down.
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => {
      if (used) {
        log(`body read again (json) of ${key}`);
        return Promise.reject(new TypeError('Synthetic: body already read'));
      }
      used = true;
      log(`body read (json) of ${key}`);
      return Promise.resolve(body);
    },
  };
}

function fakeFetch(url: string, ...args: unknown[]) {
  const init = (args[0] ?? undefined) as Record<string, unknown> | undefined;
  const method = (init?.method as string | undefined) ?? 'GET';
  const entry: Record<string, unknown> = {
    fetch: url,
    method: init?.method ?? '«none»',
    headers: init?.headers ?? '«none»',
    body: init?.body ?? '«none»',
  };
  if (args.length === 0) entry.init = '«no second argument»';
  if (args.length > 0 && args[0] == null) entry.init = args[0] === null ? '«null given»' : '«undefined given»';
  const other = init ? Object.keys(init).filter((k) => !['method', 'headers', 'body'].includes(k)) : [];
  if (other.length > 0) entry.other = describeProps(Object.fromEntries(other.map((k) => [k, init![k]])));
  if (args.length > 1) entry.more = describeProps({ args: args.slice(1) });
  log(entry);
  const key = `${method} ${url}`;
  const given = S().fetch?.[key];
  let answer: Answer;
  if (Array.isArray(given)) answer = given.length > 1 ? given.shift()! : given[0];
  else answer = given ?? defaultAnswer(key);
  if (answer === 'reject') return Promise.reject(new TypeError('Synthetic network failure'));
  if (answer === 'pending') return new Promise(() => {});
  if ('hold' in answer) {
    const held = answer;
    const fallback = defaultAnswer(key) as { status?: number; body?: unknown };
    return new Promise((resolve) => {
      mocks.held[held.hold] = () => {
        log(`released: ${held.hold}`);
        resolve(respond(key, held.status ?? 200, 'body' in held ? held.body : fallback.body));
      };
    });
  }
  return Promise.resolve(respond(key, answer.status ?? 200, answer.body));
}

// ── Invented data. ──

const USER = { id: 'user-inventado-1', email: 'directivo@example.invalid' };
const SESSION = { access_token: 'synthetic-token', user: USER };

const SCHOOLS = [
  { id: 990101, name: 'Colegio Inventado del Norte' },
  { id: 990102, name: 'Colegio Inventado del Sur' },
];

const area = (key: string, label: string, avgScore: number, avgLevel: number, count: number) => ({
  area: key,
  label,
  avgScore,
  avgLevel,
  levelLabel: `Nivel inventado ${avgLevel}`,
  count,
});
const THREE_AREAS = {
  personalizacion: area('personalizacion', 'Crecimiento', 71.6, 2.6, 4),
  aprendizaje: area('aprendizaje', 'Aprendizaje', 48.2, 1.8, 3),
  evaluacion: area('evaluacion', 'Evaluación', 88.5, 3.5, 2),
};
const TWO_AREAS = {
  proposito: area('proposito', 'Propósito', 30.4, 1.2, 1),
  liderazgo: area('liderazgo', 'Liderazgo', 55.5, 2.5, 2),
};

function schoolResults(id: number, over: Record<string, unknown> = {}) {
  return {
    success: true,
    school: { id, name: SCHOOLS.find((s) => s.id === id)?.name ?? `Colegio Inventado ${id}` },
    transformationYear: 2,
    expectedLevel: { level: 2, label: 'En Desarrollo' },
    results: {
      byArea: THREE_AREAS,
      overall: { avgScore: 69.4, avgLevel: 2.6, levelLabel: 'En Desarrollo', totalInstances: 9, meetsExpectations: true },
    },
    ...over,
  };
}
const EMPTY_RESULTS = { byArea: {}, overall: { avgScore: 0, avgLevel: 0, levelLabel: 'Por Comenzar', totalInstances: 0, meetsExpectations: false } };

const courseArea = (key: string, label: string, totalScore: number) => ({
  area: key,
  label,
  totalScore,
  level: 2,
  levelLabel: 'En Desarrollo',
  completedAt: '2026-10-01T12:00:00Z',
});
const course = (id: string, name: string, generationType: 'GT' | 'GI', summary: Record<string, unknown>, byArea: Record<string, unknown> = {}) => ({
  courseId: id,
  gradeLevel: '5_basico',
  gradeLevelLabel: '5° Básico',
  courseName: name,
  generationType,
  summary: { completedAssessments: 1, avgScore: 0, avgLevel: 0, avgLevelLabel: 'Por Comenzar', meetsExpectations: false, ...summary },
  byArea,
});
const COURSES = [
  course('c-1', 'Curso Inventado A', 'GT', { completedAssessments: 3, avgScore: 74.4, avgLevel: 2.7, meetsExpectations: true }, {
    personalizacion: courseArea('personalizacion', 'Crecimiento', 80.2),
    aprendizaje: courseArea('aprendizaje', 'Aprendizaje', 60.6),
    zona_desconocida: courseArea('zona_desconocida', 'Área inventada', 10),
  }),
  course('c-2', 'Curso Inventado B', 'GI', { completedAssessments: 2, avgScore: 41.5, avgLevel: 1.4, meetsExpectations: false }, {
    evaluacion: courseArea('evaluacion', 'Evaluación', 41.5),
  }),
  course('c-3', 'Curso Inventado C', 'GT', { completedAssessments: 0, unavailableResults: 2 }),
  course('c-4', 'Curso Inventado D', 'GI', { completedAssessments: 0, unavailableResults: 1 }),
  course('c-5', 'Curso Inventado E', 'GT', { completedAssessments: 0 }),
  course('c-6', 'Curso Inventado F', 'GI', { completedAssessments: 1, avgScore: 99.6, avgLevel: 9, meetsExpectations: true, unavailableResults: 1 }),
];
function courseResults(courses: unknown[] = COURSES) {
  return { success: true, transformationYear: 2, expectedLevel: { level: 2, label: 'En Desarrollo' }, courses };
}

function directivo(over: Partial<Scenario> = {}): Scenario {
  return { session: SESSION, roles: ['equipo_directivo'], ...over };
}
function admin(over: Partial<Scenario> = {}): Scenario {
  return { session: SESSION, roles: ['admin'], ...over };
}
function consultor(over: Partial<Scenario> = {}): Scenario {
  return { session: SESSION, roles: ['consultor'], ...over };
}

const SCHOOL_RESULTS = '/api/directivo/assessments/school-results';
const COURSE_RESULTS = '/api/directivo/assessments/course-results';

// ── Drawing and acting. ──

/** Lets every pending promise of the page settle (the fakes answer with promises only). */
async function settle() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

let view: ReturnType<typeof render>;
async function draw(scenario: Scenario, address = '/directivo/assessments/dashboard') {
  mocks.scenario = scenario;
  const parsed = new URL(address, 'http://local.invalid');
  mocks.router.asPath = `${parsed.pathname}${parsed.search}`;
  mocks.router.query = Object.fromEntries(parsed.searchParams.entries());
  view = render(<DirectivoDashboardPage />);
  await settle();
}
/** The markup now and what the page asked for since the last stage. */
function snap(): string[] {
  const out = [serialise(view.asFragment()), serialise(mocks.log)];
  mocks.log = [];
  return out;
}
async function click(element: Element | null | undefined) {
  if (!element) throw new Error('nothing to click');
  fireEvent.click(element);
  await settle();
}
async function call(fn: () => unknown) {
  await act(async () => {
    await fn();
  });
  await settle();
}
const button = (text: string) =>
  Array.from(document.querySelectorAll('button')).find((b) => (b.textContent ?? '').trim() === text) ?? null;
const lastProps = (name: string) => {
  const list = mocks.props[name];
  if (!list || list.length === 0) throw new Error(`${name} was not drawn`);
  return list[list.length - 1];
};

let spies: Array<{ mockRestore: () => void }> = [];
beforeEach(() => {
  mocks.log = [];
  mocks.props = {};
  mocks.held = {};
  mocks.freshRouter = false;
  mocks.routers = {};
  mocks.version = 0;
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal(
    'confirm',
    vi.fn((...args: unknown[]) => {
      log({ confirm: args });
      return true;
    })
  );
  spies = [];
  spies.push(vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
    log({ 'storage.getItem': key, which: this === window.sessionStorage ? 'session' : 'local' });
    return null;
  }));
  spies.push(vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
    log({ 'storage.setItem': key, value, which: this === window.sessionStorage ? 'session' : 'local' });
  }));
  spies.push(vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, key: string) {
    log({ 'storage.removeItem': key, which: this === window.sessionStorage ? 'session' : 'local' });
  }));
  // The page's own error lines are part of what it does; React's warnings are not the page's.
  spies.push(vi.spyOn(console, 'error').mockImplementation((first: unknown, second?: unknown) => {
    if (typeof first === 'string' && !first.startsWith('Warning:')) {
      log({ 'console.error': first, detail: second instanceof Error ? second.message : String(second) });
    }
  }));
});

afterEach(() => {
  view?.unmount();
  vi.unstubAllGlobals();
  spies.forEach((spy) => spy.mockRestore());
});

// ── The cases. ──

describe("today's «Panel de Resultados» (pinned before GC1)", () => {
  // P-B1: access
  pinned('B1a. no session: sent to /login, nothing else asked', async () => {
    await draw(directivo({ session: null }));
    return snap();
  });

  pinned('B1b. getSession pending: «Cargando...» only', async () => {
    await draw(directivo({ session: 'pending' }));
    return snap();
  });

  // P-B2: role not allowed
  pinned('B2a. role docente: toast and sent to /', async () => {
    await draw(directivo({ roles: ['docente'] }));
    return snap();
  });

  pinned('B2b. user_roles answers no rows (null): toast and sent to /', async () => {
    await draw(directivo({ tables: { user_roles: [{ data: null, error: null }] } }));
    return snap();
  });

  // P-B3: equipo_directivo
  pinned('B3a. equipo_directivo: user_roles, avatar, then both results without school_id; overview', async () => {
    await draw(directivo());
    return snap();
  });

  pinned('B3b. equipo_directivo without avatar: avatarUrl stays empty', async () => {
    await draw(directivo({ tables: { profiles: [{ data: null, error: null }] } }));
    return snap();
  });

  pinned('B3c. equipo_directivo, results pending: «Cargando...»', async () => {
    await draw(directivo({ fetch: { [`GET ${SCHOOL_RESULTS}`]: 'pending' } }));
    return snap();
  });

  pinned('B3d. avatar read pending: user set, results asked, avatar never', async () => {
    await draw(directivo({ tables: { profiles: ['pending'] } }));
    return snap();
  });

  // P-B4: admin and consultor
  pinned('B4a. admin without school_id: school list, chooser; chooses; «Cambiar colegio»', async () => {
    await draw(admin());
    const first = snap();
    await click(button('Colegio Inventado del Sur'));
    const second = snap();
    await click(screen.getByTestId('results-change-school'));
    const third = snap();
    await click(button('Colegio Inventado del Norte'));
    return [...first, ...second, ...third, ...snap()];
  });

  pinned('B4b. consultor without school_id: chooser; chooses the first school', async () => {
    await draw(consultor());
    const first = snap();
    await click(button('Colegio Inventado del Norte'));
    return [...first, ...snap()];
  });

  pinned('B4c. consultor, school list non-ok; then rejected; then answered without schools', async () => {
    await draw(consultor({ fetch: { 'GET /api/school/transversal-context/schools?scope=assigned': { status: 500, body: { error: 'x' } } } }));
    const first = snap();
    view.unmount();
    await draw(consultor({ fetch: { 'GET /api/school/transversal-context/schools?scope=assigned': 'reject' } }));
    const second = snap();
    view.unmount();
    await draw(consultor({ fetch: { 'GET /api/school/transversal-context/schools?scope=assigned': { body: { other: 1 } } } }));
    return [...first, ...second, ...snap()];
  });

  pinned('B4d. admin arriving with ?school_id=990102: results asked directly with it', async () => {
    await draw(admin(), '/directivo/assessments/dashboard?school_id=990102');
    return snap();
  });

  pinned('B4e. admin with a school_id that is not a number: chooser', async () => {
    await draw(admin(), '/directivo/assessments/dashboard?school_id=99x');
    return snap();
  });

  pinned('B4f. equipo_directivo who is also admin: chooses a school', async () => {
    await draw(directivo({ roles: ['equipo_directivo', 'admin'] }));
    return snap();
  });

  pinned('B4g. school list pending: empty chooser; the list arrives later', async () => {
    await draw(admin({ fetch: { 'GET /api/school/transversal-context/schools?scope=assigned': { hold: 'schools' } } }));
    const first = snap();
    await call(() => mocks.held.schools());
    return [...first, ...snap()];
  });

  pinned('B4h. browser Back from a school to the address without one: chooser, results gone', async () => {
    await draw(admin(), '/directivo/assessments/dashboard?school_id=990101');
    const first = snap();
    await call(() => mocks.go('/directivo/assessments/dashboard'));
    return [...first, ...snap()];
  });

  pinned('B4i. a new router object per address (as Next gives): what a choice asks for', async () => {
    mocks.freshRouter = true;
    await draw(admin());
    const first = snap();
    await click(button('Colegio Inventado del Sur'));
    const second = snap();
    await click(screen.getByTestId('results-change-school'));
    return [...first, ...second, ...snap()];
  });

  // P-B5: stale answers
  pinned('B5a. an answer for an earlier school arriving after the new one is dropped', async () => {
    await draw(
      admin({ fetch: { [`GET ${SCHOOL_RESULTS}?school_id=990101`]: { hold: 'old-school' }, [`GET ${COURSE_RESULTS}?school_id=990101`]: { hold: 'old-courses' } } }),
      '/directivo/assessments/dashboard?school_id=990101'
    );
    const first = snap();
    await call(() => mocks.go('/directivo/assessments/dashboard'));
    const second = snap();
    await click(button('Colegio Inventado del Sur'));
    const third = snap();
    await call(() => mocks.held['old-school']());
    await call(() => mocks.held['old-courses']());
    return [...first, ...second, ...third, ...snap()];
  });

  pinned('B5b. an earlier school answering while the chooser is shown is dropped', async () => {
    await draw(
      admin({ fetch: { [`GET ${SCHOOL_RESULTS}?school_id=990101`]: { hold: 'old-school' } } }),
      '/directivo/assessments/dashboard?school_id=990101'
    );
    const first = snap();
    await call(() => mocks.go('/directivo/assessments/dashboard'));
    const second = snap();
    await call(() => mocks.held['old-school']());
    return [...first, ...second, ...snap()];
  });

  // P-B6: «Actualizar»
  pinned('B6a. «Actualizar»: both asked once more, then «Datos actualizados»', async () => {
    await draw(directivo());
    const first = snap();
    await click(button('Actualizar'));
    return [...first, ...snap()];
  });

  pinned('B6b. «Actualizar» held: what shows while it waits', async () => {
    await draw(directivo({ fetch: { [`GET ${SCHOOL_RESULTS}`]: [{ body: schoolResults(990100) }, { hold: 'refresh' }] } }));
    const first = snap();
    await click(button('Actualizar'));
    const second = snap();
    await call(() => mocks.held.refresh());
    return [...first, ...second, ...snap()];
  });

  // P-B7: errors
  pinned('B7a. school-results error with a text: toast with it', async () => {
    await draw(directivo({ fetch: { [`GET ${SCHOOL_RESULTS}`]: { status: 500, body: { error: 'Falla inventada' } } } }));
    return snap();
  });

  pinned('B7b. school-results error without a text: toast «Error al cargar resultados»', async () => {
    await draw(directivo({ fetch: { [`GET ${SCHOOL_RESULTS}`]: { status: 403, body: {} } } }));
    return snap();
  });

  pinned('B7c. school-results rejected: toast with the error', async () => {
    await draw(directivo({ fetch: { [`GET ${SCHOOL_RESULTS}`]: 'reject' } }));
    return snap();
  });

  pinned('B7d. course-results error: silent; tab «Por Curso» with no courses', async () => {
    await draw(directivo({ fetch: { [`GET ${COURSE_RESULTS}`]: { status: 500, body: { error: 'Falla inventada' } } } }));
    const first = snap();
    await click(button('Por Curso'));
    return [...first, ...snap()];
  });

  pinned('B7e. course-results rejected: silent', async () => {
    await draw(directivo({ fetch: { [`GET ${COURSE_RESULTS}`]: 'reject' } }));
    return snap();
  });

  // P-B8: states
  pinned('B8a. no results', async () => {
    await draw(directivo({ fetch: { [`GET ${SCHOOL_RESULTS}`]: { body: schoolResults(990100, { results: EMPTY_RESULTS }) } } }));
    return snap();
  });

  pinned('B8b. all unavailable, note in plural', async () => {
    await draw(directivo({ fetch: { [`GET ${SCHOOL_RESULTS}`]: { body: schoolResults(990100, { results: EMPTY_RESULTS, unavailableResults: 3 }) } } }));
    return snap();
  });

  pinned('B8c. results with the note in singular', async () => {
    await draw(directivo({ fetch: { [`GET ${SCHOOL_RESULTS}`]: { body: schoolResults(990100, { unavailableResults: 1 }) } } }));
    return snap();
  });

  pinned('B8d. radar with 2 areas: absent', async () => {
    await draw(
      directivo({
        fetch: {
          [`GET ${SCHOOL_RESULTS}`]: {
            body: schoolResults(990100, {
              results: { byArea: TWO_AREAS, overall: { avgScore: 43, avgLevel: 1.9, levelLabel: 'Incipiente', totalInstances: 3, meetsExpectations: false } },
            }),
          },
        },
      })
    );
    return snap();
  });

  pinned('B8e. radar with 3 areas; the charts\' functions; tab «Por Curso» with every kind of course; back', async () => {
    await draw(directivo());
    const first = snap();
    const tooltip = lastProps('recharts.Tooltip');
    log({ 'Tooltip.formatter': tooltip.formatter(72, 'score', { payload: { count: 4 } }) });
    const second = snap();
    await click(button('Por Curso'));
    const third = snap();
    const pie = lastProps('recharts.Pie');
    log({ 'Pie.label': [pie.label({ name: 'Cumplen', value: 2 }), pie.label({ name: 'En desarrollo', value: 1 })] });
    const fourth = snap();
    await click(button('Vista General'));
    return [...first, ...second, ...third, ...fourth, ...snap()];
  });

  pinned('B8f. «Por Curso» with only unavailable courses: no summary', async () => {
    await draw(
      directivo({ fetch: { [`GET ${COURSE_RESULTS}`]: { body: courseResults([COURSES[2], COURSES[3]]) } } })
    );
    snap();
    await click(button('Por Curso'));
    return snap();
  });

  pinned('B8g. «Por Curso» with no courses', async () => {
    await draw(directivo({ fetch: { [`GET ${COURSE_RESULTS}`]: { body: courseResults([]) } } }));
    snap();
    await click(button('Por Curso'));
    return snap();
  });

  pinned('B8h. sparse answer: no school name, no year, no expected level, no overall label, unknown area', async () => {
    await draw(
      directivo({
        fetch: {
          [`GET ${SCHOOL_RESULTS}`]: {
            body: {
              success: true,
              results: {
                byArea: { area_inventada: area('area_inventada', 'Área inventada', 12.5, 7, 1) },
                overall: { avgScore: 12.5, totalInstances: 1 },
              },
            },
          },
          [`GET ${COURSE_RESULTS}`]: { body: { success: true } },
        },
      })
    );
    const first = snap();
    await click(button('Por Curso'));
    return [...first, ...snap()];
  });

  // The frame's logout and the page's hooks
  pinned('B9. the frame\'s logout: signOut, then /login', async () => {
    await draw(directivo());
    snap();
    await call(() => lastProps('MainLayout').onLogout());
    return snap();
  });

  pinned('B10a. the page component\'s hooks, in order (a hook added, removed or moved changes this)', async () => {
    await draw(directivo());
    return [hookSignature(view.container, DirectivoDashboardPage), ...snap()];
  });

  pinned('B10b. the chooser\'s hooks and one mount: one getSession, one role read, one avatar read', async () => {
    await draw(admin());
    return [hookSignature(view.container, DirectivoDashboardPage), ...snap()];
  });
});

digestsFileHolds(37);
