import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { MATURITY_LEVELS } from '@/types/assessment-builder';
import { NivelMarca } from '@/components/gestor-nuevo/NivelMarca';

/**
 * The new look's depth answer (redesign, release GC2, A12): one option per level, each with the shared
 * level mark (no name) in place of today's coloured edge, «n. name» and the level's descriptor. Same props
 * and `onChange` values as `components/assessment/inputs/ProfundidadInput.tsx`; no role or state names of
 * its own (the options stay plain buttons, as today).
 */
interface ProfundidadNuevoProps {
  value?: number;
  descriptors: Record<number, string | undefined>;
  onChange: (value: number) => void;
  disabled?: boolean;
}

const ProfundidadNuevo: React.FC<ProfundidadNuevoProps> = ({ value, descriptors, onChange, disabled }) => (
  <div className="grid gap-2">
    {MATURITY_LEVELS.map((level) => {
      const isSelected = value === level.value;
      const descriptor = descriptors[level.value];

      return (
        <button
          key={level.value}
          type="button"
          onClick={() => onChange(level.value)}
          disabled={disabled}
          data-elegido={isSelected ? 'true' : 'false'}
          className={`flex w-full items-start gap-3 rounded border px-3.5 py-3 text-left text-sm transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent disabled:cursor-not-allowed disabled:opacity-60 ${
            isSelected ? 'border-brand_accent_hover bg-brand_accent/10' : 'border-brand_primary/25 bg-white hover:border-brand_primary'
          }`}
        >
          <span className="mt-0.5 flex-none">
            <NivelMarca nivel={level.value} />
          </span>
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="text-[0.9375rem] font-semibold text-brand_primary">
              {level.value}. {level.label}
            </span>
            {descriptor && <span className="text-sm text-gray-600">{descriptor}</span>}
          </span>
          {isSelected && <CheckCircle2 aria-hidden="true" className="h-[18px] w-[18px] flex-none text-brand_accent_hover" />}
        </button>
      );
    })}
  </div>
);

export default ProfundidadNuevo;
