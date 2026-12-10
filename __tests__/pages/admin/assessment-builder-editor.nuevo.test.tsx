// @vitest-environment jsdom
/**
 * Release GC4, part C2b: the template editor in the new look, on the REAL page with the real look provider, one
 * case per Part 2 key of gc4.md (E-1 to E-13): today's texts, test ids, ids, `aria-*` and conditions, drawn by
 * `EditorNuevo` around the page's own state. Also: one Escape closes only the top thing, with the page's own
 * Escape handler (E:315-328) and the kit pop-up both listening. Every account and template is invented.
 */
import React from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import { ADMIN_ID, editorScenario, holding, label, testid, text, titled, type, wait } from '../../helpers/gc4C2bFakes';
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
import EditorNuevo, { type EditorNuevoProps } from '@/components/gestor-nuevo/constructor/EditorNuevo';

const CRUMBS = [
  { label: 'Gestor de Cambio' },
  { label: 'Constructor de Registros', href: '/admin/assessment-builder' },
];
const body = () => document.body;
const user = () => userEvent.setup({ pointerEventsCheck: 0 });

async function open(scenario: Scenario) {
  reset(scenario);
  auth.startWith(account(ADMIN_ID, 'nuevo'));
  render(
    <AuthHarness>
      <LookProvider>
        <TemplateEditor />
      </LookProvider>
    </AuthHarness>
  );
  await settle();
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

describe('the template editor in the new look (gc4.md Part 2, E)', () => {
  it('E-1: while the session, the roles or the template load: «Cargando...» inside the frame', async () => {
    await open(editorScenario({ session: 'pending' }));
    expect(screen.getByTestId('editor-cargando')).toHaveTextContent('Cargando...');
    expect(fx.frames.at(-1)?.breadcrumbs).toEqual(CRUMBS);
    expect(fx.frames.at(-1)?.isAdmin).toBe(true);
    cleanup();
    await open(editorScenario({ get: 'pending' }));
    expect(screen.getByTestId('editor-cargando')).toBeInTheDocument();
    expect(screen.queryByTestId('editor-nuevo')).toBeNull();
  });

  it('E-2: neither admin nor consultor: on the page, today’s order keeps «Cargando...» (loading never ends for them)', async () => {
    // Today the loading return comes first and `loading` only ends once the template is read, which a denied
    // account never asks for: both looks stay on «Cargando...» (the classic pin E4 holds the same).
    await open(editorScenario({ roles: ['docente'] }));
    expect(screen.getByTestId('editor-cargando')).toBeInTheDocument();
    expect(screen.queryByTestId('editor-denegado')).toBeNull();
    expect(logText()).not.toContain('/api/admin/assessment-builder');
  });

  it('E-2: the view’s denied state: today’s words and «Ir al Panel»', () => {
    render(<EditorNuevo {...({ estado: 'denegado', template: null } as unknown as EditorNuevoProps)} />);
    const box = screen.getByTestId('editor-denegado');
    expect(within(box).getByRole('heading', { name: 'Acceso Denegado' })).toBeInTheDocument();
    expect(box).toHaveTextContent('No tienes permiso para editar templates de registro.');
    expect(within(box).getByRole('link', { name: 'Ir al Panel' })).toHaveAttribute('href', '/dashboard');
  });

  it('E-3: the template cannot be read: «Template no encontrado» and «Volver a la lista»', async () => {
    await open(editorScenario({ get: { status: 404, body: { error: 'Template inventado no existe' } } }));
    const box = screen.getByTestId('editor-no-encontrado');
    expect(within(box).getByRole('heading', { name: 'Template no encontrado' })).toBeInTheDocument();
    expect(within(box).getByRole('link', { name: 'Volver a la lista' })).toHaveAttribute('href', '/admin/assessment-builder');
    expect(logText()).toContain('"toast.error":"Template inventado no existe"');
    expect(logText()).toContain('"router.push":"/admin/assessment-builder"');
    expect(fx.frames.at(-1)?.isAdmin).toBe(true);
  });

  it('E-4: the «registros en uso» notice only on a published template with answers', async () => {
    await open(editorScenario({ status: 'published', usage: true }));
    expect(screen.getByText('Este template tiene registros en uso')).toBeInTheDocument();
    expect(screen.getByText(/Hay 4 registros asignados con 7 respuestas registradas\./)).toBeInTheDocument();
    cleanup();
    await open(editorScenario({ status: 'published' }));
    expect(screen.queryByText('Este template tiene registros en uso')).toBeNull();
    cleanup();
    await open(editorScenario({ usage: true }));
    expect(screen.queryByText('Este template tiene registros en uso')).toBeNull();
  });

  it('E-5: the header and the card; the edit icon only for an admin on a live template; the inline form', async () => {
    await open(editorScenario());
    const page = screen.getByTestId('editor-nuevo');
    expect(within(page).getByRole('heading', { name: 'Constructor de Registros' })).toBeInTheDocument();
    expect(page).toHaveTextContent('Registro inventado C2b');
    expect(screen.getByTestId('template-status-badge')).toHaveTextContent('Borrador');
    expect(document.querySelector('[data-marker="ResponsiveFunctionalPageHeader"]')).toBeNull();
    await label('Editar información del template')(body());
    expect(screen.getByDisplayValue('Registro inventado C2b')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Descripción inventada del registro')).toBeInTheDocument();
    cleanup();
    await open(editorScenario({ roles: ['consultor'] }));
    expect(screen.queryByLabelText('Editar información del template')).toBeNull();
    expect(screen.getByLabelText('Ver historial de versiones')).toBeInTheDocument();
    cleanup();
    await open(editorScenario({ status: 'published', archived: true }));
    expect(screen.queryByLabelText('Editar información del template')).toBeNull();
  });

  it('E-6: the draft bar: the mode line, delete, «Calibración», «Publicar» (off without modules)', async () => {
    await open(editorScenario());
    expect(screen.getByText('Modo edición - Puedes modificar el template')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Calibración' })).toHaveAttribute('href', '/admin/assessment-builder/tpl-editor-inventado-c2b/expectations');
    expect(screen.getByTestId('publish-btn')).toBeEnabled();
    expect(screen.getByTestId('publish-btn')).toHaveAttribute('title', 'Publicar template');
    cleanup();
    await open(editorScenario({ empty: true }));
    expect(screen.getByTestId('publish-btn')).toBeDisabled();
    expect(screen.getByTestId('publish-btn')).toHaveAttribute('title', 'Agrega prácticas generativas e indicadores antes de publicar');
    cleanup();
    await open(editorScenario({ roles: ['consultor'] }));
    expect(screen.getByText('Modo lectura - Solo visualización')).toBeInTheDocument();
    expect(screen.queryByTestId('publish-btn')).toBeNull();
    expect(screen.queryByTitle('Eliminar template')).toBeNull();
  });

  it('E-7: the publish step inline: the question, the preview line (ready, error), «Sí, publicar», «Cancelar»', async () => {
    await open(editorScenario());
    await testid('publish-btn')(body());
    expect(screen.getByText('¿Publicar este template?')).toBeInTheDocument();
    expect(screen.getByTestId('publish-delivery-preview')).toHaveTextContent('Al publicar, 3 curso(s) con docente asignado recibirán este registro.');
    expect(screen.getByTestId('publish-confirm-btn')).toHaveTextContent('Sí, publicar');
    expect(screen.queryByRole('dialog')).toBeNull();
    await testid('publish-cancel-btn')(body());
    expect(screen.queryByText('¿Publicar este template?')).toBeNull();
    cleanup();
    await open(editorScenario({ preview: { status: 500, body: {} } }));
    await testid('publish-btn')(body());
    expect(screen.getByTestId('publish-delivery-preview')).toHaveTextContent('No se pudo calcular cuántos cursos lo recibirán. Puede publicar igualmente.');
  });

  it('E-8: the archived bar: the line, delete, «Restaurar», «Editar (Nueva Versión)»', async () => {
    await open(editorScenario({ status: 'published', archived: true }));
    expect(screen.getByText('Template archivado v2 - No disponible para nuevos registros')).toBeInTheDocument();
    expect(screen.getByText('Restaurar')).toBeInTheDocument();
    expect(screen.getByText('Editar (Nueva Versión)')).toBeInTheDocument();
    expect(screen.getByTitle('Eliminar template')).toBeInTheDocument();
    expect(screen.queryByText('Acceso Demo')).toBeNull();
  });

  it('E-9: the published bar: the line with the answers, «Probar Demo», archive, «Calibración», duplicate', async () => {
    await open(editorScenario({ status: 'published', usage: true }));
    expect(screen.getByText('Template publicado v2 - Puedes editar')).toBeInTheDocument();
    expect(screen.getByText('(con 7 respuestas)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Probar Demo' })).toHaveAttribute('href', '/demo/assessments/tpl-editor-inventado-c2b');
    expect(screen.getByTitle('Archivar template')).toBeInTheDocument();
    expect(screen.getByTitle('Crear copia borrador')).toBeInTheDocument();
    cleanup();
    await open(editorScenario({ status: 'published', roles: ['consultor'] }));
    expect(screen.getByText('Template publicado v2 - Solo lectura')).toBeInTheDocument();
    expect(screen.queryByTitle('Archivar template')).toBeNull();
  });

  it('E-10: one inline question at a time, in place of the button that asked', async () => {
    await open(editorScenario());
    await label('Expandir proceso generativo: Objetivo inventado uno')(body());
    await holding('Práctica inventada uno')(body());
    await label('Eliminar proceso generativo: Objetivo inventado dos')(body());
    expect(screen.getAllByText('¿Eliminar?')).toHaveLength(1);
    expect(screen.queryByLabelText('Eliminar proceso generativo: Objetivo inventado dos')).toBeNull();
    await label('Eliminar indicador: Traspaso inventado')(body());
    expect(screen.getAllByText('¿Eliminar?')).toHaveLength(1);
    expect(screen.getByLabelText('Eliminar proceso generativo: Objetivo inventado dos')).toBeInTheDocument();
    expect(screen.queryByLabelText('Eliminar indicador: Traspaso inventado')).toBeNull();
    await text('Cancelar')(body());
    expect(screen.queryByText('¿Eliminar?')).toBeNull();
    cleanup();
    await open(editorScenario({ status: 'published' }));
    await titled('Crear copia borrador')(body());
    expect(screen.getByText('¿Confirmar?')).toBeInTheDocument();
    await titled('Archivar template')(body());
    expect(screen.queryByText('¿Confirmar?')).toBeNull();
    expect(screen.getByText('¿Archivar?')).toBeInTheDocument();
  });

  it('E-11: the tree: empty, an objective closed and open, a module expanded, its indicator rows', async () => {
    await open(editorScenario({ empty: true }));
    expect(
      screen.getByText('Agrega procesos generativos para organizar las prácticas generativas e indicadores que componen el registro')
    ).toBeInTheDocument();
    expect(screen.getAllByText('Agregar Proceso Generativo').length).toBeGreaterThan(0);
    cleanup();
    await open(editorScenario());
    expect(screen.getAllByTestId('objective-card')).toHaveLength(2);
    expect(screen.queryByTestId('module-card')).toBeNull();
    const toggle = screen.getByLabelText('Expandir proceso generativo: Objetivo inventado uno');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await label('Expandir proceso generativo: Objetivo inventado uno')(body());
    expect(screen.getByLabelText('Contraer proceso generativo: Objetivo inventado uno')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByTestId('module-card')).toHaveLength(2);
    expect(screen.getAllByTestId('add-module-btn').length).toBeGreaterThan(0);
    await holding('Práctica inventada uno')(body());
    expect(screen.getAllByTestId('indicator-row')).toHaveLength(5);
    expect(screen.getAllByTestId('add-indicator-btn').length).toBeGreaterThan(0);
    cleanup();
    await open(editorScenario({ roles: ['consultor'] }));
    expect(screen.queryByTestId('add-objective-btn')).toBeNull();
  });

  it('E-12: demo access only for an admin on a live published template: count, link, search, grant, revoke', async () => {
    await open(editorScenario());
    expect(screen.queryByText('Acceso Demo')).toBeNull();
    cleanup();
    await open(editorScenario({ status: 'published', roles: ['consultor'] }));
    expect(screen.queryByText('Acceso Demo')).toBeNull();
    cleanup();
    await open(editorScenario({ status: 'published' }));
    expect(screen.getByText('Acceso Demo')).toBeInTheDocument();
    await holding('Acceso Demo')(body());
    expect(screen.getByText('1 usuario con acceso')).toBeInTheDocument();
    expect(screen.getByText('Copiar enlace demo')).toBeInTheDocument();
    expect(screen.getByText('/demo/assessments/tpl-editor-inventado-c2b')).toBeInTheDocument();
    expect(screen.getByText('demo.uno@ejemplo.invalid')).toBeInTheDocument();
    await type('input[placeholder="Buscar por nombre o email..."]', 'demo')(body());
    await wait(body());
    // The one who already has access is left out of the results, as today.
    expect(screen.getByText('Demo Inventada Dos')).toBeInTheDocument();
    await holding('Demo Inventada Dos')(body());
    expect(screen.getByText('Seleccionado')).toBeInTheDocument();
    expect(screen.getByText('Otorgar Acceso')).toBeInTheDocument();
  });

  describe('E-13: the six pop-ups', () => {
    it('objective: kit dialog with today’s title and ids, closed by Escape, saving shows «Guardando...»', async () => {
      await open(editorScenario({ write: 'pending' }));
      await testid('add-objective-btn')(body());
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('Nuevo Proceso Generativo')).toBeInTheDocument();
      expect(dialog.querySelector('#objective-name')).not.toBeNull();
      expect(dialog.querySelector('#objective-description')).not.toBeNull();
      await user().keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
      await label('Editar proceso generativo: Objetivo inventado uno')(body());
      expect(within(screen.getByRole('dialog')).getByText('Editar Proceso Generativo')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Objetivo inventado uno')).toBeInTheDocument();
      await text('Actualizar')(body());
      expect(within(screen.getByRole('dialog')).getByText('Guardando...')).toBeInTheDocument();
    });

    it('module: kit dialog with today’s ids, closed by «Cancelar»', async () => {
      await open(editorScenario());
      await label('Expandir proceso generativo: Objetivo inventado uno')(body());
      await testid('add-module-btn')(body());
      const dialog = screen.getByRole('dialog');
      for (const id of ['module-name', 'module-description', 'module-instructions']) expect(dialog.querySelector(`#${id}`)).not.toBeNull();
      await text('Cancelar')(body());
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('indicator: wide kit dialog; the frequency fields, hint and test ids; descriptors with a nameless level mark', async () => {
      await open(editorScenario());
      await label('Expandir proceso generativo: Objetivo inventado uno')(body());
        await holding('Práctica inventada uno')(body());
      await label('Editar indicador: Frecuencia inventada')(body());
      let dialog = screen.getByRole('dialog');
      for (const id of ['frequency-default-unit', 'frequency-min', 'frequency-max', 'frequency-step', 'indicator-save-btn']) {
        expect(within(dialog).getByTestId(id)).toBeInTheDocument();
      }
      expect(within(dialog).getByTestId('frequency-allowed-unit-semana')).toBeChecked();
      await type('#frequency-max', '')(body());
      expect(within(dialog).getByTestId('frequency-config-hint')).toBeInTheDocument();
      await text('Cancelar')(body());
      await label('Editar indicador: Profundidad inventada')(body());
      dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('Nivel 0 - No implementado')).toBeInTheDocument();
      expect(within(dialog).getByText('Nivel 4 - Ejemplar')).toBeInTheDocument();
      expect(within(dialog).getAllByTestId('nivel-marca')).toHaveLength(5);
      expect(within(dialog).getByTestId('indicator-save-btn')).toHaveTextContent('Actualizar');
    });

    it('versions: the list, none yet, and loading', async () => {
      await open(editorScenario({ status: 'published' }));
      await label('Ver historial de versiones')(body());
      let dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('Historial de Versiones')).toBeInTheDocument();
      expect(within(dialog).getByText('Versión 2')).toBeInTheDocument();
      expect(within(dialog).getByText('2 objetivos')).toBeInTheDocument();
      cleanup();
      await open(editorScenario({ versions: { body: { versions: [] } } }));
      await label('Ver historial de versiones')(body());
      expect(within(screen.getByRole('dialog')).getByText('No hay versiones publicadas aún.')).toBeInTheDocument();
      cleanup();
      await open(editorScenario({ versions: 'pending' }));
      await label('Ver historial de versiones')(body());
      dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('Cargando versiones...')).toBeInTheDocument();
    });

    it('preview: hand-made, today’s aria, first focus on «Cerrar vista previa», closed by the page’s Escape', async () => {
      await open(editorScenario());
      await label('Expandir proceso generativo: Objetivo inventado uno')(body());
      await label('Vista previa del evaluador: Práctica inventada uno')(body());
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog).toHaveAttribute('aria-labelledby', 'preview-modal-title');
      expect(document.activeElement).toBe(screen.getByLabelText('Cerrar vista previa'));
      expect(within(dialog).getByText('Vista Previa del Evaluador')).toBeInTheDocument();
      await user().keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('delete confirm of an archived template with data: counts, not closed by Escape, «Cancelar» clears it', async () => {
      await open(
        editorScenario({
          status: 'published',
          archived: true,
          deleteProbe: { status: 409, body: { requiresConfirmation: true, counts: { instances: 2, responses: 5, snapshots: 1, modules: 2 } } },
        })
      );
        await titled('Eliminar template')(body());
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('Confirmar Eliminación')).toBeInTheDocument();
      expect(dialog).toHaveTextContent('¿Estás seguro de eliminar el template "Registro inventado C2b"?');
      expect(within(dialog).getByText('• 2 prácticas generativas')).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: 'Cerrar' })).toBeNull();
      await user().keyboard('{Escape}');
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      await text('Cancelar')(body());
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});

describe('one Escape closes only the top thing (the page’s handler and the kit both listen)', () => {
  it('an objective pop-up over an inline question: the first Escape closes the pop-up only, the second the question', async () => {
    await open(editorScenario());
    await label('Eliminar proceso generativo: Objetivo inventado dos')(body());
    expect(screen.getByText('¿Eliminar?')).toBeInTheDocument();
    await label('Editar proceso generativo: Objetivo inventado uno')(body());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const u = user();
    await u.keyboard('{Escape}');
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('¿Eliminar?')).toBeInTheDocument();
    await u.keyboard('{Escape}');
    await settle();
    expect(screen.queryByText('¿Eliminar?')).toBeNull();
  });

  it('an indicator pop-up over the publish step: the first Escape closes the pop-up only, the second the step', async () => {
    await open(editorScenario());
    await testid('publish-btn')(body());
    await label('Expandir proceso generativo: Objetivo inventado uno')(body());
    await holding('Práctica inventada uno')(body());
    await label('Editar indicador: Cobertura inventada')(body());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const u = user();
    await u.keyboard('{Escape}');
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('¿Publicar este template?')).toBeInTheDocument();
    await u.keyboard('{Escape}');
    await settle();
    expect(screen.queryByText('¿Publicar este template?')).toBeNull();
  });

  it('versions over an inline question: one Escape, the versions only', async () => {
    await open(editorScenario({ status: 'published' }));
    await titled('Archivar template')(body());
    await label('Ver historial de versiones')(body());
    await user().keyboard('{Escape}');
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('¿Archivar?')).toBeInTheDocument();
  });

  // Send-back 1, point 1. The preview opens when its indicators arrive, so it can come up over an objective
  // pop-up opened while they were on their way. The same steps are played in both looks and give the same states.
  async function previewLateOverObjective(look: 'nuevo' | 'clasico') {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn((input: unknown, init?: Record<string, unknown>) => {
        const answer = fakeFetch(input, init);
        return String(input).endsWith('/modules/mod-1/indicators') ? gate.then(() => answer) : answer;
      })
    );
    reset(editorScenario());
    auth.startWith(account(ADMIN_ID, look));
    render(
      <AuthHarness>
        <LookProvider>
          <TemplateEditor />
        </LookProvider>
      </AuthHarness>
    );
    await settle();
    expect(screen.queryByTestId('editor-nuevo') !== null).toBe(look === 'nuevo');
    const states: Array<{ preview: boolean; objective: boolean }> = [];
    const now = () =>
      states.push({
        preview: screen.queryByText('Vista Previa del Evaluador') !== null,
        objective: document.querySelector('#objective-name') !== null,
      });
    await label('Expandir proceso generativo: Objetivo inventado uno')(body());
    await label('Vista previa del evaluador: Práctica inventada uno')(body());
    await label('Editar proceso generativo: Objetivo inventado uno')(body());
    now();
    await act(async () => {
      release();
    });
    await settle();
    now();
    const u = user();
    await u.keyboard('{Escape}');
    await settle();
    now();
    await u.keyboard('{Escape}');
    await settle();
    now();
    cleanup();
    return states;
  }

  it('the preview arriving late over an objective pop-up: the first Escape closes the preview only, the second the pop-up, in both looks', async () => {
    const expected = [
      { preview: false, objective: true },
      { preview: true, objective: true },
      { preview: false, objective: true },
      { preview: false, objective: false },
    ];
    expect(await previewLateOverObjective('clasico')).toEqual(expected);
    expect(await previewLateOverObjective('nuevo')).toEqual(expected);
  });

  it('under the preview the kit pop-up draws no X of its own; it comes back when the preview closes', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn((input: unknown, init?: Record<string, unknown>) => {
        const answer = fakeFetch(input, init);
        return String(input).endsWith('/modules/mod-1/indicators') ? gate.then(() => answer) : answer;
      })
    );
    await open(editorScenario());
    await label('Expandir proceso generativo: Objetivo inventado uno')(body());
    await label('Vista previa del evaluador: Práctica inventada uno')(body());
    await label('Editar proceso generativo: Objetivo inventado uno')(body());
    expect(screen.getByTestId('objetivo-dialogo-nuevo-close')).toBeInTheDocument();
    await act(async () => {
      release();
    });
    await settle();
    expect(screen.getByTestId('vista-previa-nuevo')).toBeInTheDocument();
    expect(screen.queryByTestId('objetivo-dialogo-nuevo-close')).toBeNull();
    await label('Cerrar vista previa')(body());
    expect(screen.queryByTestId('vista-previa-nuevo')).toBeNull();
    expect(screen.getByTestId('objetivo-dialogo-nuevo-close')).toBeInTheDocument();
  });
});
