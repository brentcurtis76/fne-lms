import React from 'react';
import { Card, PageHeader } from '../../ui/kit';
import type { DirectivoResults } from '@/hooks/useDirectivoResults';
import { MARGEN_NUEVO } from './ResultadosEstadosNuevo';

/**
 * The school chooser of the new look's «Panel de Resultados» (redesign, release GC2), for admins and consultores
 * before a school is chosen: today's words, today's list (one button per school, `handleSchoolSelect`), the kit's
 * header and card. It reads nothing.
 */
export function DirectivoResultsChooserNuevo({ directivoResults }: { directivoResults: DirectivoResults }) {
  const { schools, handleSchoolSelect } = directivoResults;
  return (
    <div className={`${MARGEN_NUEVO} mx-auto grid max-w-[1180px] gap-5`}>
      <PageHeader eyebrow="Gestor de Cambio" title="Panel de Resultados" description="Selecciona una escuela" />
      <Card className="grid max-w-3xl gap-4 p-[18px]">
        <h2 className="font-mont text-[0.8125rem] font-bold uppercase leading-[1.5] tracking-[0.1em] text-brand_primary">
          Selecciona una Escuela
        </h2>
        <p className="text-[0.8125rem] text-gray-600" data-testid="results-choose-school">
          Elige un colegio para ver sus resultados
        </p>
        <div className="grid gap-2">
          {schools.map((school) => (
            <button
              key={school.id}
              onClick={() => handleSchoolSelect(school.id)}
              className="w-full rounded border border-brand_primary/[.12] px-4 py-3 text-left text-[0.875rem] font-semibold text-brand_primary transition-colors hover:border-brand_accent hover:bg-brand_accent/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent motion-reduce:transition-none"
            >
              {school.name}
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
