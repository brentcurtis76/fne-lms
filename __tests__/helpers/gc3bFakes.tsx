/**
 * Release GC3, part B (redesign, Gestor de Cambio): the fakes the tests of «Plan de Migración», «Cuestionario
 * Transversal» (the context edit page) and «Resumen Respuestas» share.
 *
 * Everything outside the page is replaced by a fake that writes down, in order, what the page asked for: every
 * `auth.*` call, every Supabase read or write with its table and every method of its chain, every `fetch` with its
 * address and options, every router push or replace, every toast. The frame (`MainLayout`) and today's header are
 * markers that print the props the page gives them and read nothing (the frame's own reads are excluded by
 * construction, gc3.md D7). The tests mock their modules with these, through `vi.mock(..., async () => (await
 * import('../helpers/gc3bFakes')).X)`, so one state is shared by the fakes and the test.
 *
 * Every person, school, course and address here is invented.
 */
import React from 'react';
import { act } from '@testing-library/react';

export type Row = { data?: unknown; error?: unknown } | 'pending' | 'throw';
export type Answer = { status?: number; body?: unknown } | 'pending' | 'throw';

export interface Scenario {
  /** What `auth.getSession` answers: a session, `null`, or 'pending'. */
  session: any | null | 'pending';
  /** The router's query. */
  query?: Record<string, string>;
  /** The router's pathname. */
  pathname?: string;
  /** The answer of a Supabase request, by table (the request's methods so far are given). */
  table?: (table: string, ops: unknown[][]) => Row;
  /** The answer of a fetch, by `METHOD address`. */
  fetch?: (key: string, init: Record<string, unknown> | undefined) => Answer;
}

export const fx = {
  scenario: { session: null } as Scenario,
  log: [] as unknown[],
  /** Each render of the frame marker: its props without children. */
  frames: [] as Array<Record<string, unknown>>,
  /** Mounts of the frame marker. */
  frameMounts: 0,
  version: 0,
  listeners: new Set<() => void>(),
  router: null as any,
};

export function log(entry: unknown) {
  fx.log.push(entry);
}

/** Props as text: functions, elements and `undefined` are named, so `undefined`, `null` and a text differ. */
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

// ── Router ──

function makeRouter() {
  const router: any = {
    pathname: fx.scenario.pathname ?? '/',
    asPath: fx.scenario.pathname ?? '/',
    query: { ...(fx.scenario.query ?? {}) },
    isReady: true,
    events: { on: () => {}, off: () => {} },
  };
  router.push = (url: unknown, ...rest: unknown[]) => {
    log(rest.length === 0 ? { 'router.push': url } : { 'router.push': url, rest: describeProps({ rest }) });
    return Promise.resolve(true);
  };
  router.replace = (url: unknown, ...rest: unknown[]) => {
    log(rest.length === 0 ? { 'router.replace': url } : { 'router.replace': url, rest: describeProps({ rest }) });
    return Promise.resolve(true);
  };
  router.back = () => log('router.back');
  router.prefetch = () => Promise.resolve();
  return router;
}

/** The page's `useRouter`: one router object, as Next keeps it while the address does not change. */
export function useFakeRouter() {
  React.useSyncExternalStore(
    (listener: () => void) => {
      fx.listeners.add(listener);
      return () => {
        fx.listeners.delete(listener);
      };
    },
    () => fx.version
  );
  return fx.router;
}

// ── Supabase ──

function settleRow(row: Row): Promise<any> {
  if (row === 'pending') return new Promise(() => {});
  if (row === 'throw') return Promise.reject(new Error('Synthetic read failure'));
  return Promise.resolve({ data: null, error: null, ...row });
}

function query(table: string): any {
  const ops: unknown[][] = [];
  const entry = { supabase: table, ops };
  log(entry);
  const answer = () => settleRow(fx.scenario.table ? fx.scenario.table(table, ops) : { data: null, error: null });
  const q: any = {};
  for (const method of ['select', 'eq', 'in', 'order', 'neq', 'is', 'limit', 'match', 'filter', 'or', 'not', 'gte', 'lte',
    'insert', 'update', 'upsert', 'delete', 'range']) {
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

export const client: any = {
  auth: {
    getSession: (...args: unknown[]) => {
      log(args.length === 0 ? 'auth.getSession' : { 'auth.getSession': args });
      const next = fx.scenario.session;
      if (next === 'pending') return new Promise(() => {});
      return Promise.resolve({ data: { session: next }, error: null });
    },
    getUser: (...args: unknown[]) => {
      log(args.length === 0 ? 'auth.getUser' : { 'auth.getUser': args });
      const next = fx.scenario.session;
      if (next === 'pending') return new Promise(() => {});
      return Promise.resolve({ data: { user: next?.user ?? null }, error: null });
    },
    signOut: () => {
      log('auth.signOut');
      return Promise.resolve({ error: null });
    },
  },
  from: (table: string) => query(table),
  rpc: (name: string, args?: unknown) => {
    log({ rpc: name, args: describeProps({ args }) });
    return Promise.resolve({ data: null, error: null });
  },
};

// ── fetch ──

function respond(key: string, status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => {
      log(`body read (json) of ${key}`);
      return Promise.resolve(body);
    },
  };
}

export function fakeFetch(input: unknown, init?: Record<string, unknown>) {
  const url = typeof input === 'string' ? input : String(input);
  const method = (init?.method as string | undefined) ?? 'GET';
  const key = `${method} ${url}`;
  log({
    fetch: url,
    method: init?.method ?? '«none»',
    headers: init?.headers ?? '«none»',
    body: init?.body ?? '«none»',
  });
  const answer: Answer = fx.scenario.fetch ? fx.scenario.fetch(key, init) : { status: 404, body: {} };
  if (answer === 'pending') return new Promise(() => {});
  if (answer === 'throw') return Promise.reject(new TypeError('Synthetic: failed to fetch'));
  return Promise.resolve(respond(key, answer.status ?? 200, answer.body ?? {}));
}

// ── toast ──

export const toast: any = Object.assign((message: unknown, ...rest: unknown[]) => log(rest.length === 0 ? { toast: message } : { toast: message, rest: describeProps({ rest }) }), {
  success: (message: unknown, ...rest: unknown[]) =>
    log(rest.length === 0 ? { 'toast.success': message } : { 'toast.success': message, rest: describeProps({ rest }) }),
  error: (message: unknown, ...rest: unknown[]) =>
    log(rest.length === 0 ? { 'toast.error': message } : { 'toast.error': message, rest: describeProps({ rest }) }),
  loading: (message: unknown) => log({ 'toast.loading': message }),
  dismiss: (...args: unknown[]) => log({ 'toast.dismiss': args }),
});

// ── The frame, today's header, Next's link ──

const FRAME_PROPS = ['currentPage', 'pageTitle', 'breadcrumbs', 'isAdmin', 'avatarUrl'];

/** The frame: prints the props the page gives it (the user by id), counts its mounts, reads nothing. */
export function FakeMainLayout(props: any) {
  React.useEffect(() => {
    fx.frameMounts += 1;
  }, []);
  const shown: Record<string, unknown> = { user: props.user ? props.user.id ?? '«user without id»' : props.user ?? '«none»' };
  for (const name of FRAME_PROPS) if (name in props) shown[name] = props[name];
  const other = Object.keys(props).filter((k) => !['children', 'user', 'onLogout', ...FRAME_PROPS].includes(k));
  if (other.length > 0) shown.other = other;
  shown.onLogout = typeof props.onLogout;
  fx.frames.push(shown);
  return (
    <div data-marker="MainLayout" data-props={describeProps(shown)}>
      {props.children}
    </div>
  );
}

/** Today's header (`ResponsiveFunctionalPageHeader`): prints its props. */
export function FakeHeader(props: any) {
  return (
    <div data-marker="ResponsiveFunctionalPageHeader" data-props={describeProps(props)}>
      {props.children}
    </div>
  );
}

/** Next's `Link`: an `<a>` with the address (with `legacyBehavior`, the child `<a>` gets it). */
export const FakeLink = React.forwardRef<HTMLAnchorElement, any>(function FakeLink(
  { href, children, legacyBehavior, passHref, prefetch, shallow, replace, scroll, locale, ...rest },
  ref
) {
  void passHref;
  void prefetch;
  void shallow;
  void replace;
  void scroll;
  void locale;
  const address = typeof href === 'string' ? href : JSON.stringify(href);
  if (legacyBehavior && React.isValidElement(children)) {
    return React.cloneElement(children as React.ReactElement<any>, { href: address });
  }
  return (
    <a ref={ref} href={address} {...rest}>
      {children}
    </a>
  );
});

/**
 * A stand-in for a piece the page only places (the school pieces): it prints the props it is given, and writes
 * down each of its mounts and unmounts in the log, so a test sees where and how often it is mounted.
 */
export function pieceMarker(name: string) {
  return function PieceMarker(props: any) {
    React.useEffect(() => {
      log({ mount: name });
      return () => log({ unmount: name });
    }, []);
    return <div data-marker={name} data-props={describeProps(props)} />;
  };
}

// ── Per test ──

export function reset(scenario: Scenario) {
  fx.scenario = scenario;
  fx.log = [];
  fx.frames = [];
  fx.frameMounts = 0;
  fx.version = 0;
  fx.router = makeRouter();
}

/** Lets every pending promise and effect run. */
export async function settle(rounds = 6) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

/** The log as text, one entry per line. */
export function logText(): string {
  return fx.log.map((entry) => (typeof entry === 'string' ? entry : JSON.stringify(entry))).join('\n');
}

/** Only the page's requests: Supabase, fetch and auth, in order. */
export function requestsText(): string[] {
  return fx.log
    .filter((entry) => typeof entry === 'string' ? entry.startsWith('auth.') : 'supabase' in (entry as any) || 'fetch' in (entry as any))
    .map((entry) => (typeof entry === 'string' ? entry : JSON.stringify(entry)));
}

/**
 * The hooks of the page's own component, in order, read from React's fiber (React 18), as the GC1 pin of the
 * panel does: each hook is written as its kind and, for effects and memos, the length of its dependency list.
 * `useContext` (so `useLook`) makes no entry.
 */
export function hookSignature(container: HTMLElement, component: unknown): string {
  const node = container.querySelector('*') as (Element & Record<string, any>) | null;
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
