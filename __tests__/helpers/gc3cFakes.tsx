/**
 * Fakes for the tests of release GC3, part C (redesign, Gestor de Cambio): the docente list and results, the demo
 * list and results, and «Preguntas de Contexto». Everything outside the page is replaced here and writes what it is
 * asked into ONE ordered log (`g.log`): every `fetch` with its method, address and body, every read of a response's
 * body, every Supabase read with its table and the chain of methods it called, every `auth.*` call, every router
 * push or replace, every toast, every read and write of the browser storage the page uses, and the page's own error
 * lines. The frame (`MainLayout`) and today's header are markers that print the props the page gives them, so the
 * frame's own reads never happen here: those are the frame's, not the page's (gc3.md D7), and are excluded by
 * construction. Every person, school, template and address below is invented.
 */
import React from 'react';
import { act } from '@testing-library/react';

export type Answer = { status?: number; body?: unknown } | 'pending' | 'reject';

export interface Scenario {
  /** The session's user; `null` = signed out; 'pending' = `getSession` never answers. */
  session: null | 'pending' | { id: string; user_metadata?: Record<string, unknown> };
  /** Answers per `METHOD address` (or per address); a list is consumed in order and its last one repeats. */
  fetch?: Record<string, Answer | Answer[]>;
  /** The avatar the profile read answers; `null` = none. */
  avatar?: string | null;
}

type Listener = () => void;

export const g = {
  scenario: { session: null } as Scenario,
  log: [] as unknown[],
  props: {} as Record<string, any>,
  layoutMounts: 0,
  look: 'clasico' as 'clasico' | 'nuevo',
  lookListeners: new Set<Listener>(),
  router: {
    pathname: '/',
    asPath: '/',
    query: {} as Record<string, string>,
    isReady: true,
    push: (url: unknown, ...rest: unknown[]) => {
      g.log.push(rest.length === 0 ? { 'router.push': url } : { 'router.push': url, rest });
      return Promise.resolve(true);
    },
    replace: (url: unknown, ...rest: unknown[]) => {
      g.log.push(rest.length === 0 ? { 'router.replace': url } : { 'router.replace': url, rest });
      return Promise.resolve(true);
    },
    events: { on: () => {}, off: () => {}, emit: () => {} },
  },
};

export function log(entry: unknown) {
  g.log.push(entry);
}

/** A fresh start for one case: the scenario, the route, an empty log, today's look. */
export function reset(scenario: Scenario, route: { pathname: string; query?: Record<string, string> }) {
  g.scenario = scenario;
  g.log = [];
  g.props = {};
  g.layoutMounts = 0;
  g.look = 'clasico';
  g.router.pathname = route.pathname;
  g.router.query = { ...(route.query ?? {}) };
  g.router.asPath = route.pathname;
}

export function useFakeRouter() {
  return g.router;
}

// ── The look, for the tests that do not run the real provider: a store the page reads, changed by `setLook`. ──

export function useFakeLook() {
  const look = React.useSyncExternalStore(
    (l: Listener) => {
      g.lookListeners.add(l);
      return () => g.lookListeners.delete(l);
    },
    () => g.look
  );
  return { look, setLook: () => {} };
}

export async function setLook(look: 'clasico' | 'nuevo') {
  await act(async () => {
    g.look = look;
    g.lookListeners.forEach((l) => l());
  });
}

// ── Props as text: functions, elements and `undefined` are named, so `undefined`, `null` and a text differ. ──

export function describeProps(props: Record<string, unknown>): string {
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

export function marker(name: string, withChildren = false) {
  return function Marker(props: any) {
    g.props[name] = props;
    return (
      <div data-marker={name} data-props={describeProps(props)}>
        {withChildren ? props.children : null}
      </div>
    );
  };
}

/** The frame: a marker that also counts its mounts (a look swap must not mount it again). */
export function FakeMainLayout(props: any) {
  g.props.MainLayout = props;
  React.useEffect(() => {
    g.layoutMounts += 1;
  }, []);
  return (
    <div data-marker="MainLayout" data-props={describeProps(props)}>
      {props.children}
    </div>
  );
}

/** Next's link: with `legacyBehavior` the child anchor gets the address, as Next does; else a plain anchor. */
export function FakeLink({ children, href, legacyBehavior, ...rest }: any) {
  if (legacyBehavior && React.isValidElement(children)) {
    return React.cloneElement(children as React.ReactElement<{ href?: string }>, { href });
  }
  const { prefetch: _prefetch, scroll: _scroll, shallow: _shallow, replace: _replace, passHref: _passHref, ...anchor } = rest;
  return (
    <a href={href} {...anchor}>
      {children}
    </a>
  );
}

// ── Supabase. ──

function query(table: string): any {
  const ops: unknown[][] = [];
  const answer = () => {
    log({ supabase: table, ops });
    if (table === 'profiles') {
      const avatar = g.scenario.avatar === undefined ? 'https://example.invalid/avatar-inventado.png' : g.scenario.avatar;
      return Promise.resolve({ data: avatar === null ? null : { avatar_url: avatar }, error: null });
    }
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

export const client: any = {
  auth: {
    getSession: (...args: unknown[]) => {
      log(args.length === 0 ? 'auth.getSession' : { 'auth.getSession': args });
      const s = g.scenario.session;
      if (s === 'pending') return new Promise(() => {});
      return Promise.resolve({
        data: { session: s ? { access_token: `synthetic-token-${s.id}`, user: { id: s.id, user_metadata: s.user_metadata ?? {} } } : null },
        error: null,
      });
    },
    signOut: (...args: unknown[]) => {
      log(args.length === 0 ? 'auth.signOut' : { 'auth.signOut': args });
      return Promise.resolve({ error: null });
    },
  },
  from: (table: string, ...rest: unknown[]) => {
    log(rest.length === 0 ? { 'supabase.from': table } : { 'supabase.from': table, rest });
    return query(table);
  },
};

// ── Toasts. ──

export const toast: any = Object.assign((message: unknown) => log({ toast: message }), {
  success: (message: unknown, ...rest: unknown[]) =>
    log(rest.length === 0 ? { 'toast.success': message } : { 'toast.success': message, rest: describeProps({ rest }) }),
  error: (message: unknown, ...rest: unknown[]) =>
    log(rest.length === 0 ? { 'toast.error': message } : { 'toast.error': message, rest: describeProps({ rest }) }),
  loading: (message: unknown) => log({ 'toast.loading': message }),
  dismiss: (...args: unknown[]) => log({ 'toast.dismiss': args }),
});

// ── fetch. ──

function respond(key: string, status: number, body: unknown) {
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
      return Promise.resolve(body);
    },
  };
}

export function fakeFetch(address: string, init?: { method?: string; body?: unknown; headers?: unknown }) {
  const method = init?.method ?? 'GET';
  const key = `${method} ${address}`;
  const entry: Record<string, unknown> = { fetch: key };
  if (init) entry.init = describeProps(init as Record<string, unknown>);
  log(entry);
  const given = g.scenario.fetch?.[key] ?? g.scenario.fetch?.[address];
  let answer: Answer | undefined;
  if (Array.isArray(given)) answer = given.length > 1 ? given.shift()! : given[0];
  else answer = given;
  if (answer === undefined) answer = { status: 404, body: { error: `unexpected ${key}` } };
  if (answer === 'reject') return Promise.reject(new TypeError('Synthetic network failure'));
  if (answer === 'pending') return new Promise(() => {});
  return Promise.resolve(respond(key, answer.status ?? 200, answer.body));
}

// ── Browser storage that writes down every use. ──

export function makeStorage(name: string, initial: Record<string, string> = {}, refuse = false) {
  const map = new Map<string, string>(Object.entries(initial));
  const no = (what: string) => {
    log({ [name]: what, threw: 'Synthetic storage failure' });
    throw new Error('Synthetic storage failure');
  };
  return {
    get length() {
      return map.size;
    },
    key(i: number) {
      return [...map.keys()][i] ?? null;
    },
    getItem(k: string) {
      if (refuse) no(`getItem ${k}`);
      const value = map.has(k) ? map.get(k)! : null;
      log({ [name]: 'getItem', key: k, value });
      return value;
    },
    setItem(k: string, v: string) {
      if (refuse) no(`setItem ${k}`);
      log({ [name]: 'setItem', key: k, value: v });
      map.set(k, String(v));
    },
    removeItem(k: string) {
      if (refuse) no(`removeItem ${k}`);
      log({ [name]: 'removeItem', key: k });
      map.delete(k);
    },
    clear() {
      log({ [name]: 'clear' });
      map.clear();
    },
  };
}

export function installStorage(key: 'localStorage' | 'sessionStorage', initial: Record<string, string> = {}, refuse = false) {
  Object.defineProperty(globalThis, key, { value: makeStorage(key, initial, refuse), configurable: true, writable: true });
}

// ── The page's own error lines, kept in the log (React's warnings are left out). ──

export function keepConsoleErrors(spyOn: (target: Console, name: 'error') => { mockImplementation: (f: (...a: unknown[]) => void) => unknown }) {
  spyOn(console, 'error').mockImplementation((first: unknown, second?: unknown) => {
    if (typeof first === 'string' && !first.startsWith('Warning:')) {
      log({ 'console.error': first, detail: second instanceof Error ? second.message : String(second) });
    }
  });
}

/**
 * Dates printed with `toLocaleDateString` are printed as if the machine's clock were on UTC, so a pin does not
 * depend on the time zone of the machine that runs it. The page's call and its options are untouched otherwise.
 */
export function datesInUtc(spyOn: (target: any, name: 'toLocaleDateString') => { mockImplementation: (f: any) => unknown }) {
  const original = Date.prototype.toLocaleDateString;
  spyOn(Date.prototype, 'toLocaleDateString').mockImplementation(function (this: Date, locales?: any, options?: any) {
    return original.call(this, locales, { ...(options ?? {}), timeZone: 'UTC' });
  });
}

// ── Waiting and the requests. ──

export async function settle() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      for (let j = 0; j < 10; j += 1) await Promise.resolve();
    });
  }
}

/** The page's own requests, in order: session, Supabase, fetch, router, storage. Toasts and errors are left out. */
export function requests(): unknown[] {
  return g.log.filter((e) => {
    if (typeof e === 'string') return e.startsWith('auth.') || e.startsWith('body read');
    const k = Object.keys(e as object)[0];
    return ['fetch', 'supabase', 'supabase.from', 'router.push', 'router.replace', 'sessionStorage', 'localStorage', 'auth.signOut'].includes(k);
  });
}

/**
 * The hooks of the page's own component, in order, read from React's fiber (React 18). A context read (the look)
 * is not a hook entry, so this list is the same with and without the look line.
 */
export function hookSignature(container: HTMLElement, component: unknown): string {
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
