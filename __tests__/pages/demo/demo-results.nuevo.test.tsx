// @vitest-environment jsdom
/**
 * Release GC3, part C: the demo results in the new look, one case per state of gc3.md Part 2 (MR-1 to MR-11), and
 * D5 («Reiniciar Demo» asks nothing). The look is mocked to «nuevo»; the page's session, storage reads, scoring
 * (`calculateDemoScores`, today's) and handlers are the real ones behind `gc3cFakes.tsx`. The new view's numbers
 * are checked against today's pieces drawn from the same scores. All data invented; the clock is fixed.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { datesInUtc, fakeFetch, g, installStorage, reset, settle, type Scenario } from '../../helpers/gc3cFakes';
import { byText, click } from '../../helpers/gc3cSame';
import { KEY_RESPONSES, KEY_TEMPLATE, PERSONA_DEMO, TEMPLATE_ID, stored } from '../../helpers/gc3cDemoResultados';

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
vi.mock('recharts', async () => {
  const f = await import('../../helpers/gc3cFakes');
  const names = ['BarChart', 'Bar', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'RadarChart', 'PolarGrid', 'PolarAngleAxis', 'PolarRadiusAxis', 'Radar', 'Legend'];
  return Object.fromEntries(names.map((n) => [n, f.marker(`recharts.${n}`, true)]));
});

import DemoAssessmentResults from '@/pages/demo/assessments/[templateId]/results';

async function draw(s: Scenario, storage: Record<string, string> = stored(), look: 'nuevo' | 'clasico' = 'nuevo') {
  reset(s, { pathname: '/demo/assessments/[templateId]/results', query: { templateId: TEMPLATE_ID } });
  installStorage('sessionStorage', storage);
  g.look = look;
  const view = render(<DemoAssessmentResults />);
  await settle();
  return view;
}
const S = (over: Partial<Scenario> = {}): Scenario => ({ session: PERSONA_DEMO, ...over });
const head = (name: string) => [...document.querySelectorAll('button')].find((b) => b.querySelector('h4')?.textContent === name) as HTMLElement;
const tone = (el: Element | null | undefined) => el?.closest('[data-tone]')?.getAttribute('data-tone');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-15T12:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  datesInUtc(vi.spyOn as any);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the demo results, new look', () => {
  it('MR-1: loading (session not yet known, or nothing stored and sent back): the frame, crumbs empty, «Cargando...»', async () => {
    await draw(S({ session: 'pending' }));
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
    expect(g.props.MainLayout.breadcrumbs).toEqual([]);
    cleanup();
    await draw(S(), {});
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
    expect(g.log).toContainEqual({ 'router.replace': `/demo/assessments/${TEMPLATE_ID}` });
  });

  it('MR-1: a visitor without a session goes to /login and sees «Cargando...»', async () => {
    await draw(S({ session: null }));
    expect(g.log).toContainEqual({ 'router.push': '/login' });
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
  });

  it('MR-3, MR-4: header «Resultados», «area - name», no HelpButton, no back link; the demo banner', async () => {
    await draw(S());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Resultados');
    expect(screen.getByText('Evaluación - Instrumento Demo de Resultados')).toBeInTheDocument();
    expect(screen.queryByText('Volver a registros')).toBeNull();
    expect(document.querySelector('[data-marker="HelpButton"]')).toBeNull();
    const banner = screen.getByText('MODO DEMO — Estos resultados son simulados basados en sus respuestas de práctica.');
    expect(tone(banner)).toBe('warning');
  });

  it('MR-5, D5: the three buttons do today’s pushes; «Reiniciar Demo» removes the two entries, no question, no dialog', async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    await draw(S());
    await click(byText('Volver al instrumento'));
    expect(g.log.at(-1)).toEqual({ 'router.push': `/demo/assessments/${TEMPLATE_ID}` });
    await click(byText('Cambiar Año/Generación'));
    expect(g.log.at(-1)).toEqual({ 'router.push': `/demo/assessments/${TEMPLATE_ID}?openYearSelector=1` });
    g.log = [];
    await click(byText('Reiniciar Demo'));
    expect(g.log).toEqual([
      { sessionStorage: 'removeItem', key: KEY_RESPONSES },
      { sessionStorage: 'removeItem', key: KEY_TEMPLATE },
      { 'router.push': `/demo/assessments/${TEMPLATE_ID}` },
    ]);
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('MR-6 to MR-10: the same figures as today’s pieces from the same scores', async () => {
    const classic = await draw(S(), stored(), 'clasico');
    const text = classic.container.textContent ?? '';
    const total = text.match(/Puntuación Total.*?(\d+%)/)![1];
    const above = text.match(/Indicadores(\d+\/\d+)/)![1];
    const verdict = text.includes('Cumple') ? 'Cumple' : 'En desarrollo';
    const levelLabels = ['Por Comenzar', 'Incipiente', 'En Desarrollo', 'Avanzado', 'Consolidado'];
    cleanup();
    await draw(S());
    const totalTile = screen.getByText('Puntuación Total').closest('[class*="rounded-lg"]') as HTMLElement;
    expect(totalTile).toHaveTextContent(total);
    const mark = within(totalTile).getByTestId('nivel-marca');
    expect(levelLabels).toContain(mark.textContent);
    expect(text).toContain(mark.textContent!);
    expect(screen.getByText(above)).toBeInTheDocument();
    expect(screen.getByText(verdict)).toBeInTheDocument();
    expect(screen.getByText('Expectativa Año 2')).toBeInTheDocument();
    expect(tone(screen.getAllByText('GT')[0])).toBe('accent');
  });

  it('MR-9, MR-10: bars and radar (three modules), detail by objective with the enriched modules; the first module open', async () => {
    await draw(S());
    expect(screen.getAllByTestId('barra-fila')).toHaveLength(3);
    expect(screen.getByTestId('radar-nuevo')).toBeInTheDocument();
    expect(screen.getByText('Detalle por Proceso Generativo')).toBeInTheDocument();
    expect(screen.getByText('Proceso Demo Uno')).toBeInTheDocument();
    expect(head('Práctica Demo Primera Con Nombre')).toBeDefined();
    expect(head('Práctica Demo Tercera')).toBeDefined();
    expect(screen.getAllByRole('table')).toHaveLength(1);
    await click(head('Práctica Demo Tercera'));
    expect(screen.getAllByRole('table')).toHaveLength(2);
  });

  it('MR-9, MR-10: modules only and two modules (GI): no radar, detail by module, GI neutral', async () => {
    await draw(S(), stored({ flat: true, twoModules: true, generationType: 'GI' }));
    expect(screen.queryByTestId('radar-nuevo')).toBeNull();
    expect(screen.getByText('Detalle por Práctica Generativa')).toBeInTheDocument();
    expect(tone(screen.getAllByText('GI')[0])).toBe('neutral');
  });

  it('MR-11: «Resultados simulados — {date} — Año {year} — {GT|GI}»', async () => {
    await draw(S());
    expect(screen.getByText('Resultados simulados — 15 de mayo de 2026 — Año 2 — GT')).toBeInTheDocument();
    cleanup();
    await draw(S(), stored({ generationType: 'GI' }));
    expect(screen.getByText('Resultados simulados — 15 de mayo de 2026 — Año 2 — GI')).toBeInTheDocument();
  });
});
