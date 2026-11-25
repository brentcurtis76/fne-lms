import React from 'react';

/**
 * The new look's detalle answer (redesign, release GC2): tick boxes, the chosen ones marked. Same props,
 * `onChange` values, ids and texts as `components/assessment/inputs/DetalleInput.tsx`.
 */
interface DetalleNuevoProps {
  indicatorId: string;
  options: string[];
  selectedOptions: string[];
  onChange: (selected: string[]) => void;
  disabled?: boolean;
}

const DetalleNuevo: React.FC<DetalleNuevoProps> = ({
  indicatorId, options, selectedOptions, onChange, disabled,
}) => {
  const toggleOption = (opt: string) => {
    if (selectedOptions.includes(opt)) {
      onChange(selectedOptions.filter((o) => o !== opt));
    } else {
      onChange([...selectedOptions, opt]);
    }
  };

  if (options.length === 0) {
    return (
      <p className="text-sm italic text-gray-600">Sin opciones definidas para este indicador.</p>
    );
  }

  return (
    <div className="grid gap-2">
      <p className="text-sm text-gray-600">Selecciona todas las que aplican</p>
      {options.map((opt, idx) => (
        <label
          key={idx}
          className={`flex items-center gap-3 rounded border px-3 py-[9px] text-sm text-brand_primary ${
            selectedOptions.includes(opt) ? 'border-brand_accent_hover bg-brand_accent/10' : 'border-brand_primary/25 bg-white'
          } ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
        >
          <input
            type="checkbox"
            id={`detalle-${indicatorId}-${idx}`}
            checked={selectedOptions.includes(opt)}
            onChange={() => !disabled && toggleOption(opt)}
            disabled={disabled}
            className="h-4 w-4 flex-none rounded border-brand_primary/40 accent-brand_primary focus:ring-2 focus:ring-brand_accent/50"
          />
          <span>{opt}</span>
        </label>
      ))}
    </div>
  );
};

export default DetalleNuevo;
