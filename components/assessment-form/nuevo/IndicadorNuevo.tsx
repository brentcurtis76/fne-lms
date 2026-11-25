import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { CATEGORY_LABELS } from '@/types/assessment-builder';
import type { IndicatorData, ResponseData } from '@/components/assessment';
import CoberturaNuevo from './entradas/CoberturaNuevo';
import FrecuenciaNuevo from './entradas/FrecuenciaNuevo';
import ProfundidadNuevo from './entradas/ProfundidadNuevo';
import TraspasoNuevo from './entradas/TraspasoNuevo';
import DetalleNuevo from './entradas/DetalleNuevo';

/**
 * One indicator of the new registro (redesign, release GC2, A11, A12): the mark when answered, the code,
 * the kind, the name, the description and the answer. The same props and the same answers, field by
 * field, as `components/assessment/IndicatorInput.tsx`.
 */
interface IndicadorNuevoProps {
  indicator: IndicatorData;
  response: ResponseData;
  onChange: (field: keyof ResponseData, value: ResponseData[keyof ResponseData]) => void;
  disabled?: boolean;
}

const IndicadorNuevo: React.FC<IndicadorNuevoProps> = ({ indicator, response, onChange, disabled }) => {
  const subResp = response.subResponses as Record<string, unknown> | undefined;
  const detalleSelected = Array.isArray(subResp?.selected_options) ? subResp.selected_options as string[] : [];
  const hasResponse =
    (indicator.category === 'cobertura' && response.coverageValue !== undefined && response.coverageValue !== null) ||
    (indicator.category === 'frecuencia' && response.frequencyValue !== undefined && response.frequencyValue !== null) ||
    (indicator.category === 'profundidad' && response.profundityLevel !== undefined && response.profundityLevel !== null) ||
    (indicator.category === 'traspaso' && !!(subResp?.evidence_link || subResp?.improvement_suggestions)) ||
    (indicator.category === 'detalle' && detalleSelected.length > 0);

  return (
    <div
      data-testid={`registro-nuevo-indicador-${indicator.id}`}
      className={`grid grid-cols-[22px_minmax(0,1fr)] gap-2.5 p-[18px] ${hasResponse ? 'bg-brand_accent/[0.07]' : ''}`}
    >
      <span aria-hidden="true" className="pt-px text-brand_accent_hover">
        {hasResponse && <CheckCircle2 className="h-[18px] w-[18px]" data-testid="registro-nuevo-respondido" />}
      </span>
      <div className="grid min-w-0 gap-3">
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-2">
            {indicator.code && (
              <code className="rounded-sm bg-gray-100 px-1.5 py-px font-mono text-[0.6875rem] text-gray-600">{indicator.code}</code>
            )}
            <span className="font-mont text-[0.625rem] font-bold uppercase tracking-[0.2em] text-gray-600">
              {CATEGORY_LABELS[indicator.category]}
            </span>
          </div>
          <h4 className="text-[0.9375rem] font-semibold leading-snug text-brand_primary">{indicator.name}</h4>
          {indicator.description && <p className="text-sm text-gray-600">{indicator.description}</p>}
        </div>

        {indicator.category === 'cobertura' && (
          <CoberturaNuevo
            value={response.coverageValue}
            onChange={(v) => onChange('coverageValue', v)}
            disabled={disabled}
            indicatorName={indicator.name}
          />
        )}

        {indicator.category === 'frecuencia' && (
          <FrecuenciaNuevo
            value={response.frequencyValue}
            unit={response.frequencyUnit}
            config={indicator.frequencyConfig}
            unitOptions={
              indicator.frequencyConfig?.allowed_units && indicator.frequencyConfig.allowed_units.length > 0
                ? indicator.frequencyConfig.allowed_units
                : indicator.frequencyUnitOptions
            }
            onValueChange={(v) => onChange('frequencyValue', v)}
            onUnitChange={(u) => onChange('frequencyUnit', u)}
            disabled={disabled}
          />
        )}

        {indicator.category === 'profundidad' && (
          <ProfundidadNuevo
            value={response.profundityLevel}
            descriptors={{
              0: indicator.level0Descriptor,
              1: indicator.level1Descriptor,
              2: indicator.level2Descriptor,
              3: indicator.level3Descriptor,
              4: indicator.level4Descriptor,
            }}
            onChange={(v) => onChange('profundityLevel', v)}
            disabled={disabled}
          />
        )}

        {indicator.category === 'traspaso' && (
          <TraspasoNuevo
            indicatorId={indicator.id}
            value={response.subResponses as { evidence_link?: string; improvement_suggestions?: string } | undefined}
            onChange={(v) => onChange('subResponses', v)}
            disabled={disabled}
          />
        )}

        {indicator.category === 'detalle' && (
          <DetalleNuevo
            indicatorId={indicator.id}
            options={indicator.detalle_options || []}
            selectedOptions={detalleSelected}
            onChange={(selected) => onChange('subResponses', { selected_options: selected })}
            disabled={disabled}
          />
        )}
      </div>
    </div>
  );
};

export default IndicadorNuevo;
