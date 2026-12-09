// @vitest-environment jsdom
/**
 * Release GC3, part C: the docente results in the new look, one case per state of gc3.md Part 2 (DR-1 to DR-9).
 * The look is mocked to «nuevo»; the page's data and handlers are the real ones behind `gc3cFakes.tsx`. All data
 * invented. The levels on the rounding edges are proven against today's pieces in
 * `__tests__/components/assessment/results-nuevo.niveles.test.tsx`.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { datesInUtc, fakeFetch, g, reset, settle, type Scenario } from '../../helpers/gc3cFakes';
import { click } from '../../helpers/gc3cSame';
import { DOCENTE } from '../../helpers/gc3cDocente';
import { brechas, modulo, resultados } from '../../helpers/gc3cResultados';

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
vi.mock('@/components/tutorials/HelpButton', async () => ({ default: (await import('../../helpers/gc3cFakes')).marker('HelpButton') }));
vi.mock('recharts', async () => {
  const f = await import('../../helpers/gc3cFakes');
  const names = ['BarChart', 'Bar', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'RadarChart', 'PolarGrid', 'PolarAngleAxis', 'PolarRadiusAxis', 'Radar', 'Legend'];
  return Object.fromEntries(names.map((n) => [n, f.marker(`recharts.${n}`, true)]));
});

import AssessmentResults from '@/pages/docente/assessments/[instanceId]/results';

const GET = 'GET /api/docente/assessments/ins-inventada/results';
const CRUMBS = [{ label: 'Gestor de Cambio' }, { label: 'Mis Registros', href: '/docente/assessments' }, { label: 'Resultados' }];

async function draw(s: Scenario) {
  reset(s, { pathname: '/docente/assessments/[instanceId]/results', query: { instanceId: 'ins-inventada' } });
  g.look = 'nuevo';
  const view = render(<AssessmentResults />);
  await settle();
  return view;
}
const showing = (data = resultados()): Scenario => ({ session: DOCENTE, fetch: { [GET]: { body: data } } });
const head = (name: string) => [...document.querySelectorAll('button')].find((b) => b.querySelector('h4')?.textContent === name) as HTMLElement;
const tone = (el: Element | null | undefined) => el?.closest('[data-tone]')?.getAttribute('data-tone');
const card = (text: string) => screen.getByText(text).closest('[class*="rounded-lg"]') as HTMLElement;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  datesInUtc(vi.spyOn as any);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the docente results, new look', () => {
  it('DR-1: loading (the results held, or the session not yet known): the frame with the crumbs and «Cargando...»', async () => {
    await draw({ session: DOCENTE, fetch: { [GET]: 'pending' } });
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
    expect(g.props.MainLayout.breadcrumbs).toEqual(CRUMBS);
    cleanup();
    await draw({ session: 'pending' });
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
    expect(g.props.MainLayout.user).toBeNull();
  });

  it('DR-2: no results (after a refusal): «No se encontraron resultados», today’s toast and push to the list', async () => {
    await draw({ session: DOCENTE, fetch: { [GET]: { status: 403, body: { error: 'Sin acceso inventado' } } } });
    expect(screen.getByText('No se encontraron resultados')).toBeInTheDocument();
    expect(g.log).toContainEqual({ 'toast.error': 'Sin acceso inventado' });
    expect(g.log).toContainEqual({ 'router.push': '/docente/assessments' });
  });

  it('DR-3: the header «Resultados», «area - name», the HelpButton and «Volver a registros»', async () => {
    await draw(showing());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Resultados');
    expect(screen.getByText('Evaluación - Registro Inventado de Resultados')).toBeInTheDocument();
    expect(document.querySelector('header [data-marker="HelpButton"]')).not.toBeNull();
    expect(g.props.HelpButton.sectionId).toBe('proceso-de-cambio');
    expect(screen.getByText('Volver a registros').closest('a')).toHaveAttribute('href', '/docente/assessments');
  });

  it('DR-4: «Puntuación Total» with the level mark; the expectation tile with GT accent; «Cumple»; «Nivel esperado»; «Indicadores»', async () => {
    await draw(showing());
    const total = card('Puntuación Total');
    expect(total).toHaveTextContent('63%');
    const mark = within(total).getByTestId('nivel-marca');
    expect(mark).toHaveTextContent('Avanzado');
    expect(mark.querySelectorAll('[data-on="true"]')).toHaveLength(3);
    const expect_ = card('Expectativa Año 2');
    expect(tone(within(expect_).getByText('GT'))).toBe('accent');
    expect(within(expect_).getByTitle('Generación Tractor')).toBeInTheDocument();
    expect(expect_).toHaveTextContent('Cumple');
    expect(expect_).toHaveTextContent('Nivel esperado: En Desarrollo');
    const ind = card('Indicadores');
    expect(ind).toHaveTextContent('7/18');
    expect(ind).toHaveTextContent('sobre la expectativa');
    cleanup();
    await draw(showing(resultados({ generationType: 'GI', meets: false })));
    expect(tone(within(card('Expectativa Año 2')).getByText('GI'))).toBe('neutral');
    expect(within(card('Expectativa Año 2')).getByTitle('Generación Innova')).toBeInTheDocument();
    expect(screen.getByText('En desarrollo')).toBeInTheDocument();
  });

  it('DR-5: «Fortaleza» success, «Área de mejora» warning, by today’s conditions', async () => {
    await draw(showing());
    expect(screen.getByText('Fortaleza').closest('[data-tone]')).toHaveAttribute('data-tone', 'success');
    expect(screen.getByText('Área de mejora').closest('[data-tone]')).toHaveAttribute('data-tone', 'warning');
    cleanup();
    await draw(showing(resultados({ strongest: 'Práctica Igual', weakest: 'Práctica Igual' })));
    expect(screen.getByText('Fortaleza')).toBeInTheDocument();
    expect(screen.queryByText('Área de mejora')).toBeNull();
    cleanup();
    await draw(showing(resultados({ strongest: null, weakest: null })));
    expect(screen.queryByText('Fortaleza')).toBeNull();
    expect(screen.queryByText('Área de mejora')).toBeNull();
  });

  it('DR-6: gaps — the four counters by tone, «Indicadores Críticos (n)» as an error notice with the first five', async () => {
    await draw(showing());
    expect(screen.getByText(/Análisis de Brechas - Año 2/)).toBeInTheDocument();
    expect(tone(screen.getByText('Expectativas GT'))).toBe('accent');
    expect(tone(screen.getByText('Adelante'))).toBe('success');
    expect(tone(screen.getByText('En camino'))).toBe('info');
    expect(tone(screen.getByText('Atrasado'))).toBe('warning');
    expect(tone(screen.getByText('Crítico'))).toBe('error');
    const crit = screen.getByText('Indicadores Críticos (6)').closest('[data-tone]') as HTMLElement;
    expect(crit).toHaveAttribute('data-tone', 'error');
    expect(within(crit).getAllByRole('listitem')).toHaveLength(6);
    expect(crit).toHaveTextContent('C1:');
    expect(crit).toHaveTextContent('(nivel 0 de 3 esperado)');
    expect(crit).toHaveTextContent('...y 1 más');
    expect(crit).not.toHaveTextContent('Crítico inventado 6');
    expect(screen.queryByText(/Indicadores que Requieren Atención/)).toBeNull();
    cleanup();
    await draw(showing(resultados({ gap: brechas(0, 7) })));
    const behind = screen.getByText('Indicadores que Requieren Atención (7)').closest('[data-tone]');
    expect(behind).toHaveAttribute('data-tone', 'warning');
    expect(behind).toHaveTextContent('...y 2 más');
    cleanup();
    await draw(showing(resultados({ gap: null })));
    expect(screen.queryByText(/Análisis de Brechas/)).toBeNull();
  });

  it('DR-7: «Puntuación por Práctica Generativa» as one series of bars (rounded, full name as tip); the radar only with three modules', async () => {
    await draw(showing());
    expect(screen.getByText('Puntuación por Práctica Generativa')).toBeInTheDocument();
    const rows = screen.getAllByTestId('barra-fila');
    expect(rows.map((r) => r.getAttribute('title'))).toEqual(['Práctica Inventada Con Un Nombre Largo', 'Práctica Inventada m2', 'Práctica Inventada m3']);
    expect(rows.map((r) => r.textContent)).toEqual(['Práctica Invent...88%', 'Práctica Invent...62%', 'Práctica Invent...13%']);
    expect(screen.getByText('Perfil de Competencias')).toBeInTheDocument();
    expect(screen.getByTestId('radar-nuevo')).toBeInTheDocument();
    const radarBlock = screen.getByText('Perfil de Competencias').parentElement as HTMLElement;
    expect(within(radarBlock).getByText('Puntuación')).toBeInTheDocument();
    expect(document.querySelector('[data-marker^="recharts"]')).toBeNull();
    cleanup();
    await draw(showing(resultados({ modules: [modulo('a', 10), modulo('b', 20)], objectives: false })));
    expect(screen.queryByText('Perfil de Competencias')).toBeNull();
    expect(screen.queryByTestId('radar-nuevo')).toBeNull();
    const chartsRow = screen.getByText('Puntuación por Práctica Generativa').parentElement!.parentElement as HTMLElement;
    expect(within(chartsRow).queryByText('Puntuación')).toBeNull();
  });

  it('DR-8: «Detalle por Proceso Generativo»: objectives with their mark; the first module open; the table with score tones and gap labels', async () => {
    await draw(showing());
    expect(screen.getByText('Detalle por Proceso Generativo')).toBeInTheDocument();
    const objetivo = screen.getByText('Proceso Inventado Uno').parentElement!.parentElement as HTMLElement;
    expect(objetivo).toHaveTextContent('2 prácticas generativas · Peso: 60%');
    expect(objetivo).toHaveTextContent('38%');
    expect(within(objetivo).getByTestId('nivel-marca')).toHaveTextContent('En Desarrollo');
    const dos = screen.getByText('Proceso Inventado Dos').parentElement!.parentElement as HTMLElement;
    expect(dos).toHaveTextContent('1 práctica generativa · Peso: 40%');
    expect(screen.getAllByRole('table')).toHaveLength(1);
    const table = screen.getByRole('table');
    const row = (name: string) => within(table).getByText(name).closest('tr') as HTMLElement;
    expect(tone(within(row('Indicador cobertura inventado')).getByText('100%'))).toBe('success');
    expect(row('Indicador cobertura inventado')).toHaveTextContent('Sí');
    // 74.6 prints «75%» but sits in today's band under 75, as today's colour does.
    expect(tone(within(row('Indicador frecuencia inventado')).getByText('75%'))).toBe('info');
    expect(tone(within(row('Indicador profundidad inventado')).getByText('50%'))).toBe('info');
    expect(tone(within(row('Indicador traspaso inventado')).getByText('25%'))).toBe('warning');
    expect(row('Indicador traspaso inventado')).toHaveTextContent('-');
    expect(tone(within(row('Indicador detalle inventado')).getByText('12%'))).toBe('error');
    const gap = within(row('Indicador profundidad inventado')).getByTitle('Actual: 2, Esperado: 3');
    expect(gap).toHaveTextContent('↓ Atrasado');
    expect(tone(gap)).toBe('warning');
    expect(within(row('Indicador cobertura inventado')).getByTitle('Actual: 4, Esperado: 2')).toHaveTextContent('↑ Adelante');
    expect(within(row('Indicador detalle inventado')).queryByTitle(/Actual/)).toBeNull();
    expect(within(row('Indicador sin brecha inventado')).queryByTitle(/Actual/)).toBeNull();
    expect(within(row('Indicador profundidad inventado')).getByTestId('nivel-marca')).toHaveTextContent('En Desarrollo');
    await click(head('Práctica Inventada m2'));
    expect(screen.getAllByRole('table')).toHaveLength(2);
    await click(head('Práctica Inventada Con Un Nombre Largo'));
    expect(screen.getAllByRole('table')).toHaveLength(1);
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('aria-expanded')).toBeNull();
  });

  it('DR-8: without objectives, «Detalle por Práctica Generativa» with the module cards; counts and gap chips', async () => {
    await draw(showing(resultados({ objectives: false })));
    expect(screen.getByText('Detalle por Práctica Generativa')).toBeInTheDocument();
    const m3 = head('Práctica Inventada m3');
    expect(m3).toHaveTextContent('13%');
    expect(within(m3).getByTestId('nivel-marca')).toHaveTextContent('Incipiente');
    expect(m3).toHaveTextContent('6 indicadores');
    expect(tone(within(m3).getByText('↑1'))).toBe('success');
    expect(tone(within(m3).getByText('→1'))).toBe('info');
    expect(tone(within(m3).getByText('↓1'))).toBe('warning');
    expect(tone(within(m3).getByText('⚠1'))).toBe('error');
  });

  it('DR-9: the completion line and the version line', async () => {
    await draw(showing());
    expect(screen.getByText(/^Registro completado el 10 de abril de 2026/)).toBeInTheDocument();
    expect(screen.getByText('Versión del instrumento: 1.4.0')).toBeInTheDocument();
  });
});
