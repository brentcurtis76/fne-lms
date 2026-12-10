// @vitest-environment jsdom
/**
 * Release GC4, part A: «Crear nuevo template» in the new look, one case per state of gc4.md Part 2 (C-1 to
 * C-7), with today's words, ids, test ids, options, hints and errors. A tester on «Diseño nuevo» under the real
 * look provider; the frame is a marker. The clock's date is fixed (the suggested name carries the year). Every
 * account and grade is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { ADMIN_ID, crearScenario, flush } from '../../helpers/gc4AFakes';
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
import CreateTemplate from '@/pages/admin/assessment-builder/create';

const CRUMBS = [
  { label: 'Gestor de Cambio' },
  { label: 'Constructor de Registros', href: '/admin/assessment-builder' },
];

async function nuevo(scenario: Scenario) {
  reset(scenario);
  auth.startWith(account(ADMIN_ID, 'nuevo'));
  const view = render(
    <AuthHarness>
      <LookProvider>
        <CreateTemplate />
      </LookProvider>
    </AuthHarness>
  );
  await settle();
  return view;
}

const field = (id: string) => document.getElementById(id) as HTMLInputElement & HTMLSelectElement & HTMLTextAreaElement;
const change = async (id: string, value: string) => {
  fireEvent.change(field(id), { target: { value } });
  await flush();
};
const submit = async () => {
  fireEvent.submit(document.querySelector('form')!);
  await flush();
};
const labelOf = (id: string) => document.querySelector(`label[for="${id}"]`)?.textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T15:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  document.documentElement.removeAttribute('data-look');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('«Crear nuevo template» in the new look', () => {
  it('C-1: while the role check runs, «Cargando...» inside the frame, with the breadcrumbs', async () => {
    await nuevo(crearScenario({ session: 'pending' }));
    expect(within(screen.getByTestId('constructor-crear-cargando')).getByRole('status')).toHaveTextContent('Cargando...');
    expect(fx.frames.at(-1)?.breadcrumbs).toEqual(CRUMBS);
    expect(fx.frames.at(-1)?.isAdmin).toBe(true);
  });

  it('C-1: a consultor: «Cargando...», today’s toast and back to the list', async () => {
    await nuevo(crearScenario({ roles: ['consultor'] }));
    expect(screen.getByTestId('constructor-crear-cargando')).toBeInTheDocument();
    expect(fx.log).toContainEqual({ 'toast.error': 'Los consultores solo tienen acceso de lectura al constructor de registros.' });
    expect(fx.log).toContainEqual({ 'router.push': '/admin/assessment-builder' });
  });

  it('C-2: not an admin: «Acceso Denegado», today’s sentence, «Ir al Panel»', async () => {
    await nuevo(crearScenario({ roles: ['docente'] }));
    const denied = screen.getByTestId('constructor-crear-denegado');
    expect(within(denied).getByRole('heading', { level: 1 })).toHaveTextContent('Acceso Denegado');
    expect(denied).toHaveTextContent('No tienes permiso para crear templates de registro.');
    expect(within(denied).getByText('Ir al Panel').closest('a')).toHaveAttribute('href', '/dashboard');
    expect(fx.frames.at(-1)?.isAdmin).toBe(false);
  });

  it('C-3: the form: header, back link, card, fields with today’s ids, labels, options, hints and links', async () => {
    await nuevo(crearScenario());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Constructor de Registros');
    expect(screen.getByText('Crear nuevo template')).toBeInTheDocument();
    expect(screen.getByText('Volver a la lista').closest('a')).toHaveAttribute('href', '/admin/assessment-builder');
    expect(screen.getByRole('heading', { name: 'Nuevo Template de Registro' })).toBeInTheDocument();
    expect(screen.getByText('Crea un nuevo template de registro para una vía de evolución')).toBeInTheDocument();

    expect(labelOf('area')).toBe('Vía de Evolución *');
    expect(field('area').value).toBe('personalizacion');
    expect(Array.from(field('area').options).map((o) => o.textContent)).toEqual([
      'Crecimiento ', 'Aprendizaje ', 'Evaluación ', 'Propósito (Próximamente)', 'Familias (Próximamente)',
      'Trabajo Docente (Próximamente)', 'Liderazgo (Próximamente)',
    ]);
    expect(screen.getByText('Selecciona la vía de evolución para este template')).toBeInTheDocument();

    expect(labelOf('grade_id')).toBe('Nivel *');
    expect(Array.from(field('grade_id').options).map((o) => o.textContent)).toEqual([
      'Selecciona un nivel', 'Kínder Inventado (GT)', 'Primero Inventado ',
    ]);
    expect(
      screen.getByText('Selecciona el nivel educativo para este template. (GT) indica niveles de Generación Tractor.')
    ).toBeInTheDocument();

    expect(labelOf('name')).toBe('Nombre del Template *');
    expect(screen.getByTestId('template-name-input')).toBe(field('name'));
    expect(field('name')).toHaveAttribute('placeholder', 'Ej: Registro de Personalización 2026');

    expect(labelOf('description')).toBe('Descripción');
    expect(field('description')).toHaveAttribute('placeholder', 'Descripción opcional del template...');
    expect(field('description')).toHaveAttribute('rows', '3');
    expect(screen.getByText('Una breve descripción del propósito de este template')).toBeInTheDocument();

    expect(screen.getByText('Cancelar').closest('a')).toHaveAttribute('href', '/admin/assessment-builder');
    const send = screen.getByText('Crear Template').closest('button')!;
    expect(send).toHaveAttribute('type', 'submit');
    expect(field('name')).not.toHaveAttribute('required');
  });

  it('C-4: a school-level vía: the note (test id kept), no grade select; grades loading: the select disabled', async () => {
    await nuevo(crearScenario());
    await change('area', 'liderazgo');
    expect(screen.getByTestId('template-school-via-note')).toHaveTextContent(
      'Esta vía se asigna a una persona del equipo directivo de cada escuela, elegida en Contexto Transversal. El template no lleva nivel.'
    );
    expect(field('grade_id')).toBeNull();
    cleanup();
    await nuevo(crearScenario({ grades: 'pending' }));
    expect(field('grade_id')).toBeDisabled();
  });

  it('C-5: today’s field errors', async () => {
    await nuevo(crearScenario());
    await submit();
    expect(screen.getByText('El nombre es requerido')).toBeInTheDocument();
    expect(screen.getByText('El nivel es requerido')).toBeInTheDocument();
    await change('grade_id', '901');
    await change('name', 'ab');
    await submit();
    expect(screen.getByText('El nombre debe tener al menos 3 caracteres')).toBeInTheDocument();
    expect(screen.queryByText('El nivel es requerido')).toBeNull();
    expect(fx.log.some((e) => typeof e === 'object' && (e as any).method === 'POST')).toBe(false);
    cleanup();
    await nuevo(crearScenario({ rules: { data: null, error: { message: 'synthetic' } } }));
    await change('name', 'Nombre inventado');
    await submit();
    expect(screen.getByText('No se pudieron leer las reglas de asignación por vía. Intente nuevamente.')).toBeInTheDocument();
  });

  it('C-6: the suggested name and its note; the note goes when the name is edited', async () => {
    await nuevo(crearScenario());
    await change('grade_id', '902');
    expect(field('name').value).toBe('CRE_Primero Inventado_2026_V3');
    expect(screen.getByText('Nombre generado automáticamente. Puedes modificarlo.')).toBeInTheDocument();
    await change('name', 'Nombre propio inventado');
    expect(screen.queryByText('Nombre generado automáticamente. Puedes modificarlo.')).toBeNull();
    cleanup();
    await nuevo(crearScenario());
    await change('area', 'liderazgo');
    expect(field('name').value).toBe('LID_2026_V3');
  });

  it('C-6: the click that enters the suggested name keeps it all selected (today’s three handlers)', async () => {
    await nuevo(crearScenario());
    await change('grade_id', '902');
    const input = field('name');
    fireEvent.mouseDown(input);
    input.focus();
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
    const up = new MouseEvent('mouseup', { bubbles: true, cancelable: true });
    input.dispatchEvent(up);
    expect(up.defaultPrevented).toBe(true);
    const second = new MouseEvent('mouseup', { bubbles: true, cancelable: true });
    fireEvent.mouseDown(input);
    input.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(false);
  });

  it('C-7: sent: «Guardando...» on the busy submit button, then today’s POST', async () => {
    await nuevo(crearScenario({ post: 'pending' }));
    await change('grade_id', '902');
    await submit();
    const busy = screen.getByText('Guardando...').closest('button')!;
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('Crear Template')).toBeNull();
    expect(fx.log).toContainEqual(
      expect.objectContaining({
        fetch: '/api/admin/assessment-builder/templates',
        method: 'POST',
        body: JSON.stringify({ area: 'personalizacion', name: 'CRE_Primero Inventado_2026_V3', grade_id: 902 }),
      })
    );
  });

  it('C-7: sent and saved: today’s toast and the new template', async () => {
    await nuevo(crearScenario());
    await change('grade_id', '902');
    await submit();
    expect(fx.log).toContainEqual({ 'toast.success': 'Template creado exitosamente' });
    expect(fx.log).toContainEqual({ 'router.push': '/admin/assessment-builder/tpl-nuevo' });
  });
});
