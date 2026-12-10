// @vitest-environment jsdom
/**
 * Release GC3, part A (redesign, Gestor de Cambio): «Contexto Transversal» in the new look, one case per key
 * of gc3.md Part 2 (CT-1 to CT-13): today's words, test ids, roles and conditions, drawn with the kit. The
 * look is set by hand (`useLook` answered by the fakes); the frame is a marker that prints its props.
 * Every person, school and course is invented.
 */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN,
  CONSULTOR,
  CONTEXT,
  COURSE_CONFLICT,
  COURSE_FREE,
  COURSE_LOCKED,
  COURSE_OTHER,
  DIRECTIVO,
  DOCENTE,
  SCHOOL_ID,
  fakeFetch,
  fakes,
  release,
  resetFakes,
  settle,
  type Scenario,
} from '../../helpers/gc3aFakes';

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3aFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3aFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3aFakes');
  return { useSupabaseClient: () => f.client };
});
vi.mock('react-hot-toast', async () => {
  const f = await import('../../helpers/gc3aFakes');
  return { toast: f.toast, default: f.toast };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../../helpers/gc3aFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', async () => ({
  ResponsiveFunctionalPageHeader: (await import('../../helpers/gc3aFakes')).FakeHeader,
}));
vi.mock('@/contexts/LookContext', async () => ({ useLook: (await import('../../helpers/gc3aFakes')).useFakeLook }));

vi.mock('@/lib/diseno/statusClient', () => ({ DISENO_STATUS_PATH: '/api/school/diseno-2027/status', fetchDisenoStatus: async () => false }))
import TransversalContextDashboard from '@/pages/school/transversal-context/index';

beforeEach(() => {
  for (const a of Array.from(document.body.attributes)) document.body.removeAttribute(a.name);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-03-06T12:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function draw(scenario: Scenario) {
  resetFakes(scenario, 'nuevo');
  const view = render(<TransversalContextDashboard />);
  await settle();
  return view;
}

const frameProps = () => JSON.parse(document.querySelector('[data-marker="MainLayout"]')!.getAttribute('data-props')!);
const CRUMBS = [{ label: 'Gestor de Cambio' }, { label: 'Contexto Transversal' }];
const NO_CONTEXT = { 'GET /api/school/transversal-context?': { body: { context: null, courseStructure: [] } } };

describe('CT-1 loading', () => {
  it('the frame with the crumbs and the kit spinner, no visible words', async () => {
    await draw({ session: 'pending', roles: DIRECTIVO });
    expect(frameProps()).toMatchObject({ breadcrumbs: CRUMBS, isAdmin: false, currentPage: 'transversal-context', pageTitle: '' });
    const spinner = screen.getByRole('status');
    expect(spinner).toHaveTextContent('Cargando…');
    expect(spinner.querySelector('.sr-only')).toHaveTextContent('Cargando…');
    expect(screen.queryByText('Contexto Transversal')).toBeNull();
  });
});

describe('CT-2 denied', () => {
  it.each([
    ['no role', []],
    ['a docente', DOCENTE],
  ])('%s: «Acceso Denegado», today’s sentence, «Ir al Panel» to /dashboard', async (_n, roles) => {
    await draw({ session: 'u-x', roles });
    const box = screen.getByTestId('access-denied');
    expect(within(box).getByRole('heading', { level: 1, name: 'Acceso Denegado' })).toBeInTheDocument();
    expect(box).toHaveTextContent('Solo directivos, consultores y administradores pueden acceder al contexto transversal.');
    expect(within(box).getByRole('link', { name: 'Ir al Panel' })).toHaveAttribute('href', '/dashboard');
    expect(frameProps()).toMatchObject({ breadcrumbs: CRUMBS, isAdmin: false });
  });
});

describe('CT-3 the picker', () => {
  it('admin: the hint, the select with today’s first option, the push on choosing', async () => {
    await draw({ session: 'u-admin', roles: ADMIN });
    expect(screen.getByRole('heading', { level: 1, name: 'Contexto Transversal' })).toBeInTheDocument();
    expect(screen.getAllByText('Selecciona una escuela')).toHaveLength(2);
    expect(screen.getByTestId('school-picker-hint')).toHaveTextContent('Como administrador, selecciona una escuela para ver su contexto transversal.');
    const select = screen.getByRole('combobox');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
      '-- Seleccionar escuela --',
      'Escuela Inventada Norte',
      'Colegio Ficticio Sur',
    ]);
    expect(within(select).getAllByRole('option')[0]).toBeDisabled();
    expect(frameProps().isAdmin).toBe(true);
    fireEvent.change(select, { target: { value: String(SCHOOL_ID) } });
    expect(fakes.log.at(-1)).toEqual({ 'router.push': `/school/transversal-context?school_id=${SCHOOL_ID}` });
  });

  it('consultor: its hint; no school: «No hay escuelas disponibles»', async () => {
    await draw({ session: 'u-c', roles: CONSULTOR, fetch: { 'GET /api/school/transversal-context/schools': { body: { schools: [] } } } });
    expect(screen.getByTestId('school-picker-hint')).toHaveTextContent(
      'Como consultor, selecciona una escuela para consultar su contexto transversal en modo solo lectura.'
    );
    expect(screen.getByText('No hay escuelas disponibles')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(frameProps().isAdmin).toBe(false);
  });

  it('while the schools load: a spinner', async () => {
    await draw({ session: 'u-admin', roles: ADMIN, fetch: { 'GET /api/school/transversal-context/schools': { hold: 's', body: { schools: [] } } } });
    expect(screen.getByRole('status')).toHaveTextContent('Cargando…');
    await release('s');
    expect(screen.getByText('No hay escuelas disponibles')).toBeInTheDocument();
  });
});

describe('the main state', () => {
  it('the header names the school; the frame gets the crumbs and today’s isAdmin', async () => {
    await draw({ session: 'u-directivo', roles: DIRECTIVO });
    expect(screen.getByRole('heading', { level: 1, name: 'Contexto Transversal' })).toBeInTheDocument();
    expect(screen.getByText('Escuela Inventada Norte')).toBeInTheDocument();
    expect(frameProps()).toMatchObject({ breadcrumbs: CRUMBS, isAdmin: true });
    expect(screen.queryByRole('button', { name: /Volver a Selección de Escuelas/ })).toBeNull();
    expect(document.querySelector('[data-marker="ResponsiveFunctionalPageHeader"]')).toBeNull();
  });

  it('CT-4 a consultor at a school: «Vista de solo lectura», role status; no edit, no history, no answers of its own', async () => {
    await draw({ session: 'u-c', roles: CONSULTOR, query: { school_id: String(SCHOOL_ID) } });
    const notice = screen.getByTestId('consultor-read-only-notice');
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveTextContent(
      'Vista de solo lecturaComo consultor puede consultar el contexto transversal de cualquier escuela registrada, pero no puede editarlo ni asignar o cambiar docentes.'
    );
    expect(screen.queryByRole('link', { name: /Editar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Historial — / })).toBeNull();
    expect(screen.queryByText('¿Qué espera del programa?')).toBeNull();
    expect(screen.queryByTestId(`open-assign-docente-${COURSE_FREE}`)).toBeNull();
    expect(screen.queryByTestId(`open-replace-docente-${COURSE_LOCKED}`)).toBeNull();
    expect(screen.getByRole('button', { name: /Volver a Selección de Escuelas/ })).toBeInTheDocument();
    expect(frameProps().isAdmin).toBe(false);
  });

  it('CT-5 complete: «Contexto Estructural», the date, «Editar» to the edit page', async () => {
    await draw({ session: 'u-directivo', roles: DIRECTIVO });
    expect(screen.getByText(/^Última actualización: /)).toHaveTextContent(`Última actualización: ${new Date(CONTEXT.updated_at).toLocaleDateString('es-CL')}`);
    expect(screen.getByRole('link', { name: 'Editar' })).toHaveAttribute('href', `/school/transversal-context/edit?school_id=${SCHOOL_ID}`);
    expect(screen.getByRole('link', { name: 'Ver Plan de Migración' })).toHaveAttribute('href', `/school/migration-plan?school_id=${SCHOOL_ID}`);
  });

  it('CT-5 incomplete: «Cuestionario pendiente», today’s sentence by viewer, «Completar»', async () => {
    const incomplete = { 'GET /api/school/transversal-context?': { body: { context: { ...CONTEXT, period_system: null }, courseStructure: [] } } };
    await draw({ session: 'u-directivo', roles: DIRECTIVO, fetch: incomplete });
    expect(screen.getByText('Cuestionario pendiente')).toBeInTheDocument();
    expect(screen.getByText('Complete el cuestionario transversal para configurar su escuela')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Completar' })).toHaveAttribute('href', `/school/transversal-context/edit?school_id=${SCHOOL_ID}`);
  });

  it('CT-5 incomplete for an admin and for a consultor', async () => {
    const incomplete = { 'GET /api/school/transversal-context?': { body: { context: { ...CONTEXT, total_students: null }, courseStructure: [] } } };
    await draw({ session: 'u-a', roles: ADMIN, query: { school_id: String(SCHOOL_ID) }, fetch: incomplete });
    expect(
      screen.getByText('El equipo directivo debe completar el cuestionario transversal; como administrador también puede completarlo')
    ).toBeInTheDocument();
  });

  it('CT-6 the completion row: two badges in the new look', async () => {
    await draw({ session: 'u-directivo', roles: DIRECTIVO });
    expect(screen.getAllByText('Contexto Estructural').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Preguntas de Contexto')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Completado por Directiva Inventada' })).toHaveAttribute('data-tone', 'success');
    expect(screen.getByText('Pendiente')).toHaveAttribute('data-tone', 'warning');
  });

  it('CT-6 no completion data: no row', async () => {
    await draw({ session: 'u-directivo', roles: DIRECTIVO, fetch: { 'GET /api/school/completion-status': { body: { status: {} } } } });
    expect(screen.queryByText('Preguntas de Contexto')).toBeNull();
  });

  it('CT-7 the answers, by kind, with today’s words', async () => {
    await draw({ session: 'u-directivo', roles: DIRECTIVO });
    const card = (q: string) => screen.getByRole('heading', { level: 3, name: new RegExp(q.replace(/[?¿()]/g, '.')) }).closest('div.min-w-0')!;
    expect(card('¿Cuántos estudiantes tiene la escuela?')).toHaveTextContent('1.234');
    expect(screen.getByRole('heading', { level: 3, name: 'Niveles educativos (3 seleccionados)' })).toBeInTheDocument();
    const levels = card('Niveles educativos');
    expect(within(levels as HTMLElement).getAllByText(/Kinder|3° Básico|1° Medio/).map((e) => e.textContent)).toEqual(['Kinder', '3° Básico', '1° Medio']);
    expect(card('Cursos por nivel')).toHaveTextContent('Kinder1');
    expect(card('Año de implementación')).toHaveTextContent('Año 2En Desarrollo - Segundo año de transformación');
    expect(card('Sistema de períodos')).toHaveTextContent('semestral2 períodos por año académico');
    expect(card('Programa Inicia')).toHaveTextContent('Sí40 horas/año');
    expect(card('¿Qué espera del programa?')).toHaveTextContent('Más trabajo colaborativo');
    expect(card('¿Tiene biblioteca?')).toHaveTextContent('Sí');
    expect(card('Talleres que ofrece')).toHaveTextContent('Teatro, Ajedrez');
    expect(card('Comentario libre')).toHaveTextContent('Sin respuesta');
    expect(screen.queryByText('Pregunta inactiva')).toBeNull();
    expect(screen.queryByText('Widget desconocido')).toBeNull();
  });

  it('CT-9 the courses: tones by state, today’s controls and words', async () => {
    await draw({ session: 'u-directivo', roles: DIRECTIVO });
    expect(screen.getByText('Estructura de Cursos')).toBeInTheDocument();
    expect(screen.getByText('4 cursos configurados')).toBeInTheDocument();
    expect(screen.getByTestId(`course-card-${COURSE_FREE}`)).toHaveAttribute('data-tone', 'neutral');
    expect(screen.getByTestId(`course-card-${COURSE_LOCKED}`)).toHaveAttribute('data-tone', 'accent');
    expect(screen.getByTestId(`course-card-${COURSE_CONFLICT}`)).toHaveAttribute('data-tone', 'error');
    expect(screen.getByTestId(`open-assign-docente-${COURSE_FREE}`)).toHaveTextContent('Asignar');
    expect(screen.getByTestId(`open-assign-docente-${COURSE_OTHER}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`open-assign-docente-${COURSE_LOCKED}`)).toBeNull();
    expect(screen.queryByTestId(`open-assign-docente-${COURSE_CONFLICT}`)).toBeNull();
    expect(screen.getByTestId(`course-assignment-locked-${COURSE_LOCKED}`)).toHaveTextContent('No es posible desasignar desde esta página.');
    expect(screen.getByTestId(`open-replace-docente-${COURSE_LOCKED}`)).toHaveTextContent('Cambiar docente');
    expect(screen.getByTestId(`resend-registros-${COURSE_LOCKED}`)).toHaveTextContent('Reenviar registros');
    expect(screen.getByTestId('course-active-assignment-a-uno')).toHaveTextContent('Docente Inventada Uno');
    expect(screen.getByTestId('course-active-assignment-a-tres')).toHaveTextContent('d-tres');
    expect(screen.queryByTestId('course-active-assignment-a-old')).toBeNull();
    const warning = screen.getByTestId(`course-assignment-integrity-warning-${COURSE_CONFLICT}`);
    expect(warning).toHaveAttribute('role', 'alert');
    expect(warning).toHaveTextContent('Estado de asignación inválido');
    expect(warning).toHaveTextContent('Este curso registra 2 docentes activos y solo debe tener uno.');
    expect(screen.getByRole('heading', { level: 4, name: '3° Básico' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 4, name: '1° Medio' })).toBeInTheDocument();
  });

  it('CT-9 the resend button is disabled while its request runs', async () => {
    await draw({
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'POST /api/school/transversal-context/assign-docente': { hold: 'r', body: { success: true, message: 'ok' } } },
    });
    fireEvent.click(screen.getByTestId(`resend-registros-${COURSE_LOCKED}`));
    await settle();
    expect(screen.getByTestId(`resend-registros-${COURSE_LOCKED}`)).toBeDisabled();
    await release('r');
    expect(screen.getByTestId(`resend-registros-${COURSE_LOCKED}`)).toBeEnabled();
  });

  it('CT-10 and CT-11: the vías and the two histories, each once, after the courses', async () => {
    await draw({ session: 'u-directivo', roles: DIRECTIVO });
    expect(screen.getAllByTestId('via-responsibles-section')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Historial — Contexto Estructural' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Historial — Preguntas de Contexto' })).toBeInTheDocument();
    const order = [
      screen.getByText('Estructura de Cursos'),
      screen.getByTestId('via-responsibles-section'),
      screen.getByRole('button', { name: 'Historial — Contexto Estructural' }),
      screen.getByRole('button', { name: 'Historial — Preguntas de Contexto' }),
    ];
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('CT-12 no context: today’s empty state by viewer; no vías, no histories', async () => {
    await draw({ session: 'u-directivo', roles: DIRECTIVO, fetch: NO_CONTEXT });
    expect(screen.getByRole('heading', { level: 3, name: 'Configure su escuela' })).toBeInTheDocument();
    expect(
      screen.getByText('Complete el cuestionario transversal para configurar los datos de su escuela y habilitar los registros de transformación.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Completar Cuestionario' })).toHaveAttribute('href', `/school/transversal-context/edit?school_id=${SCHOOL_ID}`);
    expect(screen.queryByTestId('via-responsibles-section')).toBeNull();
    expect(screen.queryByRole('button', { name: /Historial — / })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ver Plan de Migración' })).toBeNull();
  });

  it('CT-12 no context, admin and consultor', async () => {
    await draw({ session: 'u-a', roles: ADMIN, query: { school_id: String(SCHOOL_ID) }, fetch: NO_CONTEXT });
    expect(screen.getByRole('heading', { level: 3, name: 'Escuela sin configurar' })).toBeInTheDocument();
    expect(screen.getByText(/Como administrador puede completarlo ahora\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Completar Cuestionario' })).toBeInTheDocument();
  });

  it('CT-12 no context, consultor: no action', async () => {
    await draw({ session: 'u-c', roles: CONSULTOR, query: { school_id: String(SCHOOL_ID) }, fetch: NO_CONTEXT });
    expect(screen.getByRole('heading', { level: 3, name: 'Escuela sin configurar' })).toBeInTheDocument();
    expect(screen.getByText(/No hay contexto que consultar por ahora\./)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Completar Cuestionario' })).toBeNull();
  });
});

describe('CT-8 and CT-13: the two dialogs and their notices', () => {
  it('assign: the kit dialog, the roster with roles, «Asignando...», then the warning notice (closable)', async () => {
    await draw({
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: {
        'POST /api/school/transversal-context/assign-docente': { hold: 'a', body: { success: true, message: 'Docente asignado', warnings: ['Falta un instrumento'] } },
      },
    });
    fireEvent.click(screen.getByTestId(`open-assign-docente-${COURSE_FREE}`));
    await settle();
    const dialog = screen.getByRole('dialog', { name: 'Asignar Docente' });
    expect(dialog).toHaveTextContent('Asignar docente al curso 3° Básico A');
    const select = within(dialog).getByLabelText('Seleccionar Docente');
    expect(select).toHaveAttribute('data-testid', 'assign-docente-select');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
      '-- Seleccionar --',
      'Docente Inventada Uno — Docente',
      'Docente Inventado Cuatro — Docente, Líder generación',
      'cinco@ejemplo.invalid',
    ]);
    expect(screen.getByTestId('assign-docente-submit')).toBeDisabled();
    expect(screen.getByTestId('assign-docente-close')).toBeInTheDocument();
    fireEvent.change(select, { target: { value: 'd-cuatro' } });
    await settle();
    fireEvent.click(screen.getByTestId('assign-docente-submit'));
    await settle();
    expect(screen.getByTestId('assign-docente-submit')).toHaveTextContent('Asignando...');
    expect(screen.getByTestId('assign-docente-submit')).toBeDisabled();
    await release('a');
    expect(screen.queryByRole('dialog')).toBeNull();
    const notice = screen.getByTestId('assign-docente-warnings');
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveAttribute('data-tone', 'warning');
    expect(notice).toHaveTextContent('Docente asignado con advertencias: 3° Básico A');
    expect(notice).toHaveTextContent('Falta un instrumento');
    expect(screen.getByTestId('assign-docente-warnings-dismiss')).toHaveAttribute('title', 'Cerrar');
    fireEvent.click(screen.getByTestId('assign-docente-warnings-dismiss'));
    await settle();
    expect(screen.queryByTestId('assign-docente-warnings')).toBeNull();
  });

  it('assign refused: the error inside, role alert, with its warnings; Escape closes as «Cancelar»', async () => {
    await draw({
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: {
        'POST /api/school/transversal-context/assign-docente': { status: 422, body: { error: 'Sin instrumentos', warnings: ['Revise A'] } },
      },
    });
    fireEvent.click(screen.getByTestId(`open-assign-docente-${COURSE_OTHER}`));
    await settle();
    fireEvent.change(screen.getByTestId('assign-docente-select'), { target: { value: 'd-uno' } });
    await settle();
    fireEvent.click(screen.getByTestId('assign-docente-submit'));
    await settle();
    const error = screen.getByTestId('assign-docente-error');
    expect(error).toHaveAttribute('role', 'alert');
    expect(error).toHaveTextContent('No se pudo completar la asignaciónSin instrumentosRevise A');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('assign: the roster loading, then empty', async () => {
    await draw({
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'GET /api/school/transversal-context/docentes': { hold: 'd', body: { docentes: [] } } },
    });
    fireEvent.click(screen.getByTestId(`open-assign-docente-${COURSE_FREE}`));
    await settle();
    expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('Cargando…');
    await release('d');
    expect(screen.getByText('No hay docentes disponibles para asignar')).toBeInTheDocument();
    expect(screen.getByText('Todos los docentes ya están asignados o no hay docentes en esta escuela')).toBeInTheDocument();
  });

  it('replace: the current docente, the explanation, the reason asked, «Cambiando...», the success notice', async () => {
    await draw({
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: {
        'POST /api/school/transversal-context/replace-docente': [
          { status: 409, body: { code: 'reason_required', error: 'Indique el motivo' } },
          { hold: 'r', body: { success: true, message: 'Docente cambiado' } },
        ],
      },
    });
    fireEvent.click(screen.getByTestId(`open-replace-docente-${COURSE_LOCKED}`));
    await settle();
    const dialog = screen.getByRole('dialog', { name: 'Cambiar Docente' });
    expect(dialog).toHaveTextContent('Curso 3° Básico B');
    expect(screen.getByTestId('replace-docente-current')).toHaveTextContent('Docente actual: Docente Inventada Uno');
    expect(dialog).toHaveTextContent('Las respuestas nunca se transfieren.');
    const select = within(dialog).getByLabelText('Nuevo docente');
    expect(within(select).queryByText(/Docente Inventada Uno/)).toBeNull();
    fireEvent.change(select, { target: { value: 'd-cuatro' } });
    await settle();
    fireEvent.click(screen.getByTestId('replace-docente-submit'));
    await settle();
    expect(screen.getByTestId('replace-docente-error')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('replace-docente-error')).toHaveTextContent('El registro ya comenzóIndique el motivo');
    const reason = screen.getByTestId('replace-docente-reason');
    expect(reason).toHaveAttribute('aria-label', 'Motivo del cambio');
    expect(reason).toHaveAttribute('maxlength', '500');
    expect(screen.getByTestId('replace-docente-submit')).toHaveTextContent('Cerrar registro y cambiar docente');
    expect(screen.getByTestId('replace-docente-submit')).toBeDisabled();
    fireEvent.change(reason, { target: { value: 'Motivo inventado' } });
    await settle();
    fireEvent.click(screen.getByTestId('replace-docente-submit'));
    await settle();
    expect(screen.getByTestId('replace-docente-submit')).toHaveTextContent('Cambiando...');
    await release('r');
    expect(screen.queryByRole('dialog')).toBeNull();
    const notice = screen.getByTestId('replace-docente-success');
    expect(notice).toHaveAttribute('data-tone', 'success');
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveTextContent('Docente cambiado: 3° Básico BDocente cambiado');
    fireEvent.click(screen.getByTestId('replace-docente-success-dismiss'));
    await settle();
    expect(screen.queryByTestId('replace-docente-success')).toBeNull();
  });

  it('replace: nobody else; the veil’s X closes it', async () => {
    await draw({
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'GET /api/school/transversal-context/docentes': { body: { docentes: [{ id: 'd-uno', name: 'Docente Inventada Uno', email: null }] } } },
    });
    fireEvent.click(screen.getByTestId(`open-replace-docente-${COURSE_LOCKED}`));
    await settle();
    expect(screen.getByText('No hay otros docentes disponibles en esta escuela')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('replace-docente-close'));
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
