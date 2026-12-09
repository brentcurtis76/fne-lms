import React from 'react';
import { Check } from 'lucide-react';

/**
 * The new look's yes/no answer (redesign, release GC2): two pills, the chosen one filled. Same props, same
 * `onChange` values and same accessible names as `components/assessment/inputs/CoberturaInput.tsx`.
 */
interface CoberturaNuevoProps {
  value?: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  indicatorName?: string;
}

const PILL =
  'inline-flex min-h-[38px] min-w-[84px] items-center justify-center gap-1.5 rounded-full border px-[18px] font-mont text-[0.6875rem] font-bold uppercase tracking-[0.14em] transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60';
const IDLE = 'border-brand_primary/25 bg-white text-brand_primary hover:border-brand_primary';

const CoberturaNuevo: React.FC<CoberturaNuevoProps> = ({ value, onChange, disabled, indicatorName }) => (
  <div className="flex gap-2">
    <button
      type="button"
      onClick={() => onChange(true)}
      disabled={disabled}
      aria-label={indicatorName ? `Sí: ${indicatorName}` : 'Sí'}
      className={`${PILL} ${value === true ? 'border-brand_primary bg-brand_primary text-brand_accent' : IDLE}`}
    >
      {value === true && <Check aria-hidden="true" className="h-3.5 w-3.5" />}
      Sí
    </button>
    <button
      type="button"
      onClick={() => onChange(false)}
      disabled={disabled}
      aria-label={indicatorName ? `No: ${indicatorName}` : 'No'}
      className={`${PILL} ${value === false ? 'border-brand_primary bg-brand_primary text-white' : IDLE}`}
    >
      {value === false && <Check aria-hidden="true" className="h-3.5 w-3.5" />}
      No
    </button>
  </div>
);

export default CoberturaNuevo;
