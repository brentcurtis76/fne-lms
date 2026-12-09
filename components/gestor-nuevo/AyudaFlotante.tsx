import React from 'react';

/**
 * A small help bubble over the element it sits in (release GC3, redesign of Gestor de Cambio): drawn only
 * while `abierta`, above and centred on its holder, which must be `relative` and is the one that opens and
 * closes it (by pointer and by keyboard focus, as the completion badge does today). It holds today's words;
 * it adds no role and no name of its own, so what it says is read as part of its holder.
 */
export interface AyudaFlotanteProps {
  abierta: boolean;
  children: React.ReactNode;
}

export default function AyudaFlotante({ abierta, children }: AyudaFlotanteProps) {
  if (!abierta) return null;
  return (
    <span
      data-testid="ayuda-flotante"
      className="absolute bottom-full left-1/2 z-20 mb-2 w-64 -translate-x-1/2 whitespace-normal rounded bg-brand_primary p-2 text-left font-sans text-xs normal-case leading-snug tracking-normal text-white shadow-lg"
    >
      {children}
      <span className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-brand_primary" />
    </span>
  );
}
