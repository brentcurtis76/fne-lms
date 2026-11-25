import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { ModuleData, ResponseData } from '@/components/assessment';
import { Badge } from '@/components/ui/kit';
import IndicadorNuevo from './IndicadorNuevo';
import { compuertaDePractica, progresoDePractica } from './practicaProgreso';

/**
 * One práctica of the new registro (redesign, release GC2, A10, C6): its header is one button that opens
 * and closes it, with today's accessible name; under it the instructions, the applicable indicators and
 * the gate's line. The gate is today's (`components/assessment/ModuleCard.tsx`); the «X de Y respondidos»
 * count is the hook's own count for this práctica (`practicaProgreso.ts`).
 */
interface PracticaNuevoProps {
  module: ModuleData;
  responses: Record<string, ResponseData>;
  expanded: boolean;
  onToggle: () => void;
  onResponseChange: (indicatorId: string, field: keyof ResponseData, value: ResponseData[keyof ResponseData]) => void;
  canEdit: boolean | undefined;
}

/** The id of a práctica's card, for the index's jump. */
export const idDePractica = (moduleId: string) => `registro-practica-${moduleId}`;

const PracticaNuevo: React.FC<PracticaNuevoProps> = ({ module, responses, expanded, onToggle, onResponseChange, canEdit }) => {
  // R12: Filter out indicators that are inactive for this year (ModuleCard's gate, unchanged).
  const { activeIndicators, gate } = compuertaDePractica(module, responses);
  const hasCoberturaGate = gate.hasGate;
  const coberturaValue = gate.state === 'yes' ? true : gate.state === 'no' ? false : undefined;
  const visibleIndicators = gate.applicable;
  const showGateMessage = gate.state === 'no';
  const cuenta = progresoDePractica(module, responses);

  return (
    <article
      id={idDePractica(module.id)}
      data-testid={`registro-nuevo-practica-${module.id}`}
      className="scroll-mt-[150px] overflow-hidden rounded-lg border border-brand_primary/[0.12] bg-white"
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-label={`${expanded ? 'Contraer' : 'Expandir'} ${module.name}`}
        className="flex w-full items-start gap-3 px-[18px] py-3.5 text-left transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand_accent motion-reduce:transition-none"
      >
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mont text-[0.9375rem] font-extrabold uppercase tracking-[0.06em] text-brand_primary">{module.name}</span>
            {hasCoberturaGate && coberturaValue === false && <Badge plain>No implementada</Badge>}
          </span>
          {module.description && <span className="text-sm text-gray-600">{module.description}</span>}
          <span className="text-xs text-gray-600" data-testid={`registro-nuevo-practica-cuenta-${module.id}`}>
            {activeIndicators.length} indicador{activeIndicators.length !== 1 ? 'es' : ''} · {cuenta.answered} de {cuenta.total} respondidos
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`mt-0.5 h-[18px] w-[18px] flex-none text-brand_primary transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
        />
      </button>

      {expanded && (
        <div className="border-t border-brand_primary/[0.12]">
          {module.instructions && (
            <p className="mx-[18px] mb-1 mt-3.5 rounded bg-amber-100 px-3.5 py-2.5 text-sm text-brand_primary">{module.instructions}</p>
          )}
          <div className="divide-y divide-brand_primary/[0.08]">
            {visibleIndicators.map((indicator) => (
              <IndicadorNuevo
                key={indicator.id}
                indicator={indicator}
                response={responses[indicator.id] || {}}
                onChange={(field, value) => onResponseChange(indicator.id, field, value)}
                disabled={!canEdit}
              />
            ))}
          </div>
          {showGateMessage && (
            <p className="px-5 pb-4 pt-2 text-sm italic text-gray-600">Esta práctica no se implementa en este establecimiento</p>
          )}
        </div>
      )}
    </article>
  );
};

export default PracticaNuevo;
