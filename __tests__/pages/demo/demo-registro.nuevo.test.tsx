// @vitest-environment jsdom
/**
 * Redesign, release GC2, builder 1: the demo registro's look choice under the REAL look provider
 * (`__tests__/helpers/lookAuthHarness.tsx`), with the real children of both views. Only the frame
 * (`MainLayout`), the network, Supabase, the router, the session storage and the toasts are fakes.
 *
 *   U2 which view: today's (the same markup as the page drawn with no look provider) for a non-tester
 *      holding «nuevo», a tester on today's look, and before the profile has arrived; the new one for a
 *      tester on «Diseño nuevo», its loading inside the frame, breadcrumbs kept empty.
 *   The new view does what today's does: one GET per year or generation change, «Ver Resultados» writes
 *      the same two session keys and pushes the same address, «Reiniciar» the same toast; never a PUT or
 *      a POST. A late look keeps the answers given.
 * Every account, template and address here is invented.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthHarness, account, auth } from '../../helpers/lookAuthHarness';

const mocks = vi.hoisted(() => ({
  log: [] as unknown[],
  layout: [] as any[],
  hold: false,
  router: {
    asPath: '/demo/assessments/tpl-demo-n',
    pathname: '/demo/assessments/[templateId]',
    query: { templateId: 'tpl-demo-n' } as Record<string, string>,
    push: null as any,
    events: { on: () => {}, off: () => {}, emit: () => {} },
  },
}));
const log = (entry: unknown) => mocks.log.push(entry);
mocks.router.push = vi.fn((url: unknown) => {
  log({ 'router.push': url });
  return Promise.resolve(true);
});

const USER = { id: 'demo-nuevo-1', email: 'demo-nuevo@example.invalid' };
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
    return <div data-marker="MainLayout">{props.children}</div>;
  },
}));

import { LookProvider } from '@/contexts/LookContext';
import DemoAssessmentForm from '@/pages/demo/assessments/[templateId]';

const TEMPLATE_ID = 'tpl-demo-n';
const payload = () => ({
  template: { id: TEMPLATE_ID, name: 'Demo Nueva Inventada', area: 'evaluacion' },
  objectives: [{
    id: 'obj', name: 'Objetivo Demo', displayOrder: 1, weight: 1,
    modules: [{
      id: 'mod', name: 'Práctica Demo', displayOrder: 1, weight: 1,
      indicators: [{ id: 'cob', code: 'C', name: 'Cobertura Demo', category: 'cobertura', displayOrder: 1, weight: 1 }],
    }],
  }],
  modules: [],
  expectations: [],
});

function fakeFetch(url: string, init?: Record<string, unknown>) {
  log({ fetch: url, method: (init?.method as string) ?? 'GET' });
  if (mocks.hold) return new Promise(() => {});
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(payload()) });
}

function storage() {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => { log({ setItem: k, value: v }); map.set(k, String(v)); },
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

beforeEach(() => {
  mocks.log = [];
  mocks.layout = [];
  mocks.hold = false;
  mocks.router.push.mockClear();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  Object.defineProperty(globalThis, 'sessionStorage', { value: storage(), configurable: true, writable: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-look');
});

const tree = (withProvider = true) =>
  withProvider ? (
    <AuthHarness>
      <LookProvider>
        <DemoAssessmentForm />
      </LookProvider>
    </AuthHarness>
  ) : (
    <DemoAssessmentForm />
  );
async function draw(profile: Parameters<typeof auth.startWith>[0], withProvider = true) {
  auth.startWith(profile);
  const view = render(tree(withProvider));
  await settle();
  return view;
}
const isNuevo = () => screen.queryByTestId('registro-nuevo') !== null;
const fetches = () => mocks.log.filter((e: any) => e?.fetch) as Array<{ fetch: string; method: string }>;
const neutral = (html: string) => html.replace(/:r[0-9a-z]+:/g, ':id:');

describe('U2 which view the demo registro draws', () => {
  const cases: Array<[string, () => Parameters<typeof auth.startWith>[0]]> = [
    ['a non-tester holding ui_look «nuevo»', () => ({ id: 'demo-no-tester', can_run_qa_tests: false, learning_preferences: { ui_look: 'nuevo' } })],
    ['a tester on today look', () => account('demo-tester-clasico', 'clasico')],
    ['before the profile has arrived', () => null],
  ];
  for (const [name, profile] of cases) {
    it(`today view, the same markup as with no provider: ${name}`, async () => {
      const reference = neutral((await draw(null, false)).container.innerHTML);
      cleanup();
      mocks.log = [];
      const view = await draw(profile());
      expect(isNuevo()).toBe(false);
      expect(neutral(view.container.innerHTML)).toBe(reference);
      expect(fetches()).toEqual([{ fetch: `/api/demo/assessments/${TEMPLATE_ID}?year=1&generationType=GT`, method: 'GET' }]);
    });
  }

  it('a tester on «Diseño nuevo»: the new view inside the frame, breadcrumbs kept empty', async () => {
    await draw(account('demo-tester-nuevo', 'nuevo'));
    expect(isNuevo()).toBe(true);
    expect(mocks.layout.at(-1).breadcrumbs).toEqual([]);
    expect(screen.getByText('MODO DEMO — Las respuestas no se guardan. Este es un entorno de práctica.')).toBeInTheDocument();
  });

  it('new look: the loading is drawn inside the frame', async () => {
    mocks.hold = true;
    await draw(account('demo-tester-carga', 'nuevo'));
    expect(screen.getByRole('status')).toHaveTextContent('Cargando...');
    expect(screen.getByRole('status').closest('[data-marker="MainLayout"]')).not.toBeNull();
  });
});

describe('the new demo view asks for what today asks for', () => {
  it('one GET per year or generation change; «Reiniciar» the toast; «Ver Resultados» the two keys and the push; no PUT or POST', async () => {
    await draw(account('demo-tester-uso', 'nuevo'));
    mocks.log = [];
    fireEvent.change(screen.getByLabelText('Año:'), { target: { value: '3' } });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'GI' }));
    await settle();
    expect(fetches()).toEqual([
      { fetch: `/api/demo/assessments/${TEMPLATE_ID}?year=3&generationType=GT`, method: 'GET' },
      { fetch: `/api/demo/assessments/${TEMPLATE_ID}?year=3&generationType=GI`, method: 'GET' },
    ]);
    expect(screen.getByRole('button', { name: 'Ver Resultados' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Sí: Cobertura Demo' }));
    await settle();
    expect(screen.getByText('Todos los indicadores respondidos')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reiniciar' }));
    await settle();
    expect(mocks.log).toContainEqual({ 'toast.success': 'Respuestas reiniciadas' });
    expect(screen.getByRole('button', { name: 'Ver Resultados' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'No: Cobertura Demo' }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Ver Resultados' }));
    await settle();
    const writes = mocks.log.filter((e: any) => e?.setItem) as Array<{ setItem: string; value: string }>;
    expect(writes.map((w) => w.setItem)).toEqual([`demo_responses_${TEMPLATE_ID}`, `demo_template_${TEMPLATE_ID}`]);
    expect(JSON.parse(writes[0].value)).toEqual({ cob: { coverageValue: false } });
    expect(Object.keys(JSON.parse(writes[1].value))).toEqual(['template', 'objectives', 'modules', 'expectations', 'year', 'generationType']);
    expect(mocks.router.push).toHaveBeenCalledTimes(1);
    expect(mocks.router.push).toHaveBeenCalledWith(`/demo/assessments/${TEMPLATE_ID}/results`);
    expect(fetches().every((f) => f.method === 'GET')).toBe(true);
    expect(fetches()).toHaveLength(2);
  });

  it('a late look keeps the answers given, with no new request', async () => {
    await draw(null);
    await auth.signIn('demo-tardia');
    expect(isNuevo()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Sí: Cobertura Demo' }));
    await settle();
    mocks.log = [];
    await auth.profileArrives(account('demo-tardia', 'nuevo'));
    await settle();
    expect(isNuevo()).toBe(true);
    expect(screen.getByTestId('registro-nuevo-indicador-cob').querySelector('[data-testid="registro-nuevo-respondido"]')).not.toBeNull();
    expect(screen.getByTestId('registro-tira-progreso')).toHaveTextContent('1 de 1 indicadores (100%)');
    expect(fetches()).toHaveLength(0);
  });
});
