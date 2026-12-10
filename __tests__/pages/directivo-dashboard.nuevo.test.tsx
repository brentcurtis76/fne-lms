// @vitest-environment jsdom
/**
 * Release GC2 (redesign, Gestor de Cambio): the «Panel de Resultados» in the new look, drawn by the page
 * (`pages/directivo/assessments/dashboard.tsx`) with the look faked. One case per state of gc2.md Part 2 (B2-B15,
 * C7, C10-C13), the new count against today's (U5), the denial as it stands in this build (U6), and the absence of
 * what must NOT appear (N1-N6). Every account, school and course is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AREAS3,
  COURSES,
  SCHOOLS,
  course,
  fakeFetch,
  fakes,
  frames,
  pushes,
  requests,
  resetFakes,
  school,
  settle,
  toasts,
  type Scenario,
} from '../helpers/directivoResultsFakes';

vi.mock('next/router', async () => ({ useRouter: (await import('../helpers/directivoResultsFakes')).useFakeRouter }));
vi.mock('next/link', () => ({ default: ({ children, href }: any) => <a href={href}>{children}</a> }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../helpers/directivoResultsFakes');
  return { useSupabaseClient: () => f.client };
});
vi.mock('react-hot-toast', async () => {
  const f = await import('../helpers/directivoResultsFakes');
  return { toast: f.toast, default: f.toast };
});
vi.mock('@/contexts/LookContext', async () => {
  const f = await import('../helpers/directivoResultsFakes');
  return { useLook: () => ({ look: f.fakes.look, setLook: () => {} }) };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../helpers/directivoResultsFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', () => ({
  ResponsiveFunctionalPageHeader: ({ title, subtitle, children }: any) => (
    <header data-marker="classic-header">
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {children}
    </header>
  ),
}));
vi.mock('recharts', () => {
  const Stub = ({ children }: any) => <div>{children}</div>;
  const names = ['BarChart', 'Bar', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'RadarChart',
    'PolarGrid', 'PolarAngleAxis', 'PolarRadiusAxis', 'Radar', 'Legend', 'PieChart', 'Pie', 'Cell'];
  return Object.fromEntries(names.map((n) => [n, Stub]));
});

import Dashboard from '@/pages/directivo/assessments/dashboard';

const DIRECTIVO: Scenario = { session: 'directivo-inventado', roles: ['equipo_directivo'] };

async function draw(scenario: Partial<Scenario> = {}, look: 'clasico' | 'nuevo' = 'nuevo') {
  cleanup();
  frames.length = 0;
  resetFakes({ ...DIRECTIVO, ...scenario }, look);
  const view = render(<Dashboard />);
  await settle();
  return view;
}
const body = () => screen.getByTestId('results-nuevo-body');
const toCourses = () => fireEvent.click(screen.getByRole('button', { name: 'Por Curso' }));

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('loading and refreshing (C10)', () => {
  it('loading is «Cargando...» inside the frame, with the new breadcrumbs', async () => {
    await draw({ session: 'pending' });
    const frame = document.querySelector('[data-marker="MainLayout"]')!;
    expect(within(frame as HTMLElement).getByTestId('results-nuevo-loading')).toHaveTextContent('Cargando...');
    expect(frame.getAttribute('data-breadcrumbs')).toBe(JSON.stringify([{ label: 'Gestor de Cambio' }, { label: 'Panel de Resultados' }]));
  });

  it('«Actualizar» keeps the panel in place, dimmed, with the button disabled; then «Datos actualizados»', async () => {
    await draw({});
    fakes.scenario.fetch = {
      'GET /api/directivo/assessments/school-results': { hold: 'school', body: school() },
    };
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    await settle();
    expect(screen.queryByTestId('results-nuevo-loading')).toBeNull();
    expect(screen.queryByText('Cargando...')).toBeNull();
    expect(body()).toHaveAttribute('data-refreshing', 'true');
    expect(body().className).toContain('opacity-[.55]');
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeDisabled();
    fakes.held.school();
    await settle();
    expect(body()).toHaveAttribute('data-refreshing', 'false');
    expect(toasts()).toContainEqual({ 'toast.success': 'Datos actualizados' });
    // The same two requests as today's «Actualizar».
    const after = requests().filter((r: any) => 'fetch' in r).map((r: any) => r.fetch);
    expect(after).toEqual([
      'GET /api/directivo/assessments/school-results',
      'GET /api/directivo/assessments/course-results',
      'GET /api/directivo/assessments/school-results',
      'GET /api/directivo/assessments/course-results',
    ]);
  });
});

describe('header, year line and notices (B3-B6, C11)', () => {
  it('a directivo: eyebrow, title, the school under it, no «Colegio» select, no «Cambiar colegio»', async () => {
    await draw();
    const header = screen.getByRole('banner');
    expect(header).toHaveTextContent('Gestor de Cambio');
    expect(within(header).getByRole('heading', { level: 1 })).toHaveTextContent('Panel de Resultados');
    expect(header).toHaveTextContent('Colegio Inventado Las Lomas');
    expect(screen.queryByLabelText('Colegio')).toBeNull();
    expect(screen.queryByText('Cambiar colegio')).toBeNull();
  });

  it('without a school name: «Escuela»', async () => {
    await draw({ school: school({ school: undefined as any }) });
    expect(screen.getByRole('banner')).toHaveTextContent('Escuela');
  });

  it('year and expected level; year 1 when absent; no expected level without one', async () => {
    await draw();
    expect(body()).toHaveTextContent('Año de transformación: 2(Nivel esperado: Incipiente)');
    await draw({ school: school({ transformationYear: undefined as any, expectedLevel: undefined as any }) });
    expect(body()).toHaveTextContent('Año de transformación: 1');
    expect(body()).not.toHaveTextContent('Nivel esperado');
  });

  it('the unavailable note, plural and singular; none without unavailable results', async () => {
    await draw();
    expect(screen.getByTestId('results-unavailable-note')).toHaveTextContent(
      '2 registros completados aún no tienen resultado disponible y no se incluyen en los promedios.'
    );
    await draw({ school: school({ unavailableResults: 1 }) });
    expect(screen.getByTestId('results-unavailable-note')).toHaveTextContent(
      'Un registro completado aún no tiene resultado disponible y no se incluye en los promedios.'
    );
    await draw({ school: school({ unavailableResults: 0 }) });
    expect(screen.queryByTestId('results-unavailable-note')).toBeNull();
  });

  it('no results: the two empty cards', async () => {
    const empty = { byArea: {}, overall: { avgScore: 0, avgLevel: 0, levelLabel: '', totalInstances: 0, meetsExpectations: false } };
    await draw({ school: school({ results: empty }) });
    expect(screen.getByTestId('results-all-unavailable')).toHaveTextContent('Resultados aún no disponibles');
    expect(body()).toHaveTextContent('Hay registros completados, pero sus resultados todavía no están disponibles.');
    expect(screen.queryByRole('button', { name: 'Vista General' })).toBeNull();
    await draw({ school: school({ results: empty, unavailableResults: 0 }) });
    expect(body()).toHaveTextContent('No hay registros completados');
    expect(body()).toHaveTextContent('Cuando los docentes completen sus registros, los resultados aparecerán aquí.');
    expect(screen.queryByTestId('results-all-unavailable')).toBeNull();
  });

  it('an admin: the chooser first; then the «Colegio» select with the list, a change pushes shallow', async () => {
    await draw({ session: 'admin-inventado', roles: ['admin'] });
    expect(screen.getByTestId('results-choose-school')).toHaveTextContent('Elige un colegio para ver sus resultados');
    expect(screen.getByText('Selecciona una Escuela')).toBeInTheDocument();
    expect(requests().filter((r: any) => 'fetch' in r && r.fetch.includes('/results'))).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: SCHOOLS[0].name }));
    await settle();
    expect(pushes()).toEqual([
      { 'router.push': '/directivo/assessments/dashboard?school_id=990101', rest: [undefined, { shallow: true }] },
    ]);
    const select = screen.getByLabelText('Colegio') as HTMLSelectElement;
    expect(select.value).toBe('990101');
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(SCHOOLS.map((s) => s.name));
    expect(screen.getByRole('banner')).not.toHaveTextContent('Colegio Inventado Las Lomas');
    fireEvent.change(select, { target: { value: '990102' } });
    await settle();
    expect(pushes()[1]).toEqual({ 'router.push': '/directivo/assessments/dashboard?school_id=990102', rest: [undefined, { shallow: true }] });
    expect(screen.queryByText('Cambiar colegio')).toBeNull();
  });

  it('a chosen school missing from the list gets one option with the results’ school name', async () => {
    await draw({ session: 'consultor-inventado', roles: ['consultor'], query: { school_id: '990177' } });
    const select = screen.getByLabelText('Colegio') as HTMLSelectElement;
    expect(select.value).toBe('990177');
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['Colegio Inventado Las Lomas', ...SCHOOLS.map((s) => s.name)]);
  });
});

describe('«Vista General» (B7-B11, C7)', () => {
  it('two plain buttons for the tabs, no tab list', async () => {
    await draw();
    expect(screen.getByRole('button', { name: 'Vista General' })).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('four figures: the server’s level and label, today’s fallbacks, C7, C12’s count', async () => {
    await draw();
    const hero = screen.getByTestId('results-kpi-overall');
    expect(hero).toHaveTextContent('Promedio General');
    expect(hero).toHaveTextContent('62%');
    const marca = within(hero).getByTestId('nivel-marca');
    expect(marca).toHaveTextContent('En Desarrollo');
    expect(marca.querySelectorAll('i[data-on="true"]')).toHaveLength(2);
    expect(hero).toHaveTextContent('Cumple el nivel esperado');
    expect(screen.getByTestId('results-kpi-instances')).toHaveTextContent('Registros9completados');
    expect(screen.getByTestId('results-kpi-areas')).toHaveTextContent('Áreas3evaluadas');
    expect(screen.getByTestId('results-kpi-expectations')).toHaveTextContent('Cumplen Expectativa1/2cursos');
  });

  it('C7 «Bajo el nivel esperado» when the server says no; «Por Comenzar» without a label', async () => {
    const s = school();
    s.results.overall = { ...s.results.overall, meetsExpectations: false, levelLabel: '' };
    await draw({ school: s });
    const hero = screen.getByTestId('results-kpi-overall');
    expect(hero).toHaveTextContent('Bajo el nivel esperado');
    expect(hero).not.toHaveTextContent('Cumple el nivel esperado');
    expect(within(hero).getByTestId('nivel-marca')).toHaveTextContent('Por Comenzar');
  });

  it('the area bars: one per area, its width and value, the tooltip, the key', async () => {
    await draw();
    const bars = screen.getByTestId('results-area-bars');
    const rows = within(bars).getAllByTestId('barra-fila');
    expect(rows.map((r) => r.textContent)).toEqual(['Crecimiento72%', 'Aprendizaje49%', 'Evaluación31%']);
    expect(rows.map((r) => r.getAttribute('title'))).toEqual([
      '72% · Puntuación (4 registros)',
      '49% · Puntuación (3 registros)',
      '31% · Puntuación (2 registros)',
    ]);
    expect(within(bars).getAllByTestId('barra-largo').map((b) => (b as HTMLElement).style.width)).toEqual(['72%', '49%', '31%']);
    expect(bars.textContent).toContain('0255075100');
    expect(bars.parentElement).toHaveTextContent('Puntuación, de 0 a 100');
  });

  it('the radar with three areas, its values printed rounded and «Promedio»; none with two', async () => {
    await draw();
    const radar = screen.getByTestId('radar-nuevo');
    expect(radar.textContent).toBe('Crecimiento72%Aprendizaje49%Evaluación31%');
    expect(radar.parentElement).toHaveTextContent('Perfil de Transformación');
    expect(radar.parentElement).toHaveTextContent('Promedio');
    await draw({ school: school({}, AREAS3.slice(0, 2)) });
    expect(screen.queryByTestId('radar-nuevo')).toBeNull();
    expect(body()).not.toHaveTextContent('Perfil de Transformación');
  });

  it('«Detalle por Área»: name, count, score, today’s level lookup from the server’s level', async () => {
    await draw();
    expect(body()).toHaveTextContent('Detalle por Área');
    const card = screen.getByTestId('results-area-evaluacion');
    expect(card).toHaveTextContent('Evaluación2 eval.31%');
    // avgLevel 3.6 → level 4, «Consolidado», whatever the score says (N2).
    expect(within(card).getByTestId('nivel-marca')).toHaveTextContent('Consolidado');
    expect(within(card).getByTestId('nivel-marca').querySelectorAll('i[data-on="true"]')).toHaveLength(4);
    const unknown = school({}, [...AREAS3, { area: 'inventada', label: 'Inventada', avgScore: 10, avgLevel: 9, levelLabel: 'x', count: 1 }]);
    await draw({ school: unknown });
    expect(within(screen.getByTestId('results-area-inventada')).getByTestId('nivel-marca')).toHaveTextContent('Por Comenzar');
  });
});

describe('«Por Curso» (B12-B15, C12, C13)', () => {
  it('the split bar and «De N cursos con resultado»: C12’s counts', async () => {
    await draw();
    toCourses();
    const summary = screen.getByTestId('results-expectations-summary');
    expect(summary).toHaveTextContent('Cumplimiento de Expectativas');
    expect(summary).toHaveTextContent('Cumplen: 1');
    expect(summary).toHaveTextContent('En desarrollo: 1');
    expect(summary).toHaveTextContent('De 2 cursos con resultado. Nivel esperado: Incipiente.');
  });

  it('the course bars: only courses with a result, the server’s verdict, the tooltip, the key', async () => {
    await draw();
    toCourses();
    const bars = screen.getByTestId('results-course-bars');
    const rows = within(bars).getAllByTestId('barra-fila');
    expect(rows.map((r) => r.textContent)).toEqual(['Curso A70%', 'Curso B95%']);
    expect(rows.map((r) => r.getAttribute('title'))).toEqual([
      'Curso A (1° Básico) · Generación Tractor · 70% · Cumple',
      'Curso B (2° Básico) · Generación Innova · 95% · En desarrollo',
    ]);
    expect(rows.map((r) => r.querySelector('[data-verdict]')!.getAttribute('data-verdict'))).toEqual(['cumple', 'en-desarrollo']);
    expect(bars.parentElement).toHaveTextContent('Promedio del curso, de 0 a 100');
  });

  it('no summary without scored courses (today’s condition)', async () => {
    await draw({ courses: [course('C', { unavailableResults: 1 })] });
    toCourses();
    expect(screen.queryByTestId('results-expectations-summary')).toBeNull();
    expect(screen.queryByTestId('results-course-bars')).toBeNull();
  });

  it('the table: heads, area columns in today’s order with «—», the server’s level and verdict', async () => {
    await draw();
    toCourses();
    const table = screen.getByTestId('results-courses-table');
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Curso', 'Generación', 'Crecimiento', 'Aprendizaje', 'Evaluación', 'Promedio', 'Nivel', 'Expectativa',
    ]);
    const a = screen.getByTestId('results-course-row-A');
    expect(within(a).getAllByRole('cell').map((c) => c.textContent)).toEqual([
      'Curso A1° Básico', 'GeneraciónGT', 'Crecimiento81%', 'Aprendizaje—', 'Evaluación60%', 'Promedio70%', 'NivelAvanzado', 'ExpectativaCumple',
    ]);
    expect(within(a).getByText('GT')).toHaveAttribute('title', 'Generación Tractor');
    const b = screen.getByTestId('results-course-row-B');
    expect(within(b).getByText('GI')).toHaveAttribute('title', 'Generación Innova');
    // 95 % but the server says level 1 and «no cumple» (N2).
    expect(within(within(b).getByTestId('nivel-marca')).getByText('Incipiente')).toBeInTheDocument();
    expect(within(b).getByTestId('nivel-marca').querySelectorAll('i[data-on="true"]')).toHaveLength(1);
    expect(b).toHaveTextContent('En desarrollo');
  });

  it('an unavailable-only course and a course without registros (C13)', async () => {
    await draw();
    toCourses();
    const c = screen.getByTestId('results-course-row-C');
    expect(within(c).getByTestId('course-unavailable-C')).toHaveTextContent('Resultado no disponible');
    expect(c).toHaveTextContent('2 registros completados sin resultado disponible');
    expect(c).not.toHaveTextContent('%');
    const d = screen.getByTestId('results-course-row-D');
    expect(d).toHaveTextContent('Sin registros completados');
    expect(within(d).getAllByRole('cell').map((x) => x.textContent)).toEqual(['Curso D1° Básico', 'GeneraciónGT', 'Sin registros completados']);
    await draw({ courses: [course('E', { unavailableResults: 1 })] });
    toCourses();
    expect(screen.getByTestId('results-course-row-E')).toHaveTextContent('1 registro completado sin resultado disponible');
  });

  it('the table stacks on a phone (the kit’s Table with stackOnPhone)', async () => {
    await draw();
    toCourses();
    expect(screen.getByTestId('results-courses-table').className).toContain('max-[760px]:block');
  });

  it('no courses: today’s card, no table', async () => {
    await draw({ courses: [] });
    toCourses();
    expect(body()).toHaveTextContent('No hay cursos configurados');
    expect(body()).toHaveTextContent('Configure los cursos en el cuestionario transversal para ver resultados por curso.');
    expect(screen.queryByTestId('results-courses-table')).toBeNull();
  });
});

describe('U5: «Cumplen Expectativa»', () => {
  it('today’s view counts the course without registros (1/3); the new one leaves it out (1/2)', async () => {
    await draw({}, 'clasico');
    expect(screen.getByText('Cumplen Expectativa').parentElement!.parentElement).toHaveTextContent('1/3');
    await draw({}, 'nuevo');
    expect(screen.getByTestId('results-kpi-expectations')).toHaveTextContent('1/2');
  });
});

describe('U6: a refused account (C9)', () => {
  it('today’s look: toast and push to /, no results request', async () => {
    await draw({ roles: ['docente'] }, 'clasico');
    expect(toasts()).toEqual([{ 'toast.error': 'No tienes permiso para acceder a esta página' }]);
    expect(pushes()).toEqual([{ 'router.push': '/' }]);
    expect(requests().filter((r: any) => 'fetch' in r)).toHaveLength(0);
  });

  it('the new look: the message in the frame, no toast, no push, no results request', async () => {
    await draw({ roles: ['docente'] }, 'nuevo');
    expect(screen.getByTestId('results-nuevo-denied')).toHaveTextContent('No tienes permiso para acceder a esta página');
    expect(document.querySelector('[data-marker="MainLayout"]')).not.toBeNull();
    expect(toasts()).toEqual([]);
    expect(pushes()).toEqual([]);
    expect(requests().filter((r: any) => 'fetch' in r)).toHaveLength(0);
  });

  it('the look leaves the new one while refused: today’s toast and push, once', async () => {
    const view = await draw({ roles: ['docente'] }, 'nuevo');
    fakes.look = 'clasico';
    view.rerender(<Dashboard />);
    await settle();
    view.rerender(<Dashboard />);
    await settle();
    expect(toasts()).toEqual([{ 'toast.error': 'No tienes permiso para acceder a esta página' }]);
    expect(pushes()).toEqual([{ 'router.push': '/' }]);
    expect(screen.queryByTestId('results-nuevo-denied')).toBeNull();
  });
});

describe('what must NOT appear (N1-N6)', () => {
  async function both() {
    await draw();
    const general = document.body.innerHTML;
    toCourses();
    return [general, document.body.innerHTML];
  }

  it('N1: no dashed line, no expected-level key, no level axis', async () => {
    for (const html of await both()) {
      expect(html).not.toMatch(/dashed|strokeDasharray|stroke-dasharray/);
      expect(html).not.toContain('Niveles:');
    }
    await draw();
    for (const id of ['results-area-bars', 'radar-nuevo']) {
      expect(screen.getByTestId(id).parentElement).not.toHaveTextContent('Nivel esperado');
    }
    toCourses();
    expect(screen.getByTestId('results-course-bars').parentElement).not.toHaveTextContent('Nivel esperado');
  });

  it('N3, N4, N5: no caller-made accessible names, no level titles, no mock-up testid', async () => {
    for (const html of await both()) {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      expect(doc.querySelectorAll('[role="radio"],[aria-checked],[aria-pressed],[role="group"],[aria-busy],[role="img"],[role="list"]')).toHaveLength(0);
      expect(html).not.toContain('Vistas del panel');
      expect(html).not.toMatch(/Nivel \d de 4/);
      expect(html).not.toContain('course-unavailable-8a');
    }
    const view = screen.getByTestId('results-nuevo-body');
    expect(view.querySelectorAll('[aria-label],[aria-labelledby]')).toHaveLength(0);
  });

  it('N2: the sources hold no level or verdict worked out from a score', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const { join } = await import('node:path');
    const dirs = ['components/directivo-results/nuevo', 'components/gestor-nuevo'];
    for (const dir of dirs) {
      const entries = readdirSync(join(process.cwd(), dir), { recursive: true, withFileTypes: true });
      const files = entries
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name));
      for (const file of files) {
        const text = readFileSync(file, 'utf8');
        expect(text, file).not.toMatch(/nivelDe|UMBRAL|87\.5|62\.5|37\.5|12\.5/);
        expect(text, file).not.toContain('recharts');
        expect(text, file).not.toContain('--color-serie');
        expect(text, file).not.toMatch(/\brd-/);
      }
    }
  });
});

describe('the classic view is unchanged under today’s look', () => {
  it('today’s header and frame, no new pieces, breadcrumbs []', async () => {
    await draw({}, 'clasico');
    expect(document.querySelector('[data-marker="classic-header"]')).not.toBeNull();
    expect(screen.queryByTestId('results-nuevo-body')).toBeNull();
    expect(document.querySelector('[data-marker="MainLayout"]')!.getAttribute('data-breadcrumbs')).toBe('[]');
  });
});
