import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Card, EmptyState, LoadingBlock } from '../../ui/kit';

/** The page's padding in the new look, shared by its states and its views. */
export const MARGEN_NUEVO = 'px-4 pb-8 pt-[18px] lg:px-7 lg:pt-6';

/**
 * The new look's «Panel de Resultados» while it loads (redesign, release GC2): today's «Cargando...» drawn inside
 * the frame, in place of today's frameless page. It reads nothing.
 */
export function ResultadosCargandoNuevo() {
  return (
    <div className={MARGEN_NUEVO} data-testid="results-nuevo-loading">
      <LoadingBlock label="Cargando..." />
    </div>
  );
}

/**
 * The new look's answer to an account the role check refuses (gc2.md C9): today's words, in the frame, in place
 * of the toast and the redirect. Drawn only when the hook says the refusal stays in place.
 */
export function ResultadosSinPermisoNuevo() {
  return (
    <div className={MARGEN_NUEVO} data-testid="results-nuevo-denied">
      <Card className="mx-auto max-w-[640px]">
        <EmptyState icon={<AlertTriangle strokeWidth={1.25} />} title="No tienes permiso para acceder a esta página" headingLevel={2} />
      </Card>
    </div>
  );
}
