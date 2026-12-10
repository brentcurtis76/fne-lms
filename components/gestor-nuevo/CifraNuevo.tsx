import React from 'react';
import { Card } from '../ui/kit';

/**
 * A key figure of the new look's «Panel de Resultados» (redesign, release GC2): a small label in capitals with
 * its icon, the figure, and what comes under it (a word, a level mark). `destacada` is the one tile of the row
 * that leads: a larger figure and the yellow top edge of the kit's leading card.
 */
export function CifraNuevo({
  etiqueta,
  icono,
  valor,
  destacada = false,
  children,
  testId,
}: {
  etiqueta: string;
  icono: React.ReactNode;
  valor: React.ReactNode;
  destacada?: boolean;
  children?: React.ReactNode;
  testId?: string;
}) {
  return (
    <Card leading={destacada} data-testid={testId} className="grid content-start gap-1.5 px-[18px] py-4">
      <div className="flex items-center justify-between gap-2 text-gray-600">
        <span className="font-mont text-[0.6875rem] font-bold uppercase tracking-[0.14em]">{etiqueta}</span>
        <span aria-hidden="true" className="flex-none [&>svg]:h-[18px] [&>svg]:w-[18px]">
          {icono}
        </span>
      </div>
      <span className={`font-bold leading-[1.05] text-brand_primary ${destacada ? 'text-[2rem] min-[400px]:text-[3rem]' : 'text-[2rem]'}`}>{valor}</span>
      {children}
    </Card>
  );
}
