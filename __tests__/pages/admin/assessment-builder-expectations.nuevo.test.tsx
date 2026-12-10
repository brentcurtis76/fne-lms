// @vitest-environment jsdom
/**
 * Release GC4, part B: «Calibración» in the new look, one case per state of gc4.md Part 2 (X-1 to X-10), with
 * today's words, ids, test ids, `aria-*`, `title`s and conditions. A tester on «Diseño nuevo» under the real
 * look provider; the frame is a marker. Every account and template is invented.
 */
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import {
  ADMIN_ID,
  FREC_RULES,
  IND,
  checkbox,
  expectativasScenario,
  freqId,
  holding,
  label,
  tab,
  text,
  typeFreq,
  weight,
} from '../../helpers/gc4BFakes';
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
import ExpectationsEditor from '@/pages/admin/assessment-builder/[templateId]/expectations';
import ExpectativasNuevo, { type ExpectativasNuevoProps } from '@/components/gestor-nuevo/constructor/ExpectativasNuevo';

const CRUMBS = [
  { label: 'Gestor de Cambio' },
  { label: 'Constructor de Registros', href: '/admin/assessment-builder' },
];

async function open(scenario: Scenario) {
  reset(scenario);
  auth.startWith(account(ADMIN_ID, 'nuevo'));
  const view = render(
    <AuthHarness>
      <LookProvider>
        <ExpectationsEditor />
      </LookProvider>
    </AuthHarness>
  );
  await settle();
  return view.container;
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });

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

describe('«Calibración» in the new look', () => {
  it('X-1: the session or the read pending: «Cargando...» inside the frame, with the crumbs', async () => {
    await open(expectativasScenario({ session: 'pending' }));
    expect(screen.getByTestId('expectativas-cargando')).toHaveTextContent('Cargando...');
    expect(fx.frames.at(-1)).toMatchObject({ breadcrumbs: CRUMBS, isAdmin: true, currentPage: 'assessment-builder' });
    cleanup();
    await open(expectativasScenario({ get: 'pending' }));
    expect(screen.getByTestId('expectativas-cargando')).toBeInTheDocument();
    expect(screen.queryByTestId('expectativas-nuevo')).toBeNull();
  });

  it('X-2: neither admin nor consultor: on the page, both looks draw the same state for this account («Cargando...»)', async () => {
    await open(expectativasScenario({ roles: ['docente'] }));
    expect(screen.getByTestId('expectativas-cargando')).toBeInTheDocument();
    expect(logText()).not.toContain('/expectations');
  });

  it('X-2: the view’s denied state (reached when the page says so): «Acceso Denegado» and the link to the panel', () => {
    render(<ExpectativasNuevo {...({ estado: 'denegado' } as unknown as ExpectativasNuevoProps)} />);
    const box = screen.getByTestId('expectativas-denegado');
    expect(within(box).getByRole('heading', { level: 1 })).toHaveTextContent('Acceso Denegado');
    expect(box).toHaveTextContent('No tienes permiso para editar expectativas.');
    expect(within(box).getByRole('link', { name: 'Ir al Panel' })).toHaveAttribute('href', '/dashboard');
  });

  it('X-3: the read fails: today’s toast and push, then «Template no encontrado» with the way back', async () => {
    await open(expectativasScenario({ get: { status: 404, body: { error: 'Template inventado no existe' } } }));
    const box = screen.getByTestId('expectativas-no-encontrado');
    expect(box).toHaveTextContent('Template no encontrado');
    expect(within(box).getByRole('link', { name: 'Volver a la lista' })).toHaveAttribute('href', '/admin/assessment-builder');
    expect(logText()).toContain('"toast.error":"Template inventado no existe"');
    expect(logText()).toContain('"router.push":"/admin/assessment-builder"');
    expect(fx.frames.at(-1)?.isAdmin).toBe(true);
  });

  it('X-4: the header: title, template, back link, count, the save button (draft, admin) or the lock line', async () => {
    await open(expectativasScenario());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Calibración');
    expect(screen.getByTestId('expectativas-nuevo')).toHaveTextContent('EVA_Inventado_2026_V1');
    expect(screen.getByRole('link', { name: 'Volver al template' })).toHaveAttribute(
      'href',
      '/admin/assessment-builder/tpl-expectativas-inventado'
    );
    expect(screen.getByText(/indicadores configurados/).textContent).toBe('2 de 6 indicadores configurados');
    expect(button('Guardar Cambios')).toBeDisabled();
    expect(screen.getByText('Borrador')).toBeInTheDocument();
    expect(screen.getByTestId('expectativas-nuevo')).toHaveTextContent('Área: Evaluación');
    expect(screen.getByTestId('expectativas-nuevo')).toHaveTextContent('Nivel: Primero Inventado');
    expect(screen.getByTestId('expectativas-nuevo')).toHaveTextContent('Versión: 1.0');
    cleanup();
    await open(expectativasScenario({ roles: ['consultor'] }));
    expect(screen.getByText('Solo lectura (consultor)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar Cambios' })).toBeNull();
    cleanup();
    await open(expectativasScenario({ status: 'published' }));
    expect(screen.getByText('Solo lectura (publicado)')).toBeInTheDocument();
    expect(screen.getByText('Publicado')).toBeInTheDocument();
  });

  it('X-5: the dual notice only when the template asks for both generations', async () => {
    await open(expectativasScenario());
    expect(screen.getByText('expectativas duales').closest('[role="status"]')).toHaveTextContent(
      // Today's words with no space around the two badges (as today's markup).
      'Este nivel requiere expectativas duales: configure tantoGTcomoGIpara cada indicador.'
    );
    expect(screen.getByText('Cómo calibrar el template:')).toBeInTheDocument();
    cleanup();
    await open(expectativasScenario({ dual: false }));
    expect(screen.queryByText('expectativas duales')).toBeNull();
    expect(screen.queryByText(/Tipos de generación/)).toBeNull();
  });

  it('X-6: the weights box: closed and open, year tabs, dirty marks, copy menu, totals, save of a year', async () => {
    const root = await open(expectativasScenario({ savedYear2: true }));
    const toggle = screen.getByRole('button', { name: 'Cerrar distribución de pesos' });
    await label('Cerrar distribución de pesos')(root);
    expect(document.getElementById('year-weight-panel')).toBeNull();
    expect(screen.getByRole('button', { name: 'Abrir distribución de pesos' })).toBe(toggle);
    await label('Abrir distribución de pesos')(root);

    const panel = document.getElementById('year-weight-panel')!;
    expect(panel).toHaveAttribute('role', 'tabpanel');
    expect(panel).toHaveAttribute('aria-labelledby', 'year-tab-1');
    const list = screen.getByRole('tablist', { name: 'Año de transformación' });
    const tabs = within(list).getAllByRole('tab');
    expect(tabs.map((t) => t.id)).toEqual(['year-tab-1', 'year-tab-2', 'year-tab-3', 'year-tab-4', 'year-tab-5']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[0]).toHaveAttribute('aria-controls', 'year-weight-panel');
    expect(screen.getByText('Distribución de Pesos').closest('button')).toHaveAttribute('aria-controls', 'weight-distributor-panel');

    await tab(2)(root);
    expect(document.getElementById('year-tab-2')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Peso de Proceso inventado uno (%) Año 2')).toHaveValue(40);
    await tab(1)(root);
    expect(screen.getByText('Total: 100%').getAttribute('data-tone')).toBe('success');

    await text('Copiar de...')(root);
    const menuItems = screen.getAllByRole('button').filter((b) => /^Año \d/.test(b.textContent ?? '') && !b.getAttribute('role'));
    expect(menuItems.map((b) => b.textContent)).toEqual(['Año 2', 'Año 3(predeterminado)', 'Año 4(predeterminado)', 'Año 5(predeterminado)']);
    await text('Copiar de...')(root);
    expect(screen.queryByText('(predeterminado)')).toBeNull();

    expect(screen.queryByRole('button', { name: 'Guardar Año 1' })).toBeNull();
    await weight('Proceso inventado uno', 1, '70')(root);
    expect(screen.getByText('Total: 103%').getAttribute('data-tone')).toBe('warning');
    expect(screen.getByText('Cambios sin guardar para Año 1')).toBeInTheDocument();
    expect(screen.getAllByTitle('Cambios sin guardar').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText('Cambios sin guardar')).toBeInTheDocument();
    expect(button('Guardar Año 1')).toBeEnabled();

    await holding('Proceso inventado uno')(root);
    expect(screen.getByText('Proceso inventado uno').closest('button')).toHaveAttribute('aria-expanded', 'true');
    await holding('Práctica inventada A')(root);
    expect(screen.getByText('Indicadores')).toBeInTheDocument();
    expect(screen.getByLabelText('Peso de Cobertura inventada (%) Año 1')).toBeEnabled();
    const inactive = within(screen.getByTestId('pesos-anuales-nuevo')).getByText('Traspaso inventado').closest('[title]');
    expect(inactive).toHaveAttribute('title', 'Sin expectativa para Año 1 — no participará en el registro');
    expect(inactive?.className).toContain('opacity-50');
    expect(within(inactive as HTMLElement).getByText('(sin expectativa)')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Distribuir equitativamente' })).toHaveLength(3);
    // The weights-wide save of the page is not offered in the new look, as in today's (D9).
    expect(screen.queryByText('Guardar Pesos')).toBeNull();
  });

  it('X-6: a consultor sees the weights but cannot change them', async () => {
    await open(expectativasScenario({ roles: ['consultor'] }));
    expect(screen.getByRole('button', { name: /Copiar de/ })).toBeDisabled();
    expect(screen.getByLabelText('Peso de Proceso inventado uno (%) Año 1')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Distribuir equitativamente' })).toBeNull();
  });

  it('X-7: the count error and the range error keep their id, role and test id on one element', async () => {
    const root = await open(expectativasScenario({ frecRules: FREC_RULES, storedOutOfRange: true }));
    const range = screen.getByTestId('frequency-range-error');
    expect(range).toHaveAttribute('id', 'frequency-range-error');
    expect(range).toHaveAttribute('role', 'alert');
    expect(range).toHaveTextContent(
      '1 expectativa de frecuencia no calza con las reglas de su indicador (mínimo, máximo o pasos). No se podrá publicar el template hasta corregirlas.'
    );
    expect(range).toHaveTextContent('Frecuencia inventada (GT, Año 2): 5 no corresponde a los pasos de 2 desde 0');
    expect(document.getElementById(freqId(IND.frec, 'GT', 2))).toHaveAttribute('aria-describedby', 'frequency-range-error');

    await typeFreq('GT', 3, '1.5')(root);
    expect(screen.queryByTestId('frequency-count-error')).toBeNull();
    await text('Guardar Cambios')(root);
    const count = screen.getByTestId('frequency-count-error');
    expect(count).toHaveAttribute('id', 'frequency-count-error');
    expect(count).toHaveAttribute('role', 'alert');
    expect(count).toHaveTextContent(
      'No se guardaron los cambios: la cantidad de frecuencia debe ser un número entero mayor o igual a 0.'
    );
    expect(count).toHaveTextContent('Revisa: Frecuencia inventada (GT, Año 3)');
    expect(document.activeElement?.id).toBe(freqId(IND.frec, 'GT', 3));
    expect(document.activeElement).toHaveAttribute('aria-invalid', 'true');
    expect(logText()).not.toContain('"method":"PUT"');
  });

  it('X-8: one table per module, GT and GI rows, the cells by kind, descriptors with level marks', async () => {
    const root = await open(expectativasScenario());
    const tables = screen.getAllByRole('table');
    expect(tables).toHaveLength(2);
    expect(screen.getByText('1. Práctica inventada A')).toBeInTheDocument();
    expect(within(tables[0]).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Indicador', 'Tipo', 'Año 1', 'Año 2', 'Año 3', 'Año 4', 'Año 5', 'Toler.',
    ]);
    // Five indicators, two rows each (GT and GI), plus the header row.
    expect(within(tables[0]).getAllByRole('row')).toHaveLength(11);
    expect(within(tables[0]).getAllByText('GT')).toHaveLength(5);
    expect(within(tables[0]).getAllByText('GI')).toHaveLength(5);
    // The page's own cells: frequency count with id, test id and aria; the period select.
    const cell = document.getElementById(freqId(IND.frec, 'GT', 1)) as HTMLInputElement;
    expect(cell).toHaveAttribute('data-testid', freqId(IND.frec, 'GT', 1));
    expect(cell).toHaveAttribute('aria-label', 'Cantidad de frecuencia: Frecuencia inventada, GT, Año 1');
    expect(cell.value).toBe('2');
    expect(screen.getByTestId(`${freqId(IND.frec, 'GT', 1)}-unit`)).toHaveValue('mes');
    expect(root.querySelectorAll('input[type="checkbox"]')).toHaveLength(30);
    expect(cell).toBeEnabled();

    const toggle = screen.getByRole('button', { name: 'Ver descriptores de nivel para Profundidad inventada' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await label('Ver descriptores de nivel para Profundidad inventada')(root);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const marks = screen.getAllByTestId('nivel-marca');
    expect(marks).toHaveLength(5);
    marks.forEach((mark, level) => {
      expect(mark.querySelectorAll('[data-on="true"]')).toHaveLength(level);
      expect(mark.textContent).toBe('');
      expect(mark.parentElement?.textContent).toContain(String(level));
    });
    expect(screen.getByText('Todo inventado')).toBeInTheDocument();
    cleanup();

    await open(expectativasScenario({ dual: false }));
    expect(screen.queryAllByText('GI')).toHaveLength(0);
    const first = screen.getAllByRole('table')[0];
    expect(within(first).getAllByRole('row')).toHaveLength(6);
    expect(['Prof', 'Cob', 'Frec', 'Tras', 'Det'].every((w) => within(first).getByText(w))).toBe(true);
    cleanup();

    await open(expectativasScenario({ status: 'published' }));
    expect(document.getElementById(freqId(IND.frec, 'GT', 1))).toBeDisabled();
    expect(screen.queryByTestId('expectativas-cambios-sin-guardar')).toBeNull();
  });

  it('X-8: the legend with today’s words', async () => {
    await open(expectativasScenario());
    const legend = screen.getByTestId('expectativas-leyenda');
    expect(legend).toHaveTextContent('Leyenda:');
    expect(legend).toHaveTextContent('Generacion Tractor (expectativas mas altas)');
    expect(legend).toHaveTextContent('Generacion Innova (expectativas adaptadas)');
    expect(legend).toHaveTextContent('Detalle (Se espera que el evaluador complete la seleccion multiple ese ano)');
    expect(legend).toHaveTextContent('Tolerancia: Número de niveles por debajo del esperado que se considera "en camino".');
  });

  it('X-9: no modules: «Sin indicadores», the way to the editor, no weights and no legend', async () => {
    await open(expectativasScenario({ noModules: true }));
    expect(screen.getByRole('heading', { level: 4, name: 'Sin indicadores' })).toBeInTheDocument();
    expect(screen.getByText('Agrega módulos e indicadores al template antes de configurar expectativas.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al editor de template' })).toHaveAttribute(
      'href',
      '/admin/assessment-builder/tpl-expectativas-inventado'
    );
    expect(screen.queryByTestId('pesos-anuales-nuevo')).toBeNull();
    expect(screen.queryByTestId('expectativas-leyenda')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('X-10: a change shows the bar; its «Guardar» saves; «Guardando...» while the PUT runs', async () => {
    const root = await open(expectativasScenario({ put: 'pending' }));
    expect(screen.queryByTestId('expectativas-cambios-sin-guardar')).toBeNull();
    await checkbox(1)(root);
    const bar = screen.getByTestId('expectativas-cambios-sin-guardar');
    expect(bar).toHaveTextContent('Hay cambios sin guardar');
    expect(button('Guardar Cambios')).toBeEnabled();
    expect(screen.getAllByTitle('Cambios sin guardar').length).toBeGreaterThanOrEqual(1);
    await text('Guardar')(root);
    expect(bar).toHaveTextContent('Guardando...');
    expect(within(bar).getByRole('button')).toBeDisabled();
    expect(screen.getAllByRole('button', { name: /Guardando\.\.\./ })).toHaveLength(2);
    screen.getAllByRole('button', { name: /Guardando\.\.\./ }).forEach((b) => expect(b).toBeDisabled());
    expect(logText()).toContain('{\\"expectations\\":[');
  });

  it('X-10: a consultor never sees the bar', async () => {
    await open(expectativasScenario({ roles: ['consultor'] }));
    expect(screen.queryByTestId('expectativas-cambios-sin-guardar')).toBeNull();
    expect(document.getElementById(freqId(IND.frec, 'GT', 1))).toBeDisabled();
  });
});
