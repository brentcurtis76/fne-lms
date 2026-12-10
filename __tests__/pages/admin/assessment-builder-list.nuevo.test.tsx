// @vitest-environment jsdom
/**
 * Release GC4, part A: the «Constructor de Registros» list in the new look, one case per state of gc4.md Part 2
 * (L-1 to L-12), with today's words, test ids, links and conditions. A tester on «Diseño nuevo» under the real
 * look provider; the frame is a marker. Every account and template is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import {
  ADMIN_ID,
  COUNTS,
  RULES,
  T_DRAFT,
  T_LID,
  T_OLD,
  T_PUB,
  clickAction,
  clickText,
  flush,
  listaScenario,
  rowOf,
  stubConfirm,
} from '../../helpers/gc4AFakes';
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
  ResponsiveFunctionalPageHeader: (await import('../../helpers/gc4AFakes')).SearchingHeader,
}));

import { LookProvider } from '@/contexts/LookContext';
import AssessmentBuilderIndex from '@/pages/admin/assessment-builder/index';

const CRUMBS = [{ label: 'Gestor de Cambio' }, { label: 'Constructor de Registros' }];
const DELETE_Q = `¿Estás seguro de eliminar el template "${T_DRAFT.name}"? Esta acción no se puede deshacer.`;
const ARCHIVE_Q = `¿Estás seguro de archivar el template "${T_PUB.name}"? No podrá ser usado para nuevos registros.`;

async function nuevo(scenario: Scenario) {
  reset(scenario);
  auth.startWith(account(ADMIN_ID, 'nuevo'));
  const view = render(
    <AuthHarness>
      <LookProvider>
        <AssessmentBuilderIndex />
      </LookProvider>
    </AuthHarness>
  );
  await settle();
  return view;
}

const titles = (row: HTMLElement) => Array.from(row.querySelectorAll('[title]')).map((el) => el.getAttribute('title'));
const requestsOf = (method: string) =>
  fx.log.filter((entry) => typeof entry === 'object' && entry !== null && (entry as any).method === method);
const escape = async () => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  await flush();
};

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

describe('«Constructor de Registros» list in the new look', () => {
  it('L-1: while the role check runs, «Cargando...» inside the frame, with the breadcrumbs', async () => {
    await nuevo(listaScenario({ session: 'pending' }));
    const loading = screen.getByTestId('constructor-lista-cargando');
    expect(within(loading).getByRole('status')).toHaveTextContent('Cargando...');
    expect(fx.frames.at(-1)?.breadcrumbs).toEqual(CRUMBS);
    expect(fx.frames.at(-1)?.isAdmin).toBe(true);
    expect(screen.queryByTestId('constructor-lista-nuevo')).toBeNull();
  });

  it('L-2: neither admin nor consultor: «Acceso Denegado», today’s sentence, «Ir al Panel» to /dashboard', async () => {
    await nuevo(listaScenario({ roles: ['docente'] }));
    const denied = screen.getByTestId('constructor-lista-denegado');
    expect(within(denied).getByRole('heading', { level: 1 })).toHaveTextContent('Acceso Denegado');
    expect(denied).toHaveTextContent('No tienes permiso para acceder al Constructor de Registros.');
    expect(within(denied).getByText('Ir al Panel').closest('a')).toHaveAttribute('href', '/dashboard');
    expect(fx.frames.at(-1)?.isAdmin).toBe(false);
    expect(fx.frames.at(-1)?.breadcrumbs).toEqual(CRUMBS);
  });

  it('L-3: the header, the two tabs by hand (no aria added), the vía card only on the active tab', async () => {
    await nuevo(listaScenario());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Constructor de Registros');
    expect(screen.getByText('3 templates')).toBeInTheDocument();
    const search = screen.getByPlaceholderText('Buscar templates...');
    expect(search).toHaveAttribute('aria-label', 'Buscar');

    const nav = document.querySelector('nav')!;
    const tabs = Array.from(nav.querySelectorAll('button'));
    expect(tabs.map((b) => b.textContent?.trim())).toEqual(['Activos', 'Archivados']);
    for (const tab of tabs) {
      expect(tab.getAttributeNames().filter((n) => n.startsWith('aria-') || n === 'role')).toEqual([]);
    }
    expect(screen.queryByRole('tablist')).toBeNull();

    const card = screen.getByTestId('via-rules-card');
    expect(card).toHaveTextContent('Quién responde cada vía');
    expect(within(card).getAllByRole('listitem')).toHaveLength(RULES.length);
    expect(within(card).getByText('Liderazgo').nextSibling).toHaveTextContent('Responsable del equipo directivo');
    expect(within(card).getByText('Crecimiento').nextSibling).toHaveTextContent('Docente del curso');
    expect(card).toHaveTextContent('El responsable del equipo directivo se elige por escuela en Contexto Transversal.');

    await clickText(document.body, 'Archivados');
    expect(screen.queryByTestId('via-rules-card')).toBeNull();
    expect(screen.getByText('1 template')).toBeInTheDocument();
  });

  it('L-3: without the vía rules, no card', async () => {
    await nuevo(listaScenario({ rules: { data: null, error: { message: 'synthetic' } } }));
    expect(screen.getByTestId('constructor-lista-nuevo')).toBeInTheDocument();
    expect(screen.queryByTestId('via-rules-card')).toBeNull();
  });

  it('L-3: the filters keep today’s options and change the request', async () => {
    await nuevo(listaScenario());
    const [status, area] = Array.from(document.querySelectorAll('select'));
    expect(Array.from(status.options).map((o) => o.textContent)).toEqual(['Todos los estados', 'Borrador', 'Publicado']);
    expect(Array.from(area.options).map((o) => o.textContent)).toEqual([
      'Todas las áreas', 'Crecimiento', 'Aprendizaje', 'Evaluación', 'Propósito', 'Familias', 'Trabajo Docente', 'Liderazgo',
    ]);
    fireEvent.change(status, { target: { value: 'draft' } });
    fireEvent.change(area, { target: { value: 'evaluacion' } });
    await flush();
    expect(fx.log).toContainEqual(
      expect.objectContaining({ fetch: '/api/admin/assessment-builder/templates?status=draft&area=evaluacion&archived=false' })
    );
  });

  it('L-4: «Nuevo Template» only for an admin on the active tab', async () => {
    await nuevo(listaScenario());
    const create = screen.getByTestId('create-template-btn');
    expect(create.tagName).toBe('A');
    expect(create).toHaveAttribute('href', '/admin/assessment-builder/create');
    expect(create).toHaveTextContent('Nuevo Template');
    await clickText(document.body, 'Archivados');
    expect(screen.queryByTestId('create-template-btn')).toBeNull();
    cleanup();
    await nuevo(listaScenario({ roles: ['consultor'] }));
    expect(screen.getByTestId('constructor-lista-nuevo')).toBeInTheDocument();
    expect(screen.queryByTestId('create-template-btn')).toBeNull();
  });

  it('L-5: the templates loading: «Cargando templates...»', async () => {
    await nuevo(listaScenario({ templates: 'pending' }));
    expect(screen.getByText('Cargando templates...')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('L-6: no archived templates: today’s title and line', async () => {
    await nuevo(listaScenario({ archived: [] }));
    await clickText(document.body, 'Archivados');
    expect(screen.getByRole('heading', { name: 'No hay templates archivados' })).toBeInTheDocument();
    expect(screen.getByText('Los templates archivados aparecerán aquí')).toBeInTheDocument();
    expect(screen.queryByText('Crear Template')).toBeNull();
  });

  it('L-7: no templates: «No hay templates todavía» and «Crear Template» for an admin only', async () => {
    await nuevo(listaScenario({ active: [] }));
    expect(screen.getByRole('heading', { name: 'No hay templates todavía' })).toBeInTheDocument();
    expect(screen.getByText('¡Comienza creando tu primer template de registro!')).toBeInTheDocument();
    expect(screen.getByText('Crear Template').closest('a')).toHaveAttribute('href', '/admin/assessment-builder/create');
    cleanup();
    await nuevo(listaScenario({ active: [], roles: ['consultor'] }));
    expect(screen.getByRole('heading', { name: 'No hay templates todavía' })).toBeInTheDocument();
    expect(screen.queryByText('Crear Template')).toBeNull();
  });

  it('L-7: a search with no result: «No se encontraron templates», no link', async () => {
    await nuevo(listaScenario());
    fireEvent.change(screen.getByPlaceholderText('Buscar templates...'), { target: { value: 'zzz-inventado' } });
    await flush();
    expect(screen.getByRole('heading', { name: 'No se encontraron templates' })).toBeInTheDocument();
    expect(screen.getByText('Intenta con otros términos de búsqueda o filtros')).toBeInTheDocument();
    expect(screen.queryByText('Crear Template')).toBeNull();
    expect(fx.log).toContainEqual(
      expect.objectContaining({ fetch: '/api/admin/assessment-builder/templates?search=zzz-inventado&archived=false' })
    );
  });

  it('L-8: the rows: name, grade, description, vía, version, status badge, date; actions by today’s conditions', async () => {
    await nuevo(listaScenario());
    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(headers).toEqual(['Nombre', 'Área', 'Versión', 'Estado', 'Actualizado', 'Acciones']);

    const draft = rowOf(document, T_DRAFT.name);
    expect(draft).toHaveTextContent(T_DRAFT.grade.name);
    expect(draft).toHaveTextContent(T_DRAFT.description);
    expect(draft).toHaveTextContent('Evaluación');
    expect(draft).toHaveTextContent('1.0');
    expect(draft).toHaveTextContent(new Date(T_DRAFT.updated_at).toLocaleDateString('es-CL'));
    const draftBadge = within(draft).getByTestId('template-status-badge');
    expect(draftBadge).toHaveTextContent('Borrador');
    expect(draftBadge).toHaveAttribute('data-tone', 'warning');
    expect(titles(draft)).toEqual(['Editar', 'Duplicar', 'Eliminar']);
    expect(draft.querySelector('[title="Editar"]')).toHaveAttribute('href', `/admin/assessment-builder/${T_DRAFT.id}`);

    const pub = rowOf(document, T_PUB.name);
    expect(within(pub).getByTestId('template-status-badge')).toHaveTextContent('Publicado');
    expect(within(pub).getByTestId('template-status-badge')).toHaveAttribute('data-tone', 'success');
    expect(titles(pub)).toEqual(['Editar', 'Duplicar', 'Archivar']);
    expect(rowOf(document, T_LID.name)).toHaveTextContent('Liderazgo');

    for (const button of Array.from(document.querySelectorAll('td [title]'))) {
      expect(button.getAttributeNames().filter((n) => n.startsWith('aria-'))).toEqual([]);
    }

    await clickText(document.body, 'Archivados');
    const old = rowOf(document, T_OLD.name);
    expect(titles(old)).toEqual(['Ver', 'Restaurar', 'Eliminar']);
  });

  it('L-8: a consultor sees «Ver» only', async () => {
    await nuevo(listaScenario({ roles: ['consultor'] }));
    for (const name of [T_DRAFT.name, T_PUB.name, T_LID.name]) {
      expect(titles(rowOf(document, name))).toEqual(['Ver']);
    }
  });

  it('L-8: a busy row: its action disabled while it runs', async () => {
    await nuevo(listaScenario({ fetch: (key) => (key.endsWith('?action=restore') ? 'pending' : undefined) }));
    await clickText(document.body, 'Archivados');
    await clickAction(document, T_OLD.name, 'Restaurar');
    expect(rowOf(document, T_OLD.name).querySelector('[title="Restaurar"]')).toBeDisabled();
    expect(rowOf(document, T_OLD.name).querySelector('[title="Eliminar"]')).not.toBeDisabled();
  });

  it('L-9: deleting a draft asks in the kit’s window with today’s words, «Aceptar»/«Cancelar», red; Escape is «no»', async () => {
    const browserBox = stubConfirm([true]);
    await nuevo(listaScenario());
    await clickAction(document, T_DRAFT.name, 'Eliminar');
    const box = screen.getByTestId('assessment-builder-confirm');
    expect(within(box).getByRole('heading')).toHaveTextContent(DELETE_Q);
    expect(box).not.toHaveTextContent('Confirmar acción');
    expect(screen.getByTestId('assessment-builder-confirm-cancel')).toHaveTextContent('Cancelar');
    expect(screen.getByTestId('assessment-builder-confirm-cancel')).toHaveFocus();
    const yes = screen.getByTestId('assessment-builder-confirm-confirm');
    expect(yes).toHaveTextContent('Aceptar');
    expect(yes.className).toContain('bg-red-600');
    await escape();
    expect(screen.queryByTestId('assessment-builder-confirm')).toBeNull();
    expect(requestsOf('DELETE')).toEqual([]);
    expect(browserBox).not.toHaveBeenCalled();

    await clickAction(document, T_DRAFT.name, 'Eliminar');
    fireEvent.click(screen.getByTestId('assessment-builder-confirm-confirm'));
    await flush();
    expect(requestsOf('DELETE')).toHaveLength(1);
    expect(fx.log).toContainEqual({ 'toast.success': 'Template eliminado correctamente' });
    expect(() => rowOf(document, T_DRAFT.name)).toThrow();
    expect(browserBox).not.toHaveBeenCalled();
  });

  it('L-10: archiving asks in the kit’s window with today’s words, default tone; «Cancelar» is «no»', async () => {
    const browserBox = stubConfirm([true]);
    await nuevo(listaScenario());
    await clickAction(document, T_PUB.name, 'Archivar');
    const box = screen.getByTestId('assessment-builder-confirm');
    expect(within(box).getByRole('heading')).toHaveTextContent(ARCHIVE_Q);
    const yes = screen.getByTestId('assessment-builder-confirm-confirm');
    expect(yes).toHaveTextContent('Aceptar');
    expect(yes.className).not.toContain('bg-red-600');
    fireEvent.click(screen.getByTestId('assessment-builder-confirm-cancel'));
    await flush();
    expect(requestsOf('POST')).toEqual([]);

    await clickAction(document, T_PUB.name, 'Archivar');
    fireEvent.click(screen.getByTestId('assessment-builder-confirm-confirm'));
    await flush();
    expect(fx.log).toContainEqual(
      expect.objectContaining({ fetch: `/api/admin/assessment-builder/templates/${T_PUB.id}/archive`, method: 'POST' })
    );
    expect(fx.log).toContainEqual({ 'toast.success': 'Template archivado correctamente' });
    expect(browserBox).not.toHaveBeenCalled();
  });

  // Send-back 1, point 2: the look can leave «nuevo» while a question is open without anyone answering it (here
  // the session's account changes, as a sign-out or sign-in in another tab does).
  it('L-9/L-10: a question open when the look leaves «nuevo» is answered «no»: nothing sent, and it is not there when the look returns', async () => {
    const browserBox = stubConfirm([true, true]);
    await nuevo(listaScenario());
    await clickAction(document, T_DRAFT.name, 'Eliminar');
    expect(screen.getByTestId('assessment-builder-confirm')).toBeInTheDocument();
    await auth.switchTo('otra-cuenta-inventada');
    await flush();
    expect(screen.queryByTestId('constructor-lista-nuevo')).toBeNull();
    expect(screen.queryByTestId('assessment-builder-confirm')).toBeNull();
    await auth.switchTo(ADMIN_ID);
    await flush();
    expect(screen.getByTestId('constructor-lista-nuevo')).toBeInTheDocument();
    expect(screen.queryByTestId('assessment-builder-confirm')).toBeNull();
    expect(requestsOf('DELETE')).toEqual([]);

    // The same for the archive question; afterwards a new question is asked and answered as usual.
    await clickAction(document, T_PUB.name, 'Archivar');
    expect(screen.getByTestId('assessment-builder-confirm')).toBeInTheDocument();
    await auth.switchTo('otra-cuenta-inventada');
    await flush();
    await auth.switchTo(ADMIN_ID);
    await flush();
    expect(screen.queryByTestId('assessment-builder-confirm')).toBeNull();
    expect(requestsOf('POST')).toEqual([]);
    await clickAction(document, T_DRAFT.name, 'Eliminar');
    fireEvent.click(screen.getByTestId('assessment-builder-confirm-confirm'));
    await flush();
    expect(requestsOf('DELETE')).toHaveLength(1);
    expect(browserBox).not.toHaveBeenCalled();
  });

  it('L-11: delete with data: today’s words and counts, not dismissable, «Eliminando...», «Cancelar» closes', async () => {
    await nuevo(listaScenario({ fetch: (key) => (key.endsWith('?confirm=true') ? 'pending' : undefined) }));
    await clickText(document.body, 'Archivados');
    await clickAction(document, T_OLD.name, 'Eliminar');
    const box = screen.getByTestId('assessment-builder-delete-confirm');
    expect(within(box).getByRole('heading')).toHaveTextContent('Confirmar Eliminación');
    expect(box).toHaveTextContent(`¿Estás seguro de eliminar el template "${T_OLD.name}"?`);
    expect(within(box).getByText(`"${T_OLD.name}"`).tagName).toBe('STRONG');
    expect(box).toHaveTextContent('⚠️ Este template tiene datos asociados:');
    expect(within(box).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      `• ${COUNTS.instances} registros`,
      `• ${COUNTS.responses} respuestas`,
      `• ${COUNTS.snapshots} versiones guardadas`,
      `• ${COUNTS.modules} módulos`,
    ]);
    expect(box).toHaveTextContent('Esta acción es permanente y no se puede deshacer.');
    expect(within(box).queryByRole('button', { name: 'Cerrar' })).toBeNull();

    await escape();
    expect(screen.getByTestId('assessment-builder-delete-confirm')).toBeInTheDocument();

    await clickText(box, 'Eliminar Permanentemente');
    expect(within(box).getByText('Eliminando...').closest('button')).toBeDisabled();
    expect(fx.log).toContainEqual(
      expect.objectContaining({ fetch: `/api/admin/assessment-builder/templates/${T_OLD.id}?confirm=true`, method: 'DELETE' })
    );
    await clickText(box, 'Cancelar');
    expect(screen.queryByTestId('assessment-builder-delete-confirm')).toBeNull();
  });

  it('L-11: asked without counts: no list', async () => {
    await nuevo(listaScenario({ deleteProbe: { body: { requiresConfirmation: true } } }));
    await clickText(document.body, 'Archivados');
    await clickAction(document, T_OLD.name, 'Eliminar');
    const box = screen.getByTestId('assessment-builder-delete-confirm');
    expect(box).not.toHaveTextContent('Este template tiene datos asociados');
    expect(within(box).queryAllByRole('listitem')).toHaveLength(0);
  });

  it('L-12: duplicate: today’s words, ids, grade select and hint; Duplicar disabled without a name; not dismissable', async () => {
    await nuevo(listaScenario({ fetch: (key) => (key.endsWith('/duplicate') ? 'pending' : undefined) }));
    await clickAction(document, T_PUB.name, 'Duplicar');
    const box = screen.getByTestId('assessment-builder-duplicate');
    expect(within(box).getByRole('heading')).toHaveTextContent('Duplicar Template');
    expect(box).toHaveTextContent(
      `Se creará una copia del template "${T_PUB.name}" con todos sus módulos, indicadores y expectativas.`
    );
    const name = within(box).getByLabelText(/Nombre del nuevo template/) as HTMLInputElement;
    expect(name.id).toBe('duplicate-name');
    expect(name.value).toBe(`${T_PUB.name} (copia)`);
    expect(name).toHaveAttribute('placeholder', 'Nombre del template');
    const grade = within(box).getByLabelText(/Nivel/) as HTMLSelectElement;
    expect(grade.id).toBe('duplicate-grade');
    expect(grade.value).toBe(String(T_PUB.grade_id));
    expect(Array.from(grade.options).map((o) => o.textContent)).toEqual([
      'Selecciona un nivel', 'Kínder Inventado (GT)', 'Primero Inventado ',
    ]);
    expect(box).toHaveTextContent('Puede ser el mismo nivel que el original o diferente.');
    expect(within(box).queryByRole('button', { name: 'Cerrar' })).toBeNull();

    fireEvent.change(name, { target: { value: '   ' } });
    await flush();
    expect(within(box).getByText('Duplicar Template', { selector: 'button' })).toBeDisabled();
    fireEvent.change(name, { target: { value: 'Copia inventada' } });
    await flush();
    expect(within(box).getByText('Duplicar Template', { selector: 'button' })).not.toBeDisabled();

    await escape();
    expect(screen.getByTestId('assessment-builder-duplicate')).toBeInTheDocument();

    await clickText(box, 'Duplicar Template');
    expect(within(box).getByText('Duplicando...', { selector: 'button' })).toBeDisabled();
    expect(within(box).getByText('Cancelar', { selector: 'button' })).toBeDisabled();
    expect(fx.log).toContainEqual(
      expect.objectContaining({ body: JSON.stringify({ name: 'Copia inventada', grade_id: T_PUB.grade_id }) })
    );
  });

  it('L-12: duplicate a school-level vía: the note, no grade select; «Cancelar» closes', async () => {
    await nuevo(listaScenario());
    await clickAction(document, T_LID.name, 'Duplicar');
    const box = screen.getByTestId('assessment-builder-duplicate');
    expect(box).toHaveTextContent(
      'Esta vía se asigna a una persona del equipo directivo de cada escuela: la copia no lleva nivel.'
    );
    expect(box.querySelector('#duplicate-grade')).toBeNull();
    await clickText(box, 'Cancelar');
    expect(screen.queryByTestId('assessment-builder-duplicate')).toBeNull();
  });
});
