// @vitest-environment jsdom
/**
 * Release GC3, part C, the levels test (gc3.md Part 3, D4): today's results pieces (`components/assessment/results/*`,
 * unedited) and the new view (`results/nuevo/ResultadosNuevo.tsx`) are drawn from the same invented data, and
 * must print the same number and the same level name for module and objective scores on the rounding edges, for the
 * summary's level and total, for a Profundidad answer, and the same verdict. The new look fills as many bars as
 * today's level index. The server's own `level` of each module is set to 0 in the data, so a view that used it
 * would fail here.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MATURITY_LEVELS } from '@/types/assessment-builder';
import { DetailedResults, SummaryCards, type ModuleResult } from '@/components/assessment/results';
import ResultadosNuevo, { type ResultadosNuevoProps } from '@/components/assessment/results/nuevo/ResultadosNuevo';
import { nivelDePuntaje, nivelGeneral } from '@/components/assessment/results/nuevo/nivelesNuevo';
import { versionesDe } from '@/components/gestor-nuevo/docente/docenteNuevo';
import { modulo } from '../../helpers/gc3cResultados';
import { ASSESSMENTS, NOT_NEWER } from '../../helpers/gc3cDocente';

vi.mock('next/link', () => ({ default: ({ children, href }: any) => <a href={href}>{children}</a> }));
vi.mock('@/components/tutorials/HelpButton', () => ({ default: () => null }));
vi.mock('recharts', () => {
  const Stub = ({ children }: any) => <div>{children}</div>;
  const names = ['BarChart', 'Bar', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'RadarChart', 'PolarGrid', 'PolarAngleAxis', 'PolarRadiusAxis', 'Radar', 'Legend'];
  return Object.fromEntries(names.map((n) => [n, Stub]));
});

const EDGES = [0, 12, 12.5, 13, 37, 38, 62, 63, 87, 88, 100];
const BARS = [0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4];
const LABELS: string[] = MATURITY_LEVELS.map((l) => l.label);

afterEach(cleanup);

function props(over: Partial<ResultadosNuevoProps> = {}): ResultadosNuevoProps {
  return {
    subtitulo: 'Evaluación - Registro inventado',
    totalScore: 50,
    overallLevel: 2,
    overallLevelLabel: 'En Desarrollo',
    expectedLevelLabel: 'En Desarrollo',
    meetsExpectations: true,
    transformationYear: 1,
    generationType: 'GT',
    indicatorsAboveExpectation: 1,
    totalIndicators: 2,
    strongestModule: null,
    weakestModule: null,
    gapAnalysis: null,
    objectiveScores: null,
    moduleScores: [],
    expandedModules: new Set(),
    onToggleModule: () => {},
    pie: { tipo: 'docente', completedAt: '2026-04-10T15:30:00Z', snapshotVersion: '1.0.0' },
    ...over,
  };
}

/** The smallest box around a heading that also holds a percentage: a module's or an objective's head. */
const levelLeaf = (box: Element) =>
  [...box.querySelectorAll('*')].find((el) => el.children.length === 0 && LABELS.includes(el.textContent ?? ''));
function headOf(h4: Element): HTMLElement {
  let el = h4.parentElement as HTMLElement;
  while (el && !(/\d+%/.test(el.textContent ?? '') && levelLeaf(el))) el = el.parentElement as HTMLElement;
  return el;
}
/** Score, level name and (new look) filled bars of every head with an `h4`, by the heading's text. */
function heads(container: HTMLElement) {
  const out: Record<string, { score: string; level: string; bars: number | null }> = {};
  for (const h4 of container.querySelectorAll('h4')) {
    const box = headOf(h4);
    const level = levelLeaf(box);
    const mark = box.querySelector('[data-testid="nivel-marca"]');
    // The score is the box's last percentage (an objective's head also prints its weight, «Peso: n%», before it).
    out[h4.textContent ?? ''] = {
      score: (box.textContent ?? '').match(/\d+%/g)?.pop() ?? '',
      level: level?.textContent ?? '',
      bars: mark ? mark.querySelectorAll('[data-on="true"]').length : null,
    };
  }
  return out;
}

describe('D4: both looks print the same number and level name', () => {
  it.each(EDGES.map((s, i) => [s, BARS[i]]))('module score %s: same «n%%» and level; %s bars in the new look', (score, bars) => {
    const modules: ModuleResult[] = [modulo('m', score as number, 'Práctica del borde')];
    const classic = render(<DetailedResults objectiveScores={null} moduleScores={modules} expandedModules={new Set()} onToggleModule={() => {}} />);
    const before = heads(classic.container)['Práctica del borde'];
    cleanup();
    const nuevo = render(<ResultadosNuevo {...props({ moduleScores: modules })} />);
    const after = heads(nuevo.container)['Práctica del borde'];
    expect(after.score).toBe(before.score);
    expect(after.score).toBe(`${Math.round(score as number)}%`);
    expect(after.level).toBe(before.level);
    expect(after.level).toBe(nivelDePuntaje(score as number).label);
    expect(after.bars).toBe(bars);
    expect(before.bars).toBeNull();
  });

  it.each(EDGES.map((s, i) => [s, BARS[i]]))('objective score %s: same «n%%» and level; %s bars in the new look', (score, bars) => {
    const objectives = [{ objectiveId: 'o', objectiveName: 'Proceso del borde', objectiveScore: score as number, objectiveWeight: 100, modules: [] }];
    const classic = render(<DetailedResults objectiveScores={objectives} moduleScores={[]} expandedModules={new Set()} onToggleModule={() => {}} />);
    const before = heads(classic.container)['Proceso del borde'];
    cleanup();
    const nuevo = render(<ResultadosNuevo {...props({ objectiveScores: objectives })} />);
    const after = heads(nuevo.container)['Proceso del borde'];
    expect(after).toEqual({ ...before, bars });
    expect(after.level).toBe(nivelDePuntaje(score as number).label);
  });

  it.each([0, 1, 2, 3, 4])('summary level %s: the same name; as many bars', (level) => {
    const label = nivelGeneral(level)!.label;
    const common = { totalScore: level * 25, overallLevel: level, overallLevelLabel: label, expectedLevelLabel: 'Avanzado', meetsExpectations: true, transformationYear: 1, generationType: 'GT' as const, indicatorsAboveExpectation: 0, totalIndicators: 0 };
    const classic = render(<SummaryCards {...common} />);
    expect(classic.container).toHaveTextContent(label);
    cleanup();
    const nuevo = render(<ResultadosNuevo {...props(common)} />);
    const mark = nuevo.getByTestId('nivel-marca');
    expect(mark).toHaveTextContent(label);
    expect(mark.querySelectorAll('[data-on="true"]')).toHaveLength(level);
  });

  it.each(EDGES)('total score %s: the same «n%%» in both looks', (score) => {
    const common = { totalScore: score, overallLevel: 0, overallLevelLabel: 'Por Comenzar', expectedLevelLabel: 'Avanzado', meetsExpectations: false, transformationYear: 1, generationType: 'GI' as const, indicatorsAboveExpectation: 0, totalIndicators: 0 };
    const total = (c: HTMLElement) => (c.textContent ?? '').match(/Puntuación Total.*?(\d+%)/)?.[1];
    const classic = render(<SummaryCards {...common} />);
    const before = total(classic.container);
    cleanup();
    const nuevo = render(<ResultadosNuevo {...props(common)} />);
    expect(total(nuevo.container)).toBe(before);
    expect(before).toBe(`${Math.round(score)}%`);
  });

  it.each([true, false])('meetsExpectations %s: the same verdict and expected level line', (meets) => {
    const common = { totalScore: 40, overallLevel: 2, overallLevelLabel: 'En Desarrollo', expectedLevelLabel: 'Avanzado', meetsExpectations: meets, transformationYear: 3, generationType: 'GT' as const, indicatorsAboveExpectation: 2, totalIndicators: 9 };
    const verdict = meets ? 'Cumple' : 'En desarrollo';
    const classic = render(<SummaryCards {...common} />);
    expect(classic.getByText(verdict)).toBeInTheDocument();
    expect(classic.getByText('Nivel esperado: Avanzado')).toBeInTheDocument();
    cleanup();
    const nuevo = render(<ResultadosNuevo {...props(common)} />);
    expect(nuevo.getByText(verdict)).toBeInTheDocument();
    expect(nuevo.queryByText(meets ? 'En desarrollo' : 'Cumple')).toBeNull();
    expect(nuevo.getByText('Nivel esperado: Avanzado')).toBeInTheDocument();
    expect(nuevo.getByText('Expectativa Año 3')).toBeInTheDocument();
  });

  it.each([0, 1, 2, 3, 4])('Profundidad answer %s: today’s level name, drawn as the mark with as many bars', (value) => {
    const m = modulo('p', 50, 'Práctica profunda');
    const modules = [{ ...m, indicators: [{ ...m.indicators[2], rawValue: value }] }];
    const classic = render(<DetailedResults objectiveScores={null} moduleScores={modules} expandedModules={new Set(['p'])} onToggleModule={() => {}} />);
    const label = MATURITY_LEVELS[value].label;
    expect(classic.getByText(`${value} - ${label}`)).toBeInTheDocument();
    cleanup();
    const nuevo = render(<ResultadosNuevo {...props({ moduleScores: modules, expandedModules: new Set(['p']) })} />);
    const answer = nuevo.getByRole('table').querySelector('[data-testid="nivel-marca"]')!;
    expect(answer).toHaveTextContent(label);
    expect(answer.querySelectorAll('[data-on="true"]')).toHaveLength(value);
  });

  it('a Profundidad answer that names no level: its number as text in both looks', () => {
    const m = modulo('p', 50, 'Práctica profunda');
    const modules = [{ ...m, indicators: [{ ...m.indicators[5] }] }];
    const classic = render(<DetailedResults objectiveScores={null} moduleScores={modules} expandedModules={new Set(['p'])} onToggleModule={() => {}} />);
    expect(classic.getByText('7')).toBeInTheDocument();
    cleanup();
    const nuevo = render(<ResultadosNuevo {...props({ moduleScores: modules, expandedModules: new Set(['p']) })} />);
    expect(nuevo.getByRole('table')).toHaveTextContent('7');
    expect(nuevo.getByRole('table').querySelector('[data-testid="nivel-marca"]')).toBeNull();
  });

  it('isNewerVersion on fixtures: the new list’s copied check answers as today’s', () => {
    const newer = (list: any[]) => list.filter((a) => versionesDe(a, list).isNewerVersion).map((a) => a.id);
    expect(newer(ASSESSMENTS)).toEqual(['ins-nueva']);
    expect(newer(NOT_NEWER)).toEqual(['ins-p3']);
  });

  it('no level in colour: every level mark is the shared NivelMarca, and no maturity colour class is drawn', () => {
    const modules = EDGES.map((s, i) => modulo(`m${i}`, s, `Práctica ${i}`));
    const nuevo = render(<ResultadosNuevo {...props({ moduleScores: modules, expandedModules: new Set(['m0']) })} />);
    const names = [...nuevo.container.querySelectorAll('*')].filter((el) => el.children.length === 0 && LABELS.includes(el.textContent ?? ''));
    expect(names.length).toBeGreaterThan(EDGES.length);
    for (const el of names) {
      expect(el.closest('[data-testid="nivel-marca"]')).not.toBeNull();
      expect(el.className).toBe('');
    }
    expect(nuevo.container.innerHTML).not.toContain('dashed');
  });
});
