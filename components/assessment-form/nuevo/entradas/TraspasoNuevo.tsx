import React from 'react';

/**
 * The new look's traspaso answer (redesign, release GC2): the evidence link and the suggested improvements.
 * Same props, `onChange` values, ids, labels, placeholders and help line as
 * `components/assessment/inputs/TraspasoInput.tsx`.
 */
interface TraspasoNuevoProps {
  indicatorId: string;
  value?: { evidence_link?: string; improvement_suggestions?: string };
  onChange: (value: { evidence_link?: string; improvement_suggestions?: string }) => void;
  disabled?: boolean;
}

const LABEL = 'block font-mont text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-brand_primary';
const CONTROL =
  'mt-1.5 block w-full rounded border border-brand_primary/25 bg-white px-3 py-2.5 text-[0.9375rem] text-brand_primary placeholder:text-gray-500 focus:border-brand_primary focus:outline-none focus:ring-2 focus:ring-brand_accent/50 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:opacity-60';

const TraspasoNuevo: React.FC<TraspasoNuevoProps> = ({ indicatorId, value, onChange, disabled }) => (
  <div className="grid gap-3">
    <div>
      <label htmlFor={`evidence-link-${indicatorId}`} className={LABEL}>
        Link a carpeta con evidencia
      </label>
      <input
        id={`evidence-link-${indicatorId}`}
        type="url"
        value={value?.evidence_link || ''}
        onChange={(e) => onChange({ ...(value || {}), evidence_link: e.target.value })}
        disabled={disabled}
        placeholder="https://..."
        className={CONTROL}
      />
      <p className="mt-1.5 text-xs text-gray-600">
        El archivo o carpeta enlazada debe ser accesible para cualquier persona con el link
      </p>
    </div>
    <div>
      <label htmlFor={`improvement-${indicatorId}`} className={LABEL}>
        Mejoras sugeridas
      </label>
      <textarea
        id={`improvement-${indicatorId}`}
        value={value?.improvement_suggestions || ''}
        onChange={(e) => onChange({ ...(value || {}), improvement_suggestions: e.target.value })}
        disabled={disabled}
        rows={3}
        placeholder="¿Con la experiencia adquirida, qué mejoras sugieres para la implementación de esta práctica?"
        className={CONTROL}
      />
    </div>
  </div>
);

export default TraspasoNuevo;
