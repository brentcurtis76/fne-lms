// @vitest-environment jsdom
/**
 * Redesign 6, area Gestor de Cambio, release GC2, step 0: today's demo registro
 * (`pages/demo/assessments/[templateId]/index.tsx`) pinned BEFORE the page gets its look choice.
 *
 * Each case renders the page's default export with everything outside the page replaced by fakes this
 * file controls, and keeps ONE digest (see `__tests__/helpers/pin.ts`) of two things together: (a) the
 * rendered markup of the whole page, serialised as Vitest serialises a snapshot, and (b) the ordered log
 * of what the page asked for (every `fetch` with its address and options, every read of a response's
 * body, every Supabase read with its table, columns and filters, every `auth.*` call, every router push,
 * every toast, the page's own error lines, every read and write of the browser's session storage), from
 * the first render to the settled screen and after each action of a case. If a case fails, the demo
 * registro changed: what it draws, what it asks for, or in which order.
 *
 * To see a case's text set GC_DEMO_REGISTRO_CLASICO_SHOW to its name (or `all`), with
 * GC_DEMO_REGISTRO_CLASICO_OUT naming a scratch folder. To accept a change ON PURPOSE set
 * GC_DEMO_REGISTRO_CLASICO_ACCEPT to its name (or `all`). Nothing is accepted without that variable.
 *
 * Every person, template and address below is invented. Components the page only places are replaced
 * by markers that print the props the page gives them; the module cards keep the functions the page
 * gives them, and the cases call them as a person answering would.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'demo-registro.clasico.digests.json'), 'GC_DEMO_REGISTRO_CLASICO');

// ── The fakes. ──

type Answer = { status?: number; body?: unknown } | 'reject' | 'pending';
type StorageMode = 'ok' | 'throw-write' | 'throw-all';

interface Scenario {
  session: any | null;
  /** Answers per address; a list is consumed in order and its last one repeats. */
  fetch?: Record<string, Answer | Answer[]>;
  storage?: StorageMode;
  stored?: Record<string, string>;
}

const mocks = vi.hoisted(() => ({
  scenario: null as any,
  log: [] as unknown[],
  props: {} as Record<string, any>,
  cards: {} as Record<string, any>,
  router: {
    asPath: '/demo/assessments/tpl-demo-1',
    pathname: '/demo/assessments/[templateId]',
    query: {} as Record<string, string>,
    push: null as any,
    events: null as any,
  },
}));

function log(entry: unknown) {
  mocks.log.push(entry);
}
const S = (): Scenario => mocks.scenario as Scenario;

mocks.router.push = vi.fn((url: unknown, ...rest: unknown[]) => {
  log(rest.length === 0 ? { 'router.push': url } : { 'router.push': url, rest });
  return Promise.resolve(true);
});
mocks.router.events = {
  on: vi.fn((name: string) => log(`router.events.on: ${String(name)}`)),
  off: vi.fn((name: string) => log(`router.events.off: ${String(name)}`)),
  emit: vi.fn((name: string) => log(`router.events.emit: ${String(name)}`)),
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
    if (table === 'profiles') return Promise.resolve({ data: { avatar_url: 'https://example.invalid/avatar-demo.png' }, error: null });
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

const client: any = {
  auth: {
    getSession: vi.fn((...args: unknown[]) => {
      log(args.length === 0 ? 'auth.getSession' : { 'auth.getSession': args });
      const next = S().session;
      if (next === 'pending') return new Promise(() => {});
      return Promise.resolve({ data: { session: next }, error: null });
    }),
    signOut: vi.fn((...args: unknown[]) => {
      log(args.length === 0 ? 'auth.signOut' : { 'auth.signOut': args });
      return Promise.resolve({ error: null });
    }),
  },
  from: vi.fn((table: string, ...rest: unknown[]) => {
    log(rest.length === 0 ? { 'supabase.from': table } : { 'supabase.from': table, rest: describeProps({ rest }) });
    return query(table);
  }),
};

vi.mock('next/router', () => ({ useRouter: () => mocks.router }));
vi.mock('next/link', () => ({ default: marker('Link', true) }));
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
vi.mock('@/components/assessment', () => ({ ModuleCard: ModuleCardMarker }));

import DemoAssessmentForm from '@/pages/demo/assessments/[templateId]';

/**
 * The hooks of the page's own component, in order, read from React's fiber (React 18): whatever hooks
 * the page calls, directly or through a hook of its own, are listed here.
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

const USER = { id: 'demo-inventado-1', email: 'demo@example.invalid' };
const SESSION = { access_token: 'synthetic-token-demo', user: USER };
const TEMPLATE_ID = 'tpl-demo-1';
const url = (year: number, generation: string) => `/api/demo/assessments/${TEMPLATE_ID}?year=${year}&generationType=${generation}`;
const GET_1_GT = url(1, 'GT');

const MODULE_1 = {
  id: 'mod-1',
  name: 'Práctica Demo Uno',
  description: 'Descripción demo inventada',
  instructions: 'Instrucciones demo inventadas',
  displayOrder: 1,
  weight: 1,
  objectiveId: 'obj-1',
  indicators: [
    { id: 'ind-a', code: 'A', name: 'Indicador Demo A', category: 'cobertura', displayOrder: 1, weight: 1 },
    { id: 'ind-b', code: 'B', name: 'Indicador Demo B', category: 'frecuencia', displayOrder: 2, weight: 1 },
    { id: 'ind-c', code: 'C', name: 'Indicador Demo C', category: 'profundidad', displayOrder: 3, weight: 1 },
  ],
};
const MODULE_2 = {
  id: 'mod-2',
  name: 'Práctica Demo Dos',
  displayOrder: 2,
  weight: 1,
  objectiveId: 'obj-1',
  indicators: [
    { id: 'ind-d', code: 'D', name: 'Indicador Demo D', category: 'traspaso', displayOrder: 1, weight: 1 },
    { id: 'ind-e', code: 'E', name: 'Indicador Demo E', category: 'detalle', displayOrder: 2, weight: 1, detalle_options: ['opción demo'] },
    { id: 'ind-f', code: 'F', name: 'Indicador Demo Inactivo', category: 'profundidad', displayOrder: 3, weight: 1, isActiveThisYear: false },
  ],
};

function payload(over: { flat?: boolean; emptyObjective?: boolean; template?: unknown } = {}) {
  const objectives = [
    { id: 'obj-1', name: 'Objetivo Demo', description: 'Descripción demo del objetivo', displayOrder: 1, weight: 1, modules: [MODULE_1, MODULE_2] },
    ...(over.emptyObjective ? [{ id: 'obj-2', name: 'Objetivo Demo Vacío', displayOrder: 2, weight: 1, modules: [] }] : []),
  ];
  return {
    template: over.template === undefined ? { id: TEMPLATE_ID, name: 'Plantilla Demo Inventada', area: 'evaluacion' } : over.template,
    objectives: over.flat ? [] : objectives,
    modules: [MODULE_1, MODULE_2],
    expectations: [{ indicatorId: 'ind-c', expectedLevel: 2 }],
  };
}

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

function fakeFetch(address: string, ...args: unknown[]) {
  const entry: Record<string, unknown> = { fetch: address };
  if (args.length > 0) entry.more = describeProps({ args });
  log(entry);
  const given = S().fetch?.[address];
  let answer: Answer | undefined;
  if (Array.isArray(given)) answer = given.length > 1 ? given.shift()! : given[0];
  else answer = given;
  if (answer === undefined) answer = address.startsWith(`/api/demo/assessments/${TEMPLATE_ID}?`) ? { body: payload() } : { status: 404, body: { error: `unexpected ${address}` } };
  if (answer === 'reject') return Promise.reject(new TypeError('Synthetic network failure'));
  if (answer === 'pending') return new Promise(() => {});
  return Promise.resolve(respond(address, answer));
}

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
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: makeStorage(scenario.storage ?? 'ok', scenario.stored ?? {}),
    configurable: true,
    writable: true,
  });
  view = render(<DemoAssessmentForm />);
  await settle();
}
function snap(): string[] {
  const out = [serialise(view.asFragment()), serialise(mocks.log)];
  mocks.log = [];
  return out;
}
const $ = (selector: string) => document.querySelector(selector) as HTMLElement | null;
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLElement | undefined;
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
const answer = (moduleId: string, indicatorId: string, field: string, value: unknown) =>
  call(() => mocks.cards[moduleId].onResponseChange(indicatorId, field, value));
async function answerAll() {
  await answer('mod-1', 'ind-a', 'coverageValue', true);
  await answer('mod-1', 'ind-b', 'frequencyValue', 2);
  await answer('mod-1', 'ind-c', 'profundityLevel', 3);
  await answer('mod-2', 'ind-d', 'subResponses', { evidence_link: 'https://example.invalid/evidencia-demo' });
  await answer('mod-2', 'ind-e', 'subResponses', { selected_options: ['opción demo'] });
}

const demo = (over: Partial<Scenario> = {}): Scenario => ({ session: SESSION, ...over });

let consoleError: { mockRestore: () => void } | null = null;
beforeEach(() => {
  mocks.log = [];
  mocks.props = {};
  mocks.cards = {};
  mocks.router.query = { templateId: TEMPLATE_ID };
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  consoleError = vi.spyOn(console, 'error').mockImplementation((first: unknown, second?: unknown) => {
    if (typeof first === 'string' && !first.startsWith('Warning:')) {
      log({ 'console.error': first, detail: second instanceof Error ? second.message : String(second) });
    }
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  consoleError?.mockRestore();
  consoleError = null;
});

describe('the machine does not reach the pin', () => {
  it('the page reads the fake session storage', () => {
    const fake = makeStorage('ok', {});
    Object.defineProperty(globalThis, 'sessionStorage', { value: fake, configurable: true, writable: true });
    if (window.sessionStorage !== (fake as unknown)) throw new Error('window.sessionStorage is not the fake storage');
  });
});

// ── The cases. ──

describe("today's demo registro (pinned before GC2)", () => {
  pinned('P-D1. no session: sent to /login, «Cargando...», no demo request', async () => {
    await draw(demo({ session: null }));
    return snap();
  });

  pinned('P-D1b. session pending, and a router without templateId', async () => {
    await draw(demo({ session: 'pending' }));
    const first = snap();
    cleanup();
    mocks.router.query = {};
    await draw(demo());
    return [...first, ...snap()];
  });

  pinned('P-D2. opening: getSession, storage read, avatar, one GET for year 1 and GT; the first module expanded', async () => {
    await draw(demo());
    return snap();
  });

  pinned('P-D3. load error with an error text, without one, and rejected: toast, the frame with no template', async () => {
    await draw(demo({ fetch: { [GET_1_GT]: { status: 500, body: { error: 'Falla demo inventada' } } } }));
    const first = snap();
    cleanup();
    await draw(demo({ fetch: { [GET_1_GT]: { status: 404, body: {} } } }));
    const second = snap();
    cleanup();
    await draw(demo({ fetch: { [GET_1_GT]: 'reject' } }));
    return [...first, ...second, ...snap()];
  });

  pinned('P-D4. loading held: GET pending', async () => {
    await draw(demo({ fetch: { [GET_1_GT]: 'pending' } }));
    return snap();
  });

  pinned('P-D5. answers restored from session storage; an unreadable entry ignored', async () => {
    await draw(demo({ stored: { [`demo_responses_${TEMPLATE_ID}`]: JSON.stringify({ 'ind-a': { coverageValue: false } }) } }));
    const restored = snap();
    cleanup();
    await draw(demo({ stored: { [`demo_responses_${TEMPLATE_ID}`]: '{no es json' } }));
    const broken = snap();
    cleanup();
    await draw(demo({ storage: 'throw-all' }));
    return [...restored, ...broken, ...snap()];
  });

  pinned('P-D6. year and generation: one GET per change, «Cargando...» while it loads', async () => {
    await draw(demo({ fetch: { [url(3, 'GT')]: 'pending' } }));
    snap();
    fireEvent.change($('#demo-year')!, { target: { value: '2' } });
    await settle();
    const year = snap();
    await click(button('GI'));
    const gi = snap();
    await click(button('GT'));
    const gt = snap();
    fireEvent.change($('#demo-year')!, { target: { value: '3' } });
    await settle();
    return [...year, ...gi, ...gt, ...snap()];
  });

  pinned('P-D7. answering: progress, the gate, 100 % «Todos los indicadores respondidos», «Ver Resultados»', async () => {
    await draw(demo());
    snap();
    await answer('mod-1', 'ind-a', 'coverageValue', false);
    const gated = snap();
    await click(button('Ver Resultados'));
    const disabled = snap();
    await answerAll();
    const full = snap();
    await click(button('Ver Resultados'));
    return [...gated, ...disabled, ...full, ...snap()];
  });

  pinned('P-D8. «Ver Resultados» with the storage refusing: the error toast, no push', async () => {
    await draw(demo({ storage: 'throw-write' }));
    snap();
    await answerAll();
    snap();
    await click(button('Ver Resultados'));
    return snap();
  });

  pinned('P-D9. «Reiniciar»: answers cleared, the toast, the storage untouched', async () => {
    await draw(demo());
    snap();
    await answer('mod-1', 'ind-a', 'coverageValue', true);
    snap();
    await click(button('Reiniciar'));
    return snap();
  });

  pinned('P-D10. plain modules, an objective with no modules, and no template', async () => {
    await draw(demo({ fetch: { [GET_1_GT]: { body: payload({ flat: true }) } } }));
    const flat = snap();
    cleanup();
    await draw(demo({ fetch: { [GET_1_GT]: { body: payload({ emptyObjective: true }) } } }));
    const empty = snap();
    cleanup();
    await draw(demo({ fetch: { [GET_1_GT]: { body: payload({ template: null }) } } }));
    return [...flat, ...empty, ...snap()];
  });

  pinned('P-D11. module toggles, and the layout marker: sign-out', async () => {
    await draw(demo());
    snap();
    await call(() => mocks.cards['mod-2'].onToggle());
    await call(() => mocks.cards['mod-1'].onToggle());
    const toggled = snap();
    await call(() => mocks.props.MainLayout.onLogout());
    return [...toggled, ...snap()];
  });

  pinned('P-D12. mount count and the page component’s hooks, in order', async () => {
    await draw(demo());
    const first = snap();
    view.rerender(<DemoAssessmentForm />);
    await settle();
    return [hookSignature(view.container, DemoAssessmentForm), ...first, ...snap()];
  });
});

digestsFileHolds(13);
