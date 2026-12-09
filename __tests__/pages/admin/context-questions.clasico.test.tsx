// @vitest-environment jsdom
/**
 * Redesign 6, area Gestor de Cambio, release GC3, part C: today's «Preguntas de Contexto»
 * (`pages/admin/context-questions/index.tsx`) pinned BEFORE the page gets its look choice.
 *
 * Each case renders the page's default export with everything outside the page replaced by the fakes of
 * `__tests__/helpers/gc3cFakes.tsx`, and keeps ONE digest (see `__tests__/helpers/pin.ts`) of the rendered markup
 * and the ordered log of what the page asked for, from the first render to the settled screen and after each
 * action. If a case fails, today's screen changed: what it draws, what it asks for, or in which order.
 *
 * To see a case's text set GC3_PREGUNTAS_CLASICO_SHOW to its name (or `all`), with GC3_PREGUNTAS_CLASICO_OUT naming
 * a scratch folder. To accept a change ON PURPOSE set GC3_PREGUNTAS_CLASICO_ACCEPT. Every question is invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { g, fakeFetch, hookSignature, installStorage, keepConsoleErrors, reset, settle, type Scenario } from '../../helpers/gc3cFakes';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'context-questions.clasico.digests.json'), 'GC3_PREGUNTAS_CLASICO');

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3cFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3cFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3cFakes');
  return { useSupabaseClient: () => f.client };
});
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
import { QUESTIONS, ADMIN, NOT_ADMIN, LIST } from '../../helpers/gc3cPreguntas';

const scenario = (over: Partial<Scenario> = {}): Scenario => ({
  session: ADMIN,
  fetch: { [LIST]: { body: { questions: QUESTIONS } } },
  ...over,
});

let view: ReturnType<typeof render>;
async function draw(s: Scenario) {
  reset(s, { pathname: '/admin/context-questions' });
  installStorage('localStorage');
  installStorage('sessionStorage');
  view = render(<ContextQuestionsPage />);
  await settle();
}
function snap(): string[] {
  const out = [serialise(view.asFragment()), serialise(g.log)];
  g.log = [];
  return out;
}
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLElement | undefined;
const byTitle = (title: string, n = 0) => document.querySelectorAll(`[title="${title}"]`)[n] as HTMLElement | undefined;
async function click(el: Element | null | undefined) {
  if (!el) throw new Error('nothing to click');
  fireEvent.click(el);
  await settle();
}
async function change(el: Element | null | undefined, value: string | boolean) {
  if (!el) throw new Error('nothing to change');
  if (typeof value === 'boolean') fireEvent.click(el);
  else fireEvent.change(el, { target: { value } });
  await settle();
}
const field = (n: number) => document.querySelectorAll('textarea, select, input')[n] as HTMLElement;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  keepConsoleErrors(vi.spyOn as any);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("today's «Preguntas de Contexto» (pinned before GC3)", () => {
  pinned('PC-P1. no session: /login; a session without the admin role: /dashboard; both on the bare loading', async () => {
    await draw(scenario({ session: null }));
    const none = snap();
    cleanup();
    await draw(scenario({ session: NOT_ADMIN }));
    return [...none, ...snap()];
  });

  pinned('PC-P2. session pending: the bare loading spinner', async () => {
    await draw(scenario({ session: 'pending' }));
    return snap();
  });

  pinned('PC-P3. the list held: the list spinner', async () => {
    await draw(scenario({ fetch: { [LIST]: 'pending' } }));
    return snap();
  });

  pinned('PC-P4. the list: structural, required, optional, inactive, options and help', async () => {
    await draw(scenario());
    return snap();
  });

  pinned('PC-P5. empty list; then the first question button opens the form and hides itself', async () => {
    await draw(scenario({ fetch: { [LIST]: { body: { questions: [] } } } }));
    const empty = snap();
    await click(button('Agregar Primera Pregunta'));
    return [...empty, ...snap()];
  });

  pinned('PC-P6. list errors: with a text, without one, rejected', async () => {
    await draw(scenario({ fetch: { [LIST]: { status: 500, body: { error: 'Falla inventada' } } } }));
    const a = snap();
    cleanup();
    await draw(scenario({ fetch: { [LIST]: { status: 500, body: {} } } }));
    const b = snap();
    cleanup();
    await draw(scenario({ fetch: { [LIST]: 'reject' } }));
    return [...a, ...b, ...snap()];
  });

  pinned('PC-P7. new question: validation toasts, the options field, POST, toast, list read again', async () => {
    await draw(scenario({ fetch: { [LIST]: { body: { questions: QUESTIONS } }, 'POST /api/admin/context-questions': { body: { ok: true } } } }));
    snap();
    await click(button('Agregar Pregunta'));
    const open = snap();
    await click(button('Crear Pregunta'));
    const noText = snap();
    await change(field(0), '¿Pregunta inventada nueva?');
    await change(field(1), 'select');
    const withOptions = snap();
    await change(field(3), 'Una sola');
    await click(button('Crear Pregunta'));
    const fewOptions = snap();
    await change(field(3), 'Uno, Dos ,  Tres');
    await change(field(2), '7');
    await change(field(4), ' Ejemplo inventado ');
    await change(field(5), 'Ayuda inventada');
    await change(document.getElementById('is_required'), true);
    await click(button('Crear Pregunta'));
    return [...open, ...noText, ...withOptions, ...fewOptions, ...snap()];
  });

  pinned('PC-P8. editing a structural question: its mark, the type locked, PUT without the type', async () => {
    await draw(scenario({ fetch: { [LIST]: { body: { questions: QUESTIONS } }, 'PUT /api/admin/context-questions/q-estructural': { body: { ok: true } } } }));
    snap();
    await click(byTitle('Editar', 0));
    const open = snap();
    await change(field(0), 'Texto estructural inventado cambiado');
    await click(button('Actualizar'));
    return [...open, ...snap()];
  });

  pinned('PC-P9. editing a plain question, a save that fails, the form closed by X and by «Cancelar»', async () => {
    await draw(scenario({ fetch: { [LIST]: { body: { questions: QUESTIONS } }, 'PUT /api/admin/context-questions/q-texto': { status: 400, body: { error: 'Rechazo inventado' } } } }));
    snap();
    await click(byTitle('Editar', 1));
    const open = snap();
    await click(button('Actualizar'));
    const failed = snap();
    await click(button('Cancelar'));
    const cancelled = snap();
    await click(byTitle('Editar', 2));
    snap();
    const close = [...document.querySelectorAll('button')].find((b) => b.textContent === '' && !b.title) as HTMLElement;
    await click(close);
    return [...open, ...failed, ...cancelled, ...snap()];
  });

  pinned('PC-P10. «Desactivar» (DELETE, no question), «Activar» (PUT), and a refusal', async () => {
    await draw(
      scenario({
        fetch: {
          [LIST]: { body: { questions: QUESTIONS } },
          'DELETE /api/admin/context-questions/q-texto': { body: { ok: true } },
          'PUT /api/admin/context-questions/q-inactiva': { status: 500, body: {} },
        },
      })
    );
    snap();
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    await click(byTitle('Desactivar', 0));
    const off = [...snap(), `confirm calls: ${confirm.mock.calls.length}`];
    await click(byTitle('Activar', 0));
    return [...off, ...snap()];
  });

  pinned('PC-P11. the toggle held: its spinner, the button disabled', async () => {
    await draw(scenario({ fetch: { [LIST]: { body: { questions: QUESTIONS } }, 'DELETE /api/admin/context-questions/q-texto': 'pending' } }));
    snap();
    await click(byTitle('Desactivar', 0));
    return snap();
  });

  pinned('PC-P12. «Volver a configuración», and the frame’s sign-out', async () => {
    await draw(scenario());
    snap();
    await click(button('Volver a configuración'));
    const back = snap();
    await g.props.MainLayout.onLogout();
    await settle();
    return [...back, ...snap()];
  });

  pinned('PC-P13. the page component’s hooks, in order', async () => {
    await draw(scenario());
    return [hookSignature(view.container, ContextQuestionsPage)];
  });
});

digestsFileHolds(13);
