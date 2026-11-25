import type { IndicatorData, ModuleData, ResponseData } from '@/components/assessment';
import { resolveCoberturaGate } from '@/lib/services/assessment-builder/coberturaGatePolicy';

/**
 * Per-práctica counts for the new registro's index and its práctica headers (redesign, release GC2,
 * change C6). A pure copy of what `hooks/useAssessmentResponseForm.ts` counts for the whole registro
 * (`isIndicatorAnswered` and `computeModuleProgress`): the active indicators of this year, the cobertura
 * gate, and how many of the applicable ones are answered. The sum over every práctica equals the hook's
 * `progress`. Nothing here is worked out differently from the hook.
 */

/** Whether an indicator's answer counts as answered: the hook's own rule, word for word. */
export const isIndicatorAnswered = (indicator: IndicatorData, resp: ResponseData | undefined): boolean => {
  if (!resp) return false;
  if (indicator.category === 'cobertura') return resp.coverageValue !== undefined && resp.coverageValue !== null;
  if (indicator.category === 'frecuencia') return resp.frequencyValue !== undefined && resp.frequencyValue !== null;
  if (indicator.category === 'profundidad') return resp.profundityLevel !== undefined && resp.profundityLevel !== null;
  if (indicator.category === 'traspaso') {
    const sub = resp.subResponses as Record<string, unknown> | undefined;
    return !!(sub?.evidence_link || sub?.improvement_suggestions);
  }
  if (indicator.category === 'detalle') {
    const sub = resp.subResponses as Record<string, unknown> | undefined;
    const selected = sub?.selected_options;
    return Array.isArray(selected) && selected.length > 0;
  }
  return false;
};

/** The práctica's active indicators and its cobertura gate, as `components/assessment/ModuleCard.tsx` resolves them. */
export function compuertaDePractica(module: ModuleData, currentResponses: Record<string, ResponseData>) {
  const activeIndicators = module.indicators.filter((ind) => ind.isActiveThisYear !== false);
  const gate = resolveCoberturaGate({
    indicators: activeIndicators,
    getId: (ind: IndicatorData) => ind.id,
    getCategory: (ind: IndicatorData) => ind.category,
    getDisplayOrder: (ind: IndicatorData) => ind.displayOrder,
    getCoverageValue: (id: string) => currentResponses[id]?.coverageValue,
  });
  return { activeIndicators, gate };
}

/** A práctica's applicable indicators (cobertura-gate-aware) and how many are answered: the hook's `computeModuleProgress`. */
export function progresoDePractica(
  module: ModuleData,
  currentResponses: Record<string, ResponseData>
): { total: number; answered: number } {
  const { gate } = compuertaDePractica(module, currentResponses);

  let answered = 0;
  gate.applicable.forEach((indicator) => {
    if (isIndicatorAnswered(indicator, currentResponses[indicator.id])) answered++;
  });

  return { total: gate.applicable.length, answered };
}

/** The whole registro's counts from the prácticas, as the hook's progress effect adds them up. */
export function progresoTotal(
  objectives: { modules: ModuleData[] }[],
  modules: ModuleData[],
  responses: Record<string, ResponseData>
): { total: number; answered: number; percentage: number } {
  const modulesToCheck = objectives.length > 0 ? objectives.flatMap((o) => o.modules) : modules;
  let total = 0;
  let answered = 0;
  modulesToCheck.forEach((module) => {
    const contribution = progresoDePractica(module, responses);
    total += contribution.total;
    answered += contribution.answered;
  });
  return { total, answered, percentage: total > 0 ? Math.round((answered / total) * 100) : 0 };
}
