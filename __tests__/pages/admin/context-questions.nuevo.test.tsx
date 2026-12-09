// @vitest-environment jsdom
/**
 * Release GC3, part C: «Preguntas de Contexto» in the new look, one case per state of gc3.md Part 2 (PC-1 to PC-7)
 * and D5 («Desactivar» asks nothing). The look is mocked to «nuevo»; the page's data and handlers are the real
 * ones, behind the fakes of `gc3cFakes.tsx`. Every question is invented.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { fakeFetch, g, installStorage, reset, settle, type Scenario } from '../../helpers/gc3cFakes';
import { byText, byTitle, change, click } from '../../helpers/gc3cSame';
import { ADMIN, LIST, QUESTIONS } from '../../helpers/gc3cPreguntas';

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

const CRUMBS = [{ label: 'Gestor de Cambio' }, { label: 'Preguntas de Contexto' }];

async function draw(s: Scenario) {
  reset(s, { pathname: '/admin/context-questions' });
  installStorage('localStorage');
  installStorage('sessionStorage');
  g.look = 'nuevo';
  const view = render(<ContextQuestionsPage />);
  await settle();
  return view;
}
const listed = (questions = QUESTIONS, more: Record<string, unknown> = {}): Scenario => ({
  session: ADMIN,
  fetch: { [LIST]: { body: { questions } }, ...more } as any,
});
const row = (text: string) => screen.getByText(text).closest('tr') as HTMLElement;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('«Preguntas de Contexto», new look', () => {
  it('PC-1: while the session is checked, the frame with the crumbs and a spinner with no visible words', async () => {
    const view = await draw({ session: 'pending' });
    expect(g.props.MainLayout.breadcrumbs).toEqual(CRUMBS);
    expect(g.props.MainLayout.isAdmin).toBe(true);
    expect(g.props.MainLayout.currentPage).toBe('context-questions');
    const status = screen.getByRole('status');
    expect(status.querySelector('.sr-only')?.textContent).toBe('Cargando…');
    expect(view.container.textContent).toBe('Cargando…');
  });

  it('PC-2: the header and the count, plural and singular; no classic header', async () => {
    await draw(listed());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Preguntas de Contexto Transversal');
    expect(screen.getByText('3 preguntas')).toBeInTheDocument();
    expect(document.querySelector('[data-marker="ResponsiveFunctionalPageHeader"]')).toBeNull();
    cleanup();
    await draw(listed([QUESTIONS[1]]));
    expect(screen.getByText('1 pregunta')).toBeInTheDocument();
  });

  it('PC-3: «Volver a configuración» pushes /admin/configuration; «Agregar Pregunta» only while the form is closed', async () => {
    await draw(listed());
    await click(byText('Volver a configuración'));
    expect(g.log).toContainEqual({ 'router.push': '/admin/configuration' });
    expect(byText('Agregar Pregunta')).toBeDefined();
    await click(byText('Agregar Pregunta'));
    expect(byText('Agregar Pregunta')).toBeUndefined();
  });

  it('PC-4: the form — «Nueva Pregunta», labels linked, options only for a choice, the is_required id kept', async () => {
    await draw(listed());
    await click(byText('Agregar Pregunta'));
    expect(screen.getByRole('heading', { name: 'Nueva Pregunta' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Texto de la pregunta/)).toHaveAttribute('placeholder', 'Ej: ¿Cuántos estudiantes tiene el establecimiento?');
    expect(screen.getByLabelText(/Orden de visualización/)).toHaveValue(4);
    expect(screen.queryByLabelText(/Opciones/)).toBeNull();
    await change(screen.getByLabelText(/Tipo de pregunta/), 'select');
    expect(screen.getByLabelText(/Opciones/)).toHaveAttribute('placeholder', 'Opción 1, Opción 2, Opción 3');
    expect(screen.getByText('Separa las opciones con comas')).toBeInTheDocument();
    await change(screen.getByLabelText(/Tipo de pregunta/), 'multiselect');
    expect(screen.getByLabelText(/Opciones/)).toBeInTheDocument();
    await change(screen.getByLabelText(/Tipo de pregunta/), 'boolean');
    expect(screen.queryByLabelText(/Opciones/)).toBeNull();
    const required = document.getElementById('is_required') as HTMLInputElement;
    expect(required).toHaveAttribute('type', 'checkbox');
    expect(screen.getByLabelText('Respuesta obligatoria')).toBe(required);
    for (const control of document.querySelectorAll('textarea, select, input')) {
      expect(control.getAttribute('aria-required')).toBeNull();
      expect(control.getAttribute('aria-describedby')).toBeNull();
      expect(control.getAttribute('aria-label')).toBeNull();
    }
    expect(byText('Crear Pregunta')).toBeDefined();
    expect(byText('Cancelar')).toBeDefined();
  });

  it('PC-4: editing a structural question — «Editar Pregunta», «Pregunta Estructural» neutral, the type locked', async () => {
    await draw(listed());
    await click(byTitle('Editar', 0));
    expect(screen.getByRole('heading', { name: 'Editar Pregunta' })).toBeInTheDocument();
    const mark = screen.getByText('Pregunta Estructural');
    expect(mark.closest('[data-tone]')).toHaveAttribute('data-tone', 'neutral');
    expect(screen.getByLabelText(/Tipo de pregunta/)).toBeDisabled();
    expect(screen.getByText('El tipo no se puede cambiar en preguntas estructurales')).toBeInTheDocument();
    expect(byText('Actualizar')).toBeDefined();
  });

  it('PC-4: saving shows «Guardando...» with both buttons disabled', async () => {
    await draw(listed(QUESTIONS, { 'POST /api/admin/context-questions': 'pending' }));
    await click(byText('Agregar Pregunta'));
    await change(screen.getByLabelText(/Texto de la pregunta/), 'Pregunta inventada');
    await click(byText('Crear Pregunta'));
    expect(byText('Guardando...')).toBeDisabled();
    expect(byText('Cancelar')).toBeDisabled();
  });

  it('PC-5: the list loading: a spinner', async () => {
    await draw({ session: ADMIN, fetch: { [LIST]: 'pending' } });
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('PC-6: empty — the texts, and «Agregar Primera Pregunta» only while the form is closed', async () => {
    await draw(listed([]));
    expect(screen.getByText('No hay preguntas todavía')).toBeInTheDocument();
    expect(screen.getByText('Agrega preguntas personalizadas para la sección de Contexto Transversal de las evaluaciones.')).toBeInTheDocument();
    await click(byText('Agregar Primera Pregunta'));
    expect(byText('Agregar Primera Pregunta')).toBeUndefined();
    expect(screen.getByRole('heading', { name: 'Nueva Pregunta' })).toBeInTheDocument();
  });

  it('PC-7: rows — neutral type, «Estructural» neutral, «Obligatoria»/«Opcional» neutral, «Activa» success, «Inactiva» neutral', async () => {
    await draw(listed());
    expect(screen.getByRole('table')).toBeInTheDocument();
    const tone = (r: HTMLElement, text: string) =>
      within(r).getAllByText(text).map((el) => el.closest('[data-tone]')).find(Boolean)?.getAttribute('data-tone');
    const structural = row('¿Cuántos estudiantes tiene el colegio inventado?');
    expect(tone(structural, 'Número')).toBe('neutral');
    expect(tone(structural, 'Estructural')).toBe('neutral');
    expect(tone(structural, 'Obligatoria')).toBe('neutral');
    expect(tone(structural, 'Activa')).toBe('success');
    expect(within(structural).getByTitle('Las preguntas estructurales no se pueden desactivar')).toBeInTheDocument();
    expect(within(structural).queryByTitle('Desactivar')).toBeNull();
    const plain = row('Describa una práctica inventada');
    expect(tone(plain, 'Opcional')).toBe('neutral');
    expect(within(plain).getByText('Ayuda inventada')).toBeInTheDocument();
    expect(within(plain).getByTitle('Desactivar')).toBeInTheDocument();
    const inactive = row('Elija una opción inventada');
    expect(tone(inactive, 'Selección única')).toBe('neutral');
    expect(tone(inactive, 'Inactiva')).toBe('neutral');
    expect(within(inactive).getByText('Opciones: Alfa, Beta')).toBeInTheDocument();
    expect(within(inactive).getByTitle('Activar')).toBeInTheDocument();
    expect(screen.getAllByTitle('Editar')).toHaveLength(3);
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('aria-label')).toBeNull();
  });

  it('PC-7: the toggle held — its spinner, the button disabled', async () => {
    await draw(listed(QUESTIONS, { 'DELETE /api/admin/context-questions/q-texto': 'pending' }));
    await click(byTitle('Desactivar'));
    const held = byTitle('Desactivar')!;
    expect(held).toBeDisabled();
    expect(held.querySelector('.animate-spin')).not.toBeNull();
  });

  it('D5: «Desactivar» opens no dialog and calls no window.confirm; the DELETE goes at once', async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    await draw(listed(QUESTIONS, { 'DELETE /api/admin/context-questions/q-texto': { body: { ok: true } } }));
    await click(byTitle('Desactivar'));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(g.log).toContainEqual(expect.objectContaining({ fetch: 'DELETE /api/admin/context-questions/q-texto' }));
    expect(g.log).toContainEqual({ 'toast.success': 'Pregunta desactivada' });
  });
});
