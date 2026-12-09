import React, { useEffect, useRef } from 'react';
import { FrequencyUnit, FREQUENCY_UNIT_LABELS } from '@/types/assessment-builder';
import { resolveFrequencyUnits } from '@/components/assessment/inputs/FrecuenciaInput';

/**
 * The new look's frequency answer (redesign, release GC2): a number, «veces por» and the unit. Same props,
 * same `onChange` values, limits, labels, test ids and default-unit emission as
 * `components/assessment/inputs/FrecuenciaInput.tsx` (its unit list is that file's own function).
 */
interface FrecuenciaNuevoProps {
  value?: number | null;
  unit?: FrequencyUnit;
  config?: {
    type: string;
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    allowed_units?: FrequencyUnit[];
  };
  unitOptions?: FrequencyUnit[];
  /** Receives `null` when the field is cleared — never NaN. */
  onValueChange: (value: number | null) => void;
  onUnitChange: (unit: FrequencyUnit) => void;
  disabled?: boolean;
}

const CONTROL =
  'min-h-[40px] rounded border border-brand_primary/25 bg-white px-3 text-[0.9375rem] text-brand_primary focus:border-brand_primary focus:outline-none focus:ring-2 focus:ring-brand_accent/50 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:opacity-60';

const FrecuenciaNuevo: React.FC<FrecuenciaNuevoProps> = ({
  value, unit, config, unitOptions, onValueChange, onUnitChange, disabled,
}) => {
  const availableUnits = resolveFrequencyUnits(unitOptions, config?.unit);
  const displayedUnit = unit || availableUnits[0];

  // The select shows a default even when no unit has been chosen; emit it once
  // a value exists so frequency_unit is persisted with it instead of staying
  // null. Gated on a value so merely opening the form never marks untouched
  // indicators dirty (which would autosave and move a pending instance to
  // in_progress).
  const hasValue = value !== undefined && value !== null;
  const defaultUnit = availableUnits[0];
  const emittedDefaultRef = useRef(false);
  useEffect(() => {
    if (unit) {
      emittedDefaultRef.current = false;
      return;
    }
    if (hasValue && !disabled && defaultUnit && !emittedDefaultRef.current) {
      emittedDefaultRef.current = true;
      onUnitChange(defaultUnit);
    }
  }, [unit, hasValue, disabled, defaultUnit, onUnitChange]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        type="number"
        value={value ?? ''}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '') {
            onValueChange(null);
            return;
          }
          const parsed = parseFloat(raw);
          onValueChange(Number.isFinite(parsed) ? parsed : null);
        }}
        min={config?.min ?? 0}
        max={config?.max}
        step={config?.step ?? 1}
        disabled={disabled}
        aria-label="Cantidad de frecuencia"
        data-testid="frecuencia-value-input"
        className={`${CONTROL} w-[88px]`}
        placeholder="0"
      />
      <span className="text-sm text-gray-600">veces por</span>
      <select
        value={displayedUnit}
        onChange={(e) => onUnitChange(e.target.value as FrequencyUnit)}
        disabled={disabled}
        aria-label="Unidad de frecuencia"
        data-testid="frecuencia-unit-select"
        className={CONTROL}
      >
        {availableUnits.map((u) => (
          <option key={u} value={u}>
            {FREQUENCY_UNIT_LABELS[u]}
          </option>
        ))}
      </select>
    </div>
  );
};

export default FrecuenciaNuevo;
