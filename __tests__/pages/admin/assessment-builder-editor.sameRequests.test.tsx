// @vitest-environment jsdom
/**
 * Release GC4, part C2b: the template editor asks for the same things, in the same order, in both looks and when
 * the look arrives late (gc4.md Part 3, `P.sameRequests`). Every story of the classic pin (`CASES` in
 * `__tests__/helpers/gc4C2bFakes.tsx`) is played in both looks: each pop-up opened and saved (objective, module,
 * indicator), the versions, the preview, the inline edit, publish, archive, duplicate, the inline deletes, the
 * delete of an archived template with its pop-up, restore, and the demo access with its search. Compared:
 * `auth.getSession`, every Supabase read with its chain, every `fetch` with its options and body, the router's
 * pushes and every toast. The frame's own reads are excluded by construction (the frame is a marker that reads
 * nothing, D10). Every account and template is invented.
 */
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { ADMIN_ID, CASES, TEMPLATE_ID, editorScenario, type Step } from '../../helpers/gc4C2bFakes';
import { AuthHarness, account, auth } from '../../helpers/lookAuthHarness';

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3bFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3bFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3bFakes');
  const h = await import('../../helpers/lookAuthHarness');
  return { useSupabaseClient: () => f.client, useSessionContext: h.useSessionContext };
});
vi.mock('@/contexts/AuthContext', async () => ({ useAuth: (await import('../../helpers/lookAuthHarness')).useAuth }));
vi.mock('react-hot-toast', async () => {
  const f = await import('../../helpers/gc3bFakes');
  return { toast: f.toast, default: f.toast };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../../helpers/gc3bFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', async () => ({
  ResponsiveFunctionalPageHeader: (await import('../../helpers/gc3bFakes')).FakeHeader,
}));

import { LookProvider } from '@/contexts/LookContext';
import TemplateEditor from '@/pages/admin/assessment-builder/[templateId]/index';

const tree = () => (
  <AuthHarness>
    <LookProvider>
      <TemplateEditor />
    </LookProvider>
  </AuthHarness>
);

async function run(look: 'nuevo' | 'clasico', scenario: Scenario, steps: Step[] = []): Promise<string> {
  cleanup();
  reset(scenario);
  auth.startWith(account(ADMIN_ID, look));
  render(tree());
  await settle();
  if (look === 'nuevo' && scenario.session !== null && scenario.session !== 'pending') {
    // The story really runs on the new view (or on one of its other states).
    expect(document.querySelector('[data-testid^="editor-"]')).not.toBeNull();
  }
  for (const step of steps) await step(document.body);
  const text = logText();
  cleanup();
  return text;
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  document.documentElement.removeAttribute('data-look');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const byName = Object.fromEntries(CASES.map(([name, scenario, steps]) => [name.split('.')[0], { scenario, steps }]));

describe('the template editor: the same requests in both looks', () => {
  it.each(CASES)('%s', async (_name, scenario, steps) => {
    const classic = await run('clasico', scenario(), steps);
    const nuevo = await run('nuevo', scenario(), steps);
    expect(classic).toContain('auth.getSession');
    expect(nuevo).toBe(classic);
  });

  it('the stories that write send what they should (the comparison is not empty)', async () => {
    const expectIn = async (key: string, ...parts: string[]) => {
      const log = await run('nuevo', byName[key].scenario(), byName[key].steps);
      for (const part of parts) expect(log, `${key}: ${part}`).toContain(part);
    };
    await expectIn('E16', '"method":"POST"', 'Objetivo inventado tres', '"toast.success":"Proceso Generativo creado"', '"toast.success":"Proceso Generativo actualizado"');
    await expectIn('E17', '\\"objective_id\\":\\"obj-1\\"', '"toast.success":"Práctica Generativa creada"', '"toast.success":"Práctica Generativa actualizada"');
    await expectIn('E18', 'Configuración de frecuencia incompleta', '"toast.success":"Indicador creado"', '"toast.success":"Indicador actualizado"');
    await expectIn('E13', '/publish', '"toast.success":"Template publicado (inventado)"');
    await expectIn('E23', '/archive","method":"POST"', '"router.push":"/admin/assessment-builder"');
    await expectIn('E24', '/duplicate', '"router.push":"/admin/assessment-builder/tpl-copia-inventada"');
    await expectIn('E25', '?confirm=true', '"toast.success":"Template eliminado correctamente"');
    await expectIn('E26', '/archive?action=restore', '"toast.success":"Template restaurado correctamente"');
    await expectIn('E27', '/api/admin/users/search?q=demo', '"toast.success":"Acceso demo otorgado"', '"toast.success":"Acceso demo revocado"');
    await expectIn('E12', '"toast.success":"Indicador eliminado"', '"toast.success":"Proceso Generativo eliminado"', '"toast.success":"Práctica Generativa eliminada"');
  });

  it('a restore sends the page back to «Cargando...» and remounts the view, which keeps nothing of its own', async () => {
    // The template's reload after the restore answers a moment later, as over a network, so the page's loading
    // state is drawn in between.
    let restored = false;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: unknown, init?: Record<string, unknown>) => {
        const url = String(input);
        if (url.endsWith('/archive?action=restore')) restored = true;
        if (restored && url.endsWith(`/templates/${TEMPLATE_ID}`) && !init?.method) {
          return new Promise((resolve) => setTimeout(() => resolve(fakeFetch(input, init)), 40));
        }
        return fakeFetch(input, init);
      })
    );
    reset(editorScenario({ status: 'published', archived: true }));
    auth.startWith(account(ADMIN_ID, 'nuevo'));
    render(tree());
    await settle();
    await byName.E26.steps[2](document.body); // open the first objective
    expect(screen.getByLabelText('Contraer proceso generativo: Objetivo inventado uno')).toBeInTheDocument();
    const before = screen.getByTestId('editor-cabecera-nuevo');
    await byName.E26.steps[3](document.body); // «Restaurar»
    expect(screen.getByTestId('editor-cargando')).toBeInTheDocument();
    expect(screen.queryByTestId('editor-nuevo')).toBeNull();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    await settle();
    const after = screen.getByTestId('editor-cabecera-nuevo');
    expect(after).not.toBe(before);
    // The page reloaded the objectives (closed) and the template (live again): the view shows the page's state.
    expect(screen.getByLabelText('Expandir proceso generativo: Objetivo inventado uno')).toBeInTheDocument();
    expect(screen.queryByText('Restaurar')).toBeNull();
    expect(screen.getByTitle('Archivar template')).toBeInTheDocument();
  });

  it('the look arrives late: the view swaps once, nothing is asked again, the frame stays mounted', async () => {
    const classic = await run('clasico', editorScenario());
    reset(editorScenario());
    auth.startWith(null);
    render(tree());
    await auth.signIn(ADMIN_ID);
    await settle();
    expect(screen.queryByTestId('editor-nuevo')).toBeNull();
    expect(logText()).toBe(classic);
    const mounts = fx.frameMounts;

    await auth.profileArrives(account(ADMIN_ID, 'nuevo'));
    await settle();

    expect(screen.getByTestId('editor-nuevo')).toBeInTheDocument();
    expect(logText()).toBe(classic);
    expect(fx.frameMounts).toBe(mounts);
    expect(document.querySelectorAll('[data-marker="MainLayout"]')).toHaveLength(1);
  });
});
