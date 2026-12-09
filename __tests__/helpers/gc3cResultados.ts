/**
 * Invented results for the docente and demo results tests of release GC3, part C, in the shape of
 * `components/assessment/results/types.ts`. `modulo(id, score)` builds a module whose indicators cover the five
 * categories, every gap classification, the score bands of today's table and a Profundidad answer per level.
 */
import type { GapAnalysisSummary, ModuleResult, ResultsData } from '@/components/assessment/results';

export function modulo(id: string, score: number, name = `Práctica Inventada ${id}`, over: Partial<ModuleResult> = {}): ModuleResult {
  return {
    moduleId: id,
    moduleName: name,
    moduleScore: score,
    moduleWeight: 1,
    // The server's own level, deliberately different from today's rounding, so a view that used it would show.
    level: 0,
    gapStats: { ahead: 1, onTrack: 1, behind: 1, critical: 1, avgGap: -0.5 },
    indicators: [
      { indicatorId: `${id}-cob`, indicatorName: 'Indicador cobertura inventado', category: 'cobertura', rawValue: true, normalizedScore: 100, weight: 1, isAboveExpectation: true, gap: { actualLevel: 4, expectedLevel: 2, gap: 2, classification: 'ahead', tolerance: 0 } },
      { indicatorId: `${id}-fre`, indicatorName: 'Indicador frecuencia inventado', category: 'frecuencia', rawValue: 3, normalizedScore: 74.6, weight: 1, isAboveExpectation: false, gap: { actualLevel: 2, expectedLevel: 2, gap: 0, classification: 'on_track', tolerance: 0 } },
      { indicatorId: `${id}-pro`, indicatorName: 'Indicador profundidad inventado', category: 'profundidad', rawValue: 2, normalizedScore: 50, weight: 1, isAboveExpectation: false, gap: { actualLevel: 2, expectedLevel: 3, gap: -1, classification: 'behind', tolerance: 0 } },
      { indicatorId: `${id}-tra`, indicatorName: 'Indicador traspaso inventado', category: 'traspaso', rawValue: undefined, normalizedScore: 25, weight: 1, isAboveExpectation: false, gap: { actualLevel: 0, expectedLevel: 3, gap: -3, classification: 'critical', tolerance: 0 } },
      { indicatorId: `${id}-det`, indicatorName: 'Indicador detalle inventado', category: 'detalle', rawValue: 1, normalizedScore: 12.4, weight: 1, isAboveExpectation: false, gap: { actualLevel: 1, expectedLevel: null, gap: null, classification: 'on_track', tolerance: 0 } },
      { indicatorId: `${id}-sin`, indicatorName: 'Indicador sin brecha inventado', category: 'profundidad', rawValue: 7, normalizedScore: 0, weight: 1, isAboveExpectation: false, gap: null },
    ],
    ...over,
  };
}

const critical = (n: number) => ({ indicatorName: `Crítico inventado ${n}`, indicatorCode: n % 2 ? `C${n}` : undefined, actualLevel: 0, expectedLevel: 3, gap: -3 });
const behind = (n: number) => ({ indicatorName: `Atrasado inventado ${n}`, indicatorCode: n % 2 ? `B${n}` : undefined, actualLevel: 1, expectedLevel: 2, gap: -1 });

export function brechas(criticals: number, behinds: number): GapAnalysisSummary {
  return {
    overallStats: { total: 20, ahead: 5, onTrack: 4, behind: behinds, critical: criticals, notConfigured: 1 },
    avgGap: -0.7,
    criticalIndicators: Array.from({ length: criticals }, (_, i) => critical(i + 1)),
    behindIndicators: Array.from({ length: behinds }, (_, i) => behind(i + 1)),
  };
}

export const MODULOS = [
  modulo('m1', 87.5, 'Práctica Inventada Con Un Nombre Largo'),
  modulo('m2', 62.4),
  modulo('m3', 12.5),
];

export function resultados(over: {
  objectives?: boolean;
  modules?: ModuleResult[];
  gap?: GapAnalysisSummary | null;
  totalScore?: number;
  overallLevel?: number;
  overallLevelLabel?: string;
  meets?: boolean;
  generationType?: 'GT' | 'GI';
  strongest?: string | null;
  weakest?: string | null;
} = {}): ResultsData {
  const modules = over.modules ?? MODULOS;
  return {
    success: true,
    instance: { id: 'ins-inventada', status: 'completed', completedAt: '2026-04-10T15:30:00Z', transformationYear: 2, generationType: over.generationType ?? 'GT', snapshotVersion: '1.4.0' },
    template: { name: 'Registro Inventado de Resultados', area: 'evaluacion', areaLabel: 'Evaluación' },
    results: {
      totalScore: over.totalScore ?? 62.5,
      overallLevel: over.overallLevel ?? 3,
      overallLevelLabel: over.overallLevelLabel ?? 'Avanzado',
      expectedLevel: 2,
      expectedLevelLabel: 'En Desarrollo',
      meetsExpectations: over.meets ?? true,
      objectiveScores:
        over.objectives === false
          ? null
          : [
              { objectiveId: 'o1', objectiveName: 'Proceso Inventado Uno', objectiveScore: 37.5, objectiveWeight: 60, modules: modules.slice(0, 2) },
              { objectiveId: 'o2', objectiveName: 'Proceso Inventado Dos', objectiveScore: 88, objectiveWeight: 40, modules: modules.slice(2) },
            ],
      moduleScores: modules,
    },
    stats: {
      totalModules: modules.length,
      totalIndicators: 18,
      indicatorsAboveExpectation: 7,
      strongestModule: over.strongest === undefined ? 'Práctica Inventada Con Un Nombre Largo' : over.strongest,
      weakestModule: over.weakest === undefined ? 'Práctica Inventada m3' : over.weakest,
    },
    gapAnalysis: over.gap === undefined ? brechas(6, 2) : over.gap,
  };
}
