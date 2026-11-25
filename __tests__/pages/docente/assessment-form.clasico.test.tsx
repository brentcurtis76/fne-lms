// @vitest-environment jsdom
/**
 * Redesign 6, area Gestor de Cambio, release GC1, step 0: today's docente registro
 * (`pages/docente/assessments/[instanceId]/index.tsx`) pinned BEFORE its data code moves into a
 * hook and its markup into the classic view.
 *
 * Each case renders the page's default export with everything outside the page replaced by fakes
 * this file controls, and keeps ONE digest (see `__tests__/helpers/pin.ts`) of two things
 * together: (a) the rendered markup of the whole page, serialised as Vitest serialises a snapshot,
 * and (b) the ordered log of what the page asked for (every `fetch` with its address, method,
 * headers and body; every read of a response's body, read once as a real one; every Supabase read
 * with its table, columns and filters; every `auth.*` call; every router push and event
 * subscription, emit and listener outcome; every toast; the browser's confirmation question; the
 * page's own error lines; every read and write of the browser's storage), from the first render to
 * the settled screen and after each action of a case. If a case fails, the registro changed: what
 * it draws, what it asks for, or in which order.
 *
 * To see a case's text set GC_REGISTRO_CLASICO_SHOW to its name (or `all`), with
 * GC_REGISTRO_CLASICO_OUT naming a scratch folder. To accept a change ON PURPOSE set
 * GC_REGISTRO_CLASICO_ACCEPT to its name (or `all`). Nothing is accepted without that variable.
 *
 * The machine does not reach the pin: the time zone is fixed to UTC below before any date is made,
 * the clock and the timers are fake in every case (the draft session's 2 s autosave, its 5 s retry
 * and its 15 s abort run only when a case advances them), and the draft session's tab id is fixed.
 *
 * Every person, school, course and address below is invented. Components the page only places are
 * replaced by markers that print the props the page gives them; the module cards keep the
 * functions the page gives them, and the cases call them as a person answering would.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterAll, afterEach, beforeEach, describe, it, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';

const ORIGINAL_TZ = vi.hoisted(() => {
  const before = process.env.TZ;
  process.env.TZ = 'UTC';
  return before;
});

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'assessment-form.clasico.digests.json'), 'GC_REGISTRO_CLASICO');

// ── The fakes. ──

type Answer = { status?: number; body?: unknown } | 'reject' | 'pending' | 'hold';
type StorageMode = 'ok' | 'throw-write' | 'throw-all';

interface Scenario {
  session: any | null;
  /** Answers per `METHOD address`; a list is consumed in order and its last one repeats. */
  fetch?: Record<string, Answer | Answer[]>;
  confirm?: boolean;
  storage?: StorageMode;
  /** Storage entries present before the page opens. */
  stored?: Record<string, string>;
}

const mocks = vi.hoisted(() => ({
  scenario: null as any,
  log: [] as unknown[],
  props: {} as Record<string, any>,
  cards: {} as Record<string, any>,
  held: [] as Array<{ key: string; release: (answer?: unknown) => void }>,
  handlers: new Map<string, Set<(...args: any[]) => void>>(),
  router: {
    asPath: '/docente/assessments/inst-inventada-1',
    pathname: '/docente/assessments/[instanceId]',
    query: {} as Record<string, string>,
    push: null as any,
    events: null as any,
  },
}));

function log(entry: unknown) {
  mocks.log.push(entry);
}
const S = (): Scenario => mocks.scenario as Scenario;

/** Calls the router's listeners as Next does; a listener that throws is written down. */
function fire(name: string, ...args: unknown[]) {
  for (const fn of [...(mocks.handlers.get(name) ?? [])]) {
    try {
      fn(...args);
      log({ 'listener returned': name });
    } catch (error) {
      log({ 'listener threw': name, message: error instanceof Error ? error.message : String(error) });
    }
  }
}

mocks.router.push = vi.fn((url: unknown, ...rest: unknown[]) => {
  log(rest.length === 0 ? { 'router.push': url } : { 'router.push': url, rest });
  fire('routeChangeStart', url, { shallow: false });
  return Promise.resolve(true);
});
mocks.router.events = {
  on: vi.fn((name: string, fn: (...args: any[]) => void) => {
    log(`router.events.on: ${String(name)}`);
    if (!mocks.handlers.has(name)) mocks.handlers.set(name, new Set());
    mocks.handlers.get(name)!.add(fn);
  }),
  off: vi.fn((name: string, fn: (...args: any[]) => void) => {
    log(`router.events.off: ${String(name)}`);
    mocks.handlers.get(name)?.delete(fn);
  }),
  emit: vi.fn((name: string, error: unknown, ...rest: unknown[]) => {
    log({
      'router.events.emit': name,
      error: error instanceof Error ? error.message : String(error),
      rest: describeProps({ rest }),
    });
  }),
};

/** Props as text: functions, elements and `undefined` are named, so `undefined`, `null` and a text differ. */
function describeProps(props: Record<string, unknown>): string {
  const rest = { ...props };
  delete rest.children;
  return JSON.stringify(rest, (_key, value) => {
    if (value === undefined) return '«undefined»';
    if (typeof value === 'function') return '«function»';
    if (value instanceof Set) return { set: [...value] };
    if (React.isValidElement(value)) {
      const type: any = value.type;
      const name = typeof type === 'string' ? type : type?.displayName || type?.name || '«anonymous»';
      return { element: name, props: value.props };
    }
    return value;
  });
}

function marker(name: string, withChildren = false) {
  return function Marker(props: any) {
    mocks.props[name] = props;
    return (
      <div data-marker={name} data-props={describeProps(props)}>
        {withChildren ? props.children : null}
      </div>
    );
  };
}

function ModuleCardMarker(props: any) {
  mocks.cards[props.module?.id] = props;
  return <div data-marker="ModuleCard" data-props={describeProps(props)} />;
}

function query(table: string): any {
  const ops: unknown[][] = [];
  const answer = () => {
    log({ supabase: table, ops });
    if (table === 'profiles') return Promise.resolve({ data: { avatar_url: 'https://example.invalid/avatar-inventado.png' }, error: null });
    return Promise.resolve({ data: null, error: null });
  };
  const q: any = {};
  for (const method of ['select', 'eq', 'in', 'order', 'neq', 'is', 'limit', 'match', 'filter', 'or', 'not']) {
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
};

vi.mock('next/router', () => ({ useRouter: () => mocks.router }));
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
vi.mock('@/components/layout/MainLayout', () => ({ default: marker('MainLayout', true) }));
vi.mock('@/components/layout/FunctionalPageHeader', () => ({
  default: marker('FunctionalPageHeader'),
  ResponsiveFunctionalPageHeader: marker('ResponsiveFunctionalPageHeader', true),
  MobileFunctionalPageHeader: marker('MobileFunctionalPageHeader'),
}));
vi.mock('@/components/tutorials/HelpButton', () => ({ default: marker('HelpButton') }));
vi.mock('@/components/assessment', () => ({ ModuleCard: ModuleCardMarker }));

import AssessmentResponseForm from '@/pages/docente/assessments/[instanceId]';

/**
 * The hooks of the page's own component, in order, read from React's fiber (React 18): a custom
 * hook makes no fiber of its own, so whatever hooks the page calls, directly or through a hook of
 * its own, are listed here; a view drawn below the page has a fiber of its own and is not.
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

// ── Invented data. ──

const NOW = new Date('2026-11-19T15:00:00Z');
const USER = { id: 'docente-inventado-1', email: 'docente@example.invalid' };
const SESSION = { access_token: 'synthetic-token-docente', user: USER };
const INSTANCE_ID = 'inst-inventada-1';
const GET = `GET /api/docente/assessments/${INSTANCE_ID}`;
const PUT = `PUT /api/docente/assessments/${INSTANCE_ID}/responses`;
const POST = `POST /api/docente/assessments/${INSTANCE_ID}/submit`;
const DRAFT_PREFIX = `fne:assessment-draft:v1:${USER.id}:${INSTANCE_ID}:`;

const IND_A = 'ind-a';
const IND_B = 'ind-b';
const IND_C = 'ind-c';
const IND_D = 'ind-d';
const IND_E = 'ind-e';

const MODULE_1 = {
  id: 'mod-1',
  name: 'Práctica Inventada Uno',
  displayOrder: 1,
  weight: 1,
  objectiveId: 'obj-1',
  indicators: [
    { id: IND_A, code: 'A', name: 'Indicador Inventado A', category: 'cobertura', displayOrder: 1, weight: 1 },
    { id: IND_B, code: 'B', name: 'Indicador Inventado B', category: 'frecuencia', displayOrder: 2, weight: 1 },
    { id: IND_C, code: 'C', name: 'Indicador Inventado C', category: 'profundidad', displayOrder: 3, weight: 1 },
  ],
};
const MODULE_2 = {
  id: 'mod-2',
  name: 'Práctica Inventada Dos',
  displayOrder: 2,
  weight: 1,
  objectiveId: 'obj-1',
  indicators: [
    { id: IND_D, code: 'D', name: 'Indicador Inventado D', category: 'traspaso', displayOrder: 1, weight: 1 },
    { id: IND_E, code: 'E', name: 'Indicador Inventado E', category: 'detalle', displayOrder: 2, weight: 1 },
    { id: 'ind-f', code: 'F', name: 'Indicador Inactivo F', category: 'profundidad', displayOrder: 3, weight: 1, isActiveThisYear: false },
  ],
};

const ALL_ANSWERED = {
  [IND_A]: { coverageValue: true },
  [IND_B]: { frequencyValue: 2, frequencyUnit: 'semana' },
  [IND_C]: { profundityLevel: 3 },
  [IND_D]: { subResponses: { evidence_link: 'https://example.invalid/evidencia' } },
  [IND_E]: { subResponses: { selected_options: ['opción inventada'] } },
};

function payload(over: {
  status?: string;
  assignee?: Record<string, unknown>;
  responses?: Record<string, unknown>;
  flat?: boolean;
  emptyObjective?: boolean;
  instance?: Record<string, unknown>;
  template?: unknown;
} = {}) {
  const objectives = [
    { id: 'obj-1', name: 'Objetivo Inventado', description: 'Descripción inventada del objetivo', displayOrder: 1, weight: 1, modules: [MODULE_1, MODULE_2] },
    ...(over.emptyObjective ? [{ id: 'obj-2', name: 'Objetivo Vacío', displayOrder: 2, weight: 1, modules: [] }] : []),
  ];
  return {
    success: true,
    instance: {
      id: INSTANCE_ID,
      transformationYear: 2,
      generationType: 'GI',
      status: over.status ?? 'in_progress',
      courseInfo: { gradeLevel: '3_basico', courseName: '3° Básico Inventado' },
      ...(over.instance ?? {}),
    },
    assignee: { canEdit: true, canSubmit: true, hasStarted: true, hasSubmitted: false, ...(over.assignee ?? {}) },
    template: over.template === undefined ? { id: 'tpl-1', version: '1.0.0', name: 'Plantilla Inventada', area: 'evaluacion' } : over.template,
    objectives: over.flat ? [] : objectives,
    modules: [MODULE_1, MODULE_2],
    responses: over.responses ?? {},
    progress: { total: 5, answered: 0, percentage: 0 },
  };
}

// ── The fetch fake. ──

function respond(key: string, answer: { status?: number; body?: unknown }) {
  const status = answer.status ?? 200;
  let used = false;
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
      return Promise.resolve(answer.body);
    },
  };
}

function defaultAnswer(key: string, init: Record<string, unknown> | undefined): { status?: number; body?: unknown } {
  if (key === GET) return { body: payload() };
  if (key === PUT) {
    const sent = JSON.parse(String(init?.body ?? '{}')).responses?.length ?? 0;
    return { body: { success: true, saved: sent } };
  }
  if (key === POST) return { body: { success: true, completedAt: '2026-11-19T15:00:05.000Z' } };
  return { status: 404, body: { error: `unexpected ${key}` } };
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
  const other = init ? Object.keys(init).filter((k) => !['method', 'headers', 'body'].includes(k)) : [];
  if (other.length > 0) entry.other = other.map((k) => `${k}: ${init![k]?.constructor?.name ?? typeof init![k]}`);
  if (args.length > 1) entry.more = describeProps({ args: args.slice(1) });
  log(entry);
  const key = `${method} ${url}`;
  const given = S().fetch?.[key];
  let answer: Answer | undefined;
  if (Array.isArray(given)) answer = given.length > 1 ? given.shift()! : given[0];
  else answer = given;
  if (answer === undefined) answer = defaultAnswer(key, init);
  if (answer === 'reject') return Promise.reject(new TypeError('Synthetic network failure'));
  if (answer === 'pending') return new Promise(() => {});
  if (answer === 'hold') {
    return new Promise((resolve) => {
      mocks.held.push({
        key,
        release: (over?: unknown) => {
          log({ released: key });
          resolve(respond(key, (over as any) ?? defaultAnswer(key, init)));
        },
      });
    });
  }
  return Promise.resolve(respond(key, answer));
}

// ── The storage fake: every read and write written down; it can refuse writes or everything. ──

function makeStorage(mode: StorageMode, initial: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial));
  const refuse = (what: string) => {
    log({ storage: what, threw: 'Synthetic storage failure' });
    throw new Error('Synthetic storage failure');
  };
  return {
    get length() {
      if (mode === 'throw-all') refuse('length');
      log({ storage: 'length', value: map.size });
      return map.size;
    },
    key(i: number) {
      if (mode === 'throw-all') refuse(`key(${i})`);
      const value = [...map.keys()][i] ?? null;
      log({ storage: 'key', i, value });
      return value;
    },
    getItem(k: string) {
      if (mode === 'throw-all') refuse(`getItem ${k}`);
      const value = map.has(k) ? map.get(k)! : null;
      log({ storage: 'getItem', key: k, value });
      return value;
    },
    setItem(k: string, v: string) {
      if (mode !== 'ok') refuse(`setItem ${k}`);
      log({ storage: 'setItem', key: k, value: v });
      map.set(k, String(v));
    },
    removeItem(k: string) {
      if (mode !== 'ok') refuse(`removeItem ${k}`);
      log({ storage: 'removeItem', key: k });
      map.delete(k);
    },
    clear() {
      log({ storage: 'clear' });
      map.clear();
    },
  };
}

// ── Drawing and acting. ──

async function settle() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      for (let j = 0; j < 10; j += 1) await Promise.resolve();
    });
  }
}

let view: ReturnType<typeof render>;
async function draw(scenario: Scenario) {
  mocks.scenario = scenario;
  Object.defineProperty(globalThis, 'localStorage', {
    value: makeStorage(scenario.storage ?? 'ok', scenario.stored ?? {}),
    configurable: true,
    writable: true,
  });
  view = render(<AssessmentResponseForm />);
  await settle();
}
function snap(): string[] {
  const out = [serialise(view.asFragment()), serialise(mocks.log)];
  mocks.log = [];
  return out;
}
const $ = (selector: string) => document.querySelector(selector) as HTMLElement | null;
const byTestId = (id: string) => $(`[data-testid="${id}"]`);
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
async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  await settle();
}
/** Answers as the module card would: the page's own handler, with the card's arguments. */
const answer = (moduleId: string, indicatorId: string, field: string, value: unknown) =>
  call(() => mocks.cards[moduleId].onResponseChange(indicatorId, field, value));
async function release(over?: unknown) {
  const next = mocks.held.shift();
  if (!next) throw new Error('nothing held');
  await call(() => next.release(over));
}
async function windowEvent(name: string) {
  const event = new window.Event(name, { cancelable: true });
  await call(() => window.dispatchEvent(event));
  log({ [`${name} defaultPrevented`]: event.defaultPrevented });
}

const docente = (over: Partial<Scenario> = {}): Scenario => ({ session: SESSION, confirm: true, ...over });

let consoleError: { mockRestore: () => void } | null = null;
let tab = 0;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(NOW);
  mocks.log = [];
  mocks.props = {};
  mocks.cards = {};
  mocks.held = [];
  mocks.handlers = new Map();
  mocks.router.query = { instanceId: INSTANCE_ID };
  tab = 0;
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('crypto', {
    randomUUID: () => `tab-inventada-${++tab}`,
    getRandomValues: (array: Uint32Array) => array,
  });
  vi.stubGlobal(
    'confirm',
    vi.fn((...args: unknown[]) => {
      const reply = S().confirm ?? true;
      log({ confirm: args, answer: reply });
      return reply;
    })
  );
  consoleError = vi.spyOn(console, 'error').mockImplementation((first: unknown, second?: unknown) => {
    if (typeof first === 'string' && !first.startsWith('Warning:')) {
      log({ 'console.error': first, detail: second instanceof Error ? second.message : String(second) });
    }
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  consoleError?.mockRestore();
  consoleError = null;
});

afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe('the machine does not reach the pin', () => {
  it('the time zone fixed at the top of this file took (UTC), and the page reads the fake storage', async () => {
    const day = new Date('2026-09-01T23:30:00Z').getDate();
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (day !== 1 || zone !== 'UTC') throw new Error(`The time zone of this test process is not UTC (day ${day}, zone ${zone}).`);
    const fake = makeStorage('ok', {});
    Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
    if (window.localStorage !== (fake as unknown)) throw new Error('window.localStorage is not the fake storage');
  });
});

// ── The cases. ──

const STORED_DRAFT = {
  [`${DRAFT_PREFIX}tab-anterior`]: JSON.stringify({
    version: 1,
    savedAt: '2026-11-18T22:10:00.000Z',
    answers: { [IND_A]: { coverageValue: true }, [IND_C]: { profundityLevel: 2 } },
  }),
};

describe("today's docente registro (pinned before GC1)", () => {
  pinned('P-A1. no session: sent to /login, «Cargando...», no instance request', async () => {
    await draw(docente({ session: null }));
    return snap();
  });

  pinned('P-A1b. session pending, and a router without instanceId', async () => {
    await draw(docente({ session: 'pending' }));
    const first = snap();
    cleanup();
    mocks.router.query = {};
    await draw(docente());
    return [...first, ...snap()];
  });

  pinned('P-A2. opening: getSession, avatar, one GET; the first module expanded', async () => {
    await draw(docente());
    return snap();
  });

  pinned('P-A3a. load error with an error text; «Reintentar carga» repeats the GET once', async () => {
    await draw(docente({ fetch: { [GET]: [{ status: 500, body: { error: 'Falla inventada del servidor' } }, { body: payload() }] } }));
    const first = snap();
    await click(byTestId('retry-assessment-load'));
    return [...first, ...snap()];
  });

  pinned('P-A3b. load rejected, and non-ok without an error text', async () => {
    await draw(docente({ fetch: { [GET]: 'reject' } }));
    const first = snap();
    cleanup();
    await draw(docente({ fetch: { [GET]: { status: 404, body: {} } } }));
    return [...first, ...snap()];
  });

  pinned('P-A4. loading held: GET pending', async () => {
    await draw(docente({ fetch: { [GET]: 'pending' } }));
    return snap();
  });

  pinned('P-A5a. a draft found in storage: locked; recovered; a PUT 2 s later; the journal removed', async () => {
    await draw(docente({ stored: { ...STORED_DRAFT } }));
    const first = snap();
    await answer('mod-1', IND_B, 'frequencyValue', 4);
    const ignored = snap();
    await click(byTestId('recover-assessment-draft'));
    const recovered = snap();
    await advance(1999);
    const before = snap();
    await advance(1);
    return [...first, ...ignored, ...recovered, ...before, ...snap()];
  });

  pinned('P-A5b. a draft found in storage: discarded, the key removed', async () => {
    await draw(docente({ stored: { ...STORED_DRAFT } }));
    snap();
    await click(byTestId('discard-assessment-drafts'));
    return snap();
  });

  pinned('P-A5c. an unreadable and a foreign journal in storage', async () => {
    await draw(
      docente({
        stored: {
          [`${DRAFT_PREFIX}tab-rota`]: '{no es json',
          [`${DRAFT_PREFIX}tab-ajena`]: JSON.stringify({ version: 1, savedAt: '2026-11-18T10:00:00.000Z', answers: { 'ind-desconocido': { coverageValue: true } } }),
          'otra-clave-inventada': 'x',
        },
      })
    );
    return snap();
  });

  pinned('P-A6. answering: storage in the same event, nothing before 2 s, one PUT at 2 s, «Último guardado»', async () => {
    await draw(docente());
    const first = snap();
    await answer('mod-1', IND_A, 'coverageValue', true);
    const answered = snap();
    await answer('mod-1', IND_B, 'frequencyValue', 3);
    const second = snap();
    await advance(1999);
    const before = snap();
    await advance(1);
    return [...first, ...answered, ...second, ...before, ...snap()];
  });

  pinned('P-A7a. save refused (422 with details): the refusal list with indicator names', async () => {
    await draw(
      docente({
        fetch: {
          [PUT]: { status: 422, body: { error: 'Validación inventada', details: [`Indicador ${IND_A}: valor inventado no válido`, 'Indicador ind-zzz: otro motivo', 'Motivo general inventado'] } },
        },
      })
    );
    snap();
    await answer('mod-1', IND_A, 'coverageValue', true);
    await advance(2000);
    const refused = snap();
    await advance(60000);
    const noRetry = snap();
    await click(byTestId('assessment-save-button'));
    return [...refused, ...noRetry, ...snap()];
  });

  pinned('P-A7b. save failed 500: the message and a retry at 5 s; then 10 s', async () => {
    await draw(docente({ fetch: { [PUT]: [{ status: 500, body: { error: 'Error inventado al guardar' } }, { status: 500, body: {} }, { body: { success: true, saved: 1 } }] } }));
    snap();
    await answer('mod-1', IND_A, 'coverageValue', true);
    await advance(2000);
    const failed = snap();
    await advance(4999);
    const before = snap();
    await advance(1);
    const retried = snap();
    await advance(10000);
    return [...failed, ...before, ...retried, ...snap()];
  });

  pinned('P-A7c. partial save (200 with errors), 400 without details, and a rejected PUT', async () => {
    await draw(
      docente({
        fetch: {
          [PUT]: [
            { body: { success: true, saved: 0, errors: [`Indicador ${IND_B}: parcial inventado`] } },
            { status: 400, body: {} },
            'reject',
          ],
        },
      })
    );
    snap();
    await answer('mod-1', IND_B, 'frequencyValue', 3);
    await advance(2000);
    const partial = snap();
    await click(byTestId('assessment-save-button'));
    const bare = snap();
    await click(byTestId('assessment-save-button'));
    return [...partial, ...bare, ...snap()];
  });

  pinned('P-A8. storage throws: the storage warning (writes refused; everything refused)', async () => {
    await draw(docente({ storage: 'throw-write' }));
    const first = snap();
    await answer('mod-1', IND_A, 'coverageValue', true);
    const answered = snap();
    cleanup();
    await draw(docente({ storage: 'throw-all' }));
    return [...first, ...answered, ...snap()];
  });

  pinned('P-A9. «Guardar»: one PUT, the timer cleared; failing with and without a refusal', async () => {
    await draw(docente({ fetch: { [PUT]: [{ body: { success: true, saved: 1 } }, { status: 503, body: {} }, { status: 422, body: { details: [`Indicador ${IND_C}: inventado`] } }] } }));
    snap();
    await answer('mod-1', IND_A, 'coverageValue', true);
    await click(byTestId('assessment-save-button'));
    const saved = snap();
    await advance(3000);
    const nothingMore = snap();
    await answer('mod-1', IND_C, 'profundityLevel', 1);
    await click(byTestId('assessment-save-button'));
    const failed = snap();
    await click(byTestId('assessment-save-button'));
    return [...saved, ...nothingMore, ...failed, ...snap()];
  });

  pinned('P-A10a. «Enviar» → confirm box → cancel; then confirm: PUT, then POST after the PUT answered, «Registro completado»', async () => {
    await draw(docente({ fetch: { [GET]: { body: payload({ responses: ALL_ANSWERED }) }, [PUT]: 'hold' } }));
    const first = snap();
    await answer('mod-1', IND_C, 'profundityLevel', 4);
    await click(byTestId('assessment-submit-button'));
    const box = snap();
    await click(byTestId('assessment-submit-cancel'));
    const cancelled = snap();
    await click(byTestId('assessment-submit-button'));
    await click(byTestId('assessment-submit-confirm-button'));
    const sending = snap();
    await release();
    return [...first, ...box, ...cancelled, ...sending, ...snap()];
  });

  pinned('P-A10b. «Enviar» with the save failing: toast, no POST', async () => {
    await draw(docente({ fetch: { [GET]: { body: payload({ responses: ALL_ANSWERED }) }, [PUT]: { status: 500, body: { error: 'Error inventado' } } } }));
    snap();
    await answer('mod-1', IND_C, 'profundityLevel', 4);
    await click(byTestId('assessment-submit-button'));
    await click(byTestId('assessment-submit-confirm-button'));
    const failed = snap();
    await advance(3000);
    return [...failed, ...snap()];
  });

  pinned('P-A10c. «Enviar» refused: missingCount, an error text, none, and rejected', async () => {
    await draw(
      docente({
        fetch: {
          [GET]: { body: payload({ responses: ALL_ANSWERED }) },
          [POST]: [{ status: 400, body: { missingCount: 3 } }, { status: 409, body: { error: 'Error inventado al enviar' } }, { status: 500, body: {} }, 'reject'],
        },
      })
    );
    const out: string[] = [...snap()];
    for (let i = 0; i < 4; i += 1) {
      await click(byTestId('assessment-submit-button'));
      await click(byTestId('assessment-submit-confirm-button'));
      out.push(...snap());
    }
    return out;
  });

  pinned('P-A10d. «Enviar» with a PUT already in flight: one PUT waits, then the rest, then the POST', async () => {
    await draw(docente({ fetch: { [GET]: { body: payload({ responses: ALL_ANSWERED }) }, [PUT]: ['hold', { body: { success: true, saved: 1 } }] } }));
    snap();
    await answer('mod-1', IND_C, 'profundityLevel', 4);
    await advance(2000);
    const inFlight = snap();
    await answer('mod-1', IND_B, 'frequencyValue', 5);
    await click(byTestId('assessment-submit-button'));
    await click(byTestId('assessment-submit-confirm-button'));
    const waiting = snap();
    await release({ body: { success: true, saved: 1 } });
    return [...inFlight, ...waiting, ...snap()];
  });

  pinned('P-A10e. «Enviar» disabled below 100 %', async () => {
    await draw(docente({ fetch: { [GET]: { body: payload({ responses: { [IND_A]: { coverageValue: true } } }) } } }));
    const first = snap();
    await click(byTestId('assessment-submit-button'));
    return [...first, ...snap()];
  });

  pinned('P-A11. «Volver a registros»: pending → PUT then push, no confirm; failing → toast, no push; nothing pending → push', async () => {
    await draw(docente({ fetch: { [PUT]: ['hold', { status: 500, body: {} }] } }));
    snap();
    await answer('mod-1', IND_A, 'coverageValue', true);
    await click(byTestId('assessment-back-button'));
    const leaving = snap();
    await release();
    const left = snap();
    await answer('mod-1', IND_C, 'profundityLevel', 2);
    await click(byTestId('assessment-back-button'));
    const failed = snap();
    cleanup();
    await draw(docente());
    snap();
    await click(byTestId('assessment-back-button'));
    return [...leaving, ...left, ...failed, ...snap()];
  });

  pinned('P-A12. routeChangeStart: pending and answered no, pending and answered yes, nothing pending', async () => {
    await draw(docente({ confirm: false }));
    const first = snap();
    await call(() => fire('routeChangeStart', '/docente/assessments', { shallow: false }));
    const nothingPending = snap();
    await answer('mod-1', IND_A, 'coverageValue', true);
    snap();
    await call(() => fire('routeChangeStart', '/dashboard', { shallow: false }));
    const no = snap();
    mocks.scenario.confirm = true;
    await call(() => fire('routeChangeStart', '/dashboard', { shallow: false }));
    return [...first, ...nothingPending, ...no, ...snap()];
  });

  pinned('P-A13. beforeunload prevented only while pending; online saves only while pending', async () => {
    await draw(docente());
    snap();
    await windowEvent('beforeunload');
    await windowEvent('online');
    const none = snap();
    await answer('mod-1', IND_A, 'coverageValue', true);
    snap();
    await windowEvent('beforeunload');
    const pending = snap();
    await windowEvent('online');
    return [...none, ...pending, ...snap()];
  });

  pinned('P-A14a. completed', async () => {
    await draw(docente({ fetch: { [GET]: { body: payload({ status: 'completed', responses: ALL_ANSWERED }) } } }));
    return snap();
  });

  pinned('P-A14b. archived', async () => {
    await draw(docente({ fetch: { [GET]: { body: payload({ status: 'archived' }) } } }));
    const first = snap();
    await answer('mod-1', IND_A, 'coverageValue', true);
    return [...first, ...snap()];
  });

  pinned('P-A14c. read-only (canEdit false) and «Sin autorización para enviar» (canSubmit false)', async () => {
    await draw(docente({ fetch: { [GET]: { body: payload({ assignee: { canEdit: false } }) } } }));
    const first = snap();
    await answer('mod-1', IND_A, 'coverageValue', true);
    const ignored = snap();
    cleanup();
    await draw(docente({ fetch: { [GET]: { body: payload({ assignee: { canSubmit: false } }) } } }));
    return [...first, ...ignored, ...snap()];
  });

  pinned('P-A14d. plain modules, an objective with no modules, pending status and missing labels', async () => {
    await draw(docente({ fetch: { [GET]: { body: payload({ flat: true }) } } }));
    const flat = snap();
    cleanup();
    await draw(docente({ fetch: { [GET]: { body: payload({ emptyObjective: true, status: 'pending' }) } } }));
    const empty = snap();
    cleanup();
    await draw(
      docente({
        fetch: {
          [GET]: {
            body: payload({
              status: 'desconocido',
              template: null,
              instance: { generationType: 'XX', courseInfo: { gradeLevel: 'nivel_raro' }, transformationYear: null },
            }),
          },
        },
      })
    );
    return [...flat, ...empty, ...snap()];
  });

  pinned('P-A14e. module toggles, and the layout marker: sign-out', async () => {
    await draw(docente());
    snap();
    await call(() => mocks.cards['mod-2'].onToggle());
    await call(() => mocks.cards['mod-1'].onToggle());
    const toggled = snap();
    await call(() => mocks.props.MainLayout.onLogout());
    return [...toggled, ...snap()];
  });

  pinned('P-A15. mount count and the page component’s hooks, in order', async () => {
    await draw(docente());
    const first = snap();
    view.rerender(<AssessmentResponseForm />);
    await settle();
    return [hookSignature(view.container, AssessmentResponseForm), ...first, ...snap()];
  });
});

digestsFileHolds(29);
