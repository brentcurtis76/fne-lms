// @vitest-environment jsdom
/**
 * Redesign, release GC2, builder 1: the docente registro's look choice under the REAL look provider
 * (`__tests__/helpers/lookAuthHarness.tsx`: Supabase's session and AuthContext faked in the shape and
 * timing of the real ones), with the REAL children of both views (the real `HelpButton`, the real module
 * cards and inputs of today, the real new view and its new inputs). Only the frame (`MainLayout`), the
 * network, Supabase, the router and the toasts are fakes.
 *
 *   U2 which view: today's for a non-tester holding «nuevo», for a tester on today's look, and before the
 *      profile has arrived (the same markup as the page drawn with no look provider at all); the new one
 *      for a tester on «Diseño nuevo», with the new breadcrumbs.
 *   U3 a late look (today's → new) with an unsaved answer: one GET, one avatar read, one draft session,
 *      the answer on screen in the new inputs, no second default-unit emission (C8), one PUT at 2 s.
 *   U4 leaving with pending answers: under the new look no browser question, `routeChangeError`, the
 *      pop-up; «Cancelar» → no push; «Aceptar» → one push with the guard allowed; nothing pending → no
 *      pop-up; the question is dropped when the look leaves the new one. Under today's look: today's
 *      `window.confirm`.
 * Every account, school, course and address here is invented.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthHarness, account, auth } from '../../helpers/lookAuthHarness';

const mocks = vi.hoisted(() => ({
  log: [] as unknown[],
  handlers: new Map<string, Set<(...args: any[]) => void>>(),
  layout: [] as any[],
  router: {
    asPath: '/docente/assessments/inst-nuevo-1',
    pathname: '/docente/assessments/[instanceId]',
    query: { instanceId: 'inst-nuevo-1' } as Record<string, string>,
    push: null as any,
    events: null as any,
  },
}));
const log = (entry: unknown) => mocks.log.push(entry);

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
mocks.router.push = vi.fn((url: unknown) => {
  log({ 'router.push': url });
  fire('routeChangeStart', url, { shallow: false });
  return Promise.resolve(true);
});
mocks.router.events = {
  on: (name: string, fn: (...args: any[]) => void) => {
    if (!mocks.handlers.has(name)) mocks.handlers.set(name, new Set());
    mocks.handlers.get(name)!.add(fn);
  },
  off: (name: string, fn: (...args: any[]) => void) => mocks.handlers.get(name)?.delete(fn),
  emit: (name: string, error: unknown, url: unknown) => log({ emit: name, error: error instanceof Error ? error.message : String(error), url }),
};

const USER = { id: 'docente-nuevo-1', email: 'docente-nuevo@example.invalid' };
const client: any = {
  auth: {
    getSession: () => Promise.resolve({ data: { session: { access_token: 'synthetic', user: USER } }, error: null }),
    signOut: () => Promise.resolve({ error: null }),
  },
  from: (table: string) => {
    log({ 'supabase.from': table });
    const q: any = {};
    for (const m of ['select', 'eq']) q[m] = () => q;
    q.single = () => Promise.resolve({ data: { avatar_url: '' }, error: null });
    return q;
  },
};

vi.mock('next/router', () => ({ useRouter: () => mocks.router }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const h = await import('../../helpers/lookAuthHarness');
  return { useSupabaseClient: () => client, useSessionContext: h.useSessionContext };
});
vi.mock('@/contexts/AuthContext', async () => {
  const h = await import('../../helpers/lookAuthHarness');
  return { useAuth: h.useAuth };
});
vi.mock('react-hot-toast', () => {
  const toast = Object.assign((m: unknown) => log({ toast: m }), {
    success: (m: unknown) => log({ 'toast.success': m }),
    error: (m: unknown) => log({ 'toast.error': m }),
  });
  return { toast, default: toast, Toaster: () => null };
});
vi.mock('@/components/layout/MainLayout', () => ({
  default: (props: any) => {
    mocks.layout.push(props);
    return <div data-marker="MainLayout" data-breadcrumbs={JSON.stringify(props.breadcrumbs)}>{props.children}</div>;
  },
}));

import { LookProvider } from '@/contexts/LookContext';
import AssessmentResponseForm from '@/pages/docente/assessments/[instanceId]';

const INSTANCE_ID = 'inst-nuevo-1';
const GET = `GET /api/docente/assessments/${INSTANCE_ID}`;
const PUT = `PUT /api/docente/assessments/${INSTANCE_ID}/responses`;
const DRAFT_PREFIX = `fne:assessment-draft:v1:${USER.id}:${INSTANCE_ID}:`;
const LEAVE_MESSAGE =
  'Tienes respuestas sin guardar en el servidor. Salir puede requerir recuperar el borrador de este navegador. ¿Deseas salir de todos modos?';

const payload = () => ({
  success: true,
  instance: { id: INSTANCE_ID, transformationYear: 1, generationType: 'GT', status: 'in_progress', courseInfo: { gradeLevel: '2_basico', courseName: '2° Inventado' } },
  assignee: { canEdit: true, canSubmit: true },
  template: { id: 'tpl', name: 'Plantilla Nueva Inventada', area: 'evaluacion' },
  objectives: [{
    id: 'obj', name: 'Objetivo Nuevo', displayOrder: 1, weight: 1,
    modules: [{
      id: 'mod', name: 'Práctica Nueva', displayOrder: 1, weight: 1,
      indicators: [
        { id: 'frec', code: 'F', name: 'Frecuencia Nueva', category: 'frecuencia', displayOrder: 1, weight: 1 },
        { id: 'prof', code: 'P', name: 'Profundidad Nueva', category: 'profundidad', displayOrder: 2, weight: 1 },
      ],
    }],
  }],
  modules: [],
  responses: {},
  progress: { total: 2, answered: 0, percentage: 0 },
});

function fakeFetch(url: string, init?: Record<string, unknown>) {
  const key = `${(init?.method as string) ?? 'GET'} ${url}`;
  log({ fetch: key, body: init?.body ?? null });
  const body = key === GET ? payload() : key === PUT ? { success: true, saved: JSON.parse(String(init?.body)).responses?.length ?? 0 } : { error: 'unexpected' };
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
}

function storage() {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => { log({ setItem: k }); map.set(k, String(v)); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => map.clear(),
  };
}

async function settle() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      for (let j = 0; j < 10; j += 1) await Promise.resolve();
    });
  }
}
async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  await settle();
}

const count = (pred: (e: any) => boolean) => mocks.log.filter((e: any) => e && typeof e === 'object' && pred(e)).length;
const gets = () => count((e) => e.fetch === GET);
const puts = () => mocks.log.filter((e: any) => e?.fetch === PUT) as any[];
const avatarReads = () => count((e) => e['supabase.from'] === 'profiles');
const draftWrites = () => count((e) => typeof e.setItem === 'string' && e.setItem.startsWith(DRAFT_PREFIX));
const isNuevo = () => screen.queryByTestId('registro-nuevo') !== null;
const confirmSpy = vi.fn(() => false);
let uuids = 0;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-11-25T12:00:00Z'));
  mocks.log = [];
  mocks.handlers = new Map();
  mocks.layout = [];
  uuids = 0;
  confirmSpy.mockClear();
  mocks.router.push.mockClear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('confirm', confirmSpy);
  vi.stubGlobal('crypto', { randomUUID: () => `tab-nuevo-${++uuids}`, getRandomValues: (a: Uint32Array) => a });
  Object.defineProperty(globalThis, 'localStorage', { value: storage(), configurable: true, writable: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-look');
});

const tree = (withProvider = true) =>
  withProvider ? (
    <AuthHarness>
      <LookProvider>
        <AssessmentResponseForm />
      </LookProvider>
    </AuthHarness>
  ) : (
    <AssessmentResponseForm />
  );

async function draw(profile: Parameters<typeof auth.startWith>[0], withProvider = true) {
  auth.startWith(profile);
  const view = render(tree(withProvider));
  await settle();
  return view;
}

/** The markup with React's generated ids made neutral (they depend on the place in the tree). */
const neutral = (html: string) => html.replace(/:r[0-9a-z]+:/g, ':id:');

describe('U2 which view the page draws', () => {
  it('today markup, without any look provider (the reference)', async () => {
    const view = await draw(null, false);
    expect(isNuevo()).toBe(false);
    expect(screen.getByTestId('assessment-context-summary')).toBeInTheDocument();
    expect(view.container.innerHTML.length).toBeGreaterThan(0);
  });

  const cases: Array<[string, () => Parameters<typeof auth.startWith>[0]]> = [
    ['a non-tester holding ui_look «nuevo»', () => ({ id: 'cuenta-no-tester', can_run_qa_tests: false, learning_preferences: { ui_look: 'nuevo' } })],
    ['a tester on today look', () => account('cuenta-tester-clasico', 'clasico')],
    ['before the profile has arrived', () => null],
  ];
  for (const [name, profile] of cases) {
    it(`today view, the same markup as with no provider: ${name}`, async () => {
      const reference = neutral((await draw(null, false)).container.innerHTML);
      cleanup();
      mocks.log = [];
      const view = await draw(profile());
      if (profile() === null) await auth.signIn('cuenta-esperando');
      await settle();
      expect(isNuevo()).toBe(false);
      expect(neutral(view.container.innerHTML)).toBe(reference);
      expect(mocks.layout.at(-1).breadcrumbs).toEqual([]);
      expect(gets()).toBe(1);
    });
  }

  it('a tester on «Diseño nuevo»: the new view inside the frame, with the new breadcrumbs', async () => {
    await draw(account('cuenta-tester-nuevo', 'nuevo'));
    expect(isNuevo()).toBe(true);
    expect(screen.queryByTestId('assessment-context-summary')).toBeInTheDocument();
    expect(mocks.layout.at(-1).breadcrumbs).toEqual([
      { label: 'Gestor de Cambio' },
      { label: 'Mis Registros', href: '/docente/assessments' },
      { label: 'Plantilla Nueva Inventada' },
    ]);
    expect(mocks.layout.at(-1).currentPage).toBe('assessments');
    expect(gets()).toBe(1);
    expect(avatarReads()).toBe(1);
  });
});

describe('U3 a late look swaps the view once; the registro state stays (C8)', () => {
  it('real children: one GET, one avatar read, one draft session, the answer kept, one unit emission, one PUT at 2 s', async () => {
    await draw(null);
    await auth.signIn('cuenta-tardia');
    expect(isNuevo()).toBe(false);
    // An answer typed into today's real frequency input; it also emits the default unit once.
    fireEvent.change(screen.getByTestId('frecuencia-value-input'), { target: { value: '3' } });
    await settle();
    const writesBefore = draftWrites();
    expect(writesBefore).toBe(2);
    const unitShown = (screen.getByTestId('frecuencia-unit-select') as HTMLSelectElement).value;
    expect(screen.getAllByRole('button', { name: 'Ayuda y tutoriales' }).length).toBeGreaterThan(0);

    await auth.profileArrives(account('cuenta-tardia', 'nuevo'));
    await settle();
    expect(isNuevo()).toBe(true);
    // The real help button and the real new inputs, recreated; the unsaved answer on screen.
    expect(screen.getByRole('button', { name: 'Ayuda y tutoriales' })).toBeInTheDocument();
    expect(screen.getByTestId('registro-nuevo-indicador-frec')).toBeInTheDocument();
    expect((screen.getByTestId('frecuencia-value-input') as HTMLInputElement).value).toBe('3');
    expect((screen.getByTestId('frecuencia-unit-select') as HTMLSelectElement).value).toBe(unitShown);
    expect(screen.getByTestId('assessment-save-status')).toHaveTextContent('Cambios pendientes de guardar en el servidor.');
    expect(draftWrites()).toBe(writesBefore);

    expect(gets()).toBe(1);
    expect(avatarReads()).toBe(1);
    expect(uuids).toBe(1);
    expect(puts()).toHaveLength(0);
    await advance(1999);
    expect(puts()).toHaveLength(0);
    await advance(1);
    expect(puts()).toHaveLength(1);
    const sent = JSON.parse(puts()[0].body).responses;
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent[0])).toContain('3');
    expect(JSON.stringify(sent[0])).toContain(unitShown);
    expect(screen.getByTestId('assessment-save-status')).toHaveTextContent('Respuestas guardadas en el servidor.');
    await advance(10000);
    expect(puts()).toHaveLength(1);
    expect(gets()).toBe(1);
  });
});

describe('U4 leaving with pending answers', () => {
  async function pending() {
    fireEvent.click(screen.getByRole('button', { name: /^1\. Incipiente/ }));
    await settle();
    mocks.log = [];
  }

  it('new look: no browser question, routeChangeError, the pop-up; «Cancelar» → no push; «Aceptar» → one push, guard allowed', async () => {
    await draw(account('cuenta-sale', 'nuevo'));
    await pending();
    await act(async () => fire('routeChangeStart', '/dashboard', { shallow: false }));
    await settle();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(mocks.log).toContainEqual({ emit: 'routeChangeError', error: 'unsaved-responses', url: '/dashboard' });
    expect(mocks.log).toContainEqual({ 'listener threw': 'routeChangeStart', message: 'Navegación cancelada: hay respuestas sin guardar' });
    expect(screen.getByTestId('assessment-leave-confirm')).toHaveTextContent(LEAVE_MESSAGE);

    fireEvent.click(screen.getByTestId('assessment-leave-confirm-cancel'));
    await settle();
    expect(screen.queryByTestId('assessment-leave-confirm')).toBeNull();
    expect(mocks.router.push).not.toHaveBeenCalled();
    expect(screen.getByTestId('assessment-save-status')).toHaveTextContent('Cambios pendientes de guardar en el servidor.');

    mocks.log = [];
    await act(async () => fire('routeChangeStart', '/dashboard', { shallow: false }));
    await settle();
    fireEvent.click(screen.getByTestId('assessment-leave-confirm-confirm'));
    await settle();
    expect(mocks.router.push).toHaveBeenCalledTimes(1);
    expect(mocks.router.push).toHaveBeenCalledWith('/dashboard');
    // The push's own route change passes the guard (allowed), with no second question.
    expect(mocks.log.filter((e: any) => e?.['listener returned'] === 'routeChangeStart')).toHaveLength(1);
    expect(mocks.log.filter((e: any) => e?.emit === 'routeChangeError')).toHaveLength(1);
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId('assessment-leave-confirm')).toBeNull();
  });

  it('new look, nothing pending: no pop-up, the navigation goes on', async () => {
    await draw(account('cuenta-sin-cambios', 'nuevo'));
    mocks.log = [];
    await act(async () => fire('routeChangeStart', '/dashboard', { shallow: false }));
    await settle();
    expect(mocks.log).toEqual([{ 'listener returned': 'routeChangeStart' }]);
    expect(screen.queryByTestId('assessment-leave-confirm')).toBeNull();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('the question is dropped when the look leaves the new one', async () => {
    await draw(account('cuenta-cambia', 'nuevo'));
    await pending();
    await act(async () => fire('routeChangeStart', '/dashboard', { shallow: false }));
    await settle();
    expect(screen.getByTestId('assessment-leave-confirm')).toBeInTheDocument();
    await auth.profileArrives(account('cuenta-cambia', 'clasico'));
    await settle();
    expect(isNuevo()).toBe(false);
    await auth.profileArrives(account('cuenta-cambia', 'nuevo'));
    await settle();
    expect(isNuevo()).toBe(true);
    expect(screen.queryByTestId('assessment-leave-confirm')).toBeNull();
    expect(mocks.router.push).not.toHaveBeenCalled();
  });

  it("today's look: today's window.confirm with today's question", async () => {
    await draw(account('cuenta-clasica', 'clasico'));
    fireEvent.click(screen.getAllByRole('button', { name: /Incipiente/ })[0]);
    await settle();
    mocks.log = [];
    await act(async () => fire('routeChangeStart', '/dashboard', { shallow: false }));
    await settle();
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy).toHaveBeenCalledWith(LEAVE_MESSAGE);
    expect(mocks.log).toContainEqual({ emit: 'routeChangeError', error: 'unsaved-responses', url: '/dashboard' });
    expect(screen.queryByTestId('assessment-leave-confirm')).toBeNull();
  });
});
