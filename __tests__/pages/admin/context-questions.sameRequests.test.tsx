// @vitest-environment jsdom
/**
 * Release GC3, part C: «Preguntas de Contexto» asks for the same things in the same order in both looks (gc3.md
 * Part 3, `X.sameRequests`): the session and role check, the list, a new question (validation, POST, list again),
 * an edit (PUT), «Desactivar» (DELETE, no question) and «Activar» (PUT), «Volver a configuración» (the push the new
 * view's back button repeats from today's inline handler), the frame's sign-out. Every question is invented.
 */
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { fakeFetch, g, installStorage, keepConsoleErrors, settle } from '../../helpers/gc3cFakes';
import { byText, byTitle, change, click, sameRequestsSuite } from '../../helpers/gc3cSame';
import { ADMIN, LIST, NOT_ADMIN, QUESTIONS } from '../../helpers/gc3cPreguntas';

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3cFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3cFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3cFakes');
  return { useSupabaseClient: () => f.client };
});
vi.mock('@/contexts/LookContext', async () => ({ useLook: (await import('../../helpers/gc3cFakes')).useFakeLook }));
vi.mock('react-hot-toast', async () => {
  const f = await import('../../helpers/gc3cFakes');
  return { toast: f.toast, default: f.toast, Toaster: () => null };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../../helpers/gc3cFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', async () => {
  const f = await import('../../helpers/gc3cFakes');
  return { ResponsiveFunctionalPageHeader: f.marker('ResponsiveFunctionalPageHeader', true) };
});

import ContextQuestionsPage from '@/pages/admin/context-questions';

const field = (n: number) => document.querySelectorAll('textarea, select, input')[n] as HTMLElement;
const listed = (more: Record<string, unknown> = {}) => () => ({
  session: ADMIN,
  fetch: { [LIST]: { body: { questions: QUESTIONS } }, ...more } as any,
});

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  keepConsoleErrors(vi.spyOn as any);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('«Preguntas de Contexto»: the same requests in both looks', () => {
  sameRequestsSuite({
    Page: ContextQuestionsPage,
    route: { pathname: '/admin/context-questions' },
    prepare: () => {
      installStorage('localStorage');
      installStorage('sessionStorage');
    },
    flows: [
      { name: 'opening: session, role check, the list', scenario: listed() },
      { name: 'no session: /login', scenario: () => ({ session: null }) },
      { name: 'not an admin: /dashboard', scenario: () => ({ session: NOT_ADMIN }) },
      { name: 'the list refused', scenario: () => ({ session: ADMIN, fetch: { [LIST]: { status: 500, body: { error: 'Falla inventada' } } } }) },
      {
        name: 'a new question: two refusals by validation, then POST and the list again',
        scenario: listed({ 'POST /api/admin/context-questions': { body: { ok: true } } }),
        act: async () => {
          await click(byText('Agregar Pregunta'));
          await click(byText('Crear Pregunta'));
          await change(field(0), '¿Pregunta inventada?');
          await change(field(1), 'multiselect');
          await change(field(3), 'Sola');
          await click(byText('Crear Pregunta'));
          await change(field(3), 'Uno, Dos');
          await change(field(2), '9');
          await change(field(4), 'Ejemplo');
          await change(field(5), 'Ayuda');
          await click(document.getElementById('is_required'));
          await click(byText('Crear Pregunta'));
        },
      },
      {
        name: 'editing the structural question: PUT without the type',
        scenario: listed({ 'PUT /api/admin/context-questions/q-estructural': { body: { ok: true } } }),
        act: async () => {
          await click(byTitle('Editar', 0));
          await change(field(0), 'Texto inventado cambiado');
          await click(byText('Actualizar'));
        },
      },
      {
        name: 'editing a plain question, refused, then «Cancelar»',
        scenario: listed({ 'PUT /api/admin/context-questions/q-texto': { status: 400, body: { error: 'Rechazo inventado' } } }),
        act: async () => {
          await click(byTitle('Editar', 1));
          await click(byText('Actualizar'));
          await click(byText('Cancelar'));
        },
      },
      {
        name: '«Desactivar» (DELETE) and «Activar» (PUT)',
        scenario: listed({
          'DELETE /api/admin/context-questions/q-texto': { body: { ok: true } },
          'PUT /api/admin/context-questions/q-inactiva': { body: { ok: true } },
        }),
        act: async () => {
          await click(byTitle('Desactivar'));
          await click(byTitle('Activar'));
        },
      },
      {
        name: '«Volver a configuración» and the frame’s sign-out',
        scenario: listed(),
        act: async () => {
          await click(byText('Volver a configuración'));
          await g.props.MainLayout.onLogout();
          await settle();
        },
      },
    ],
  });
});
