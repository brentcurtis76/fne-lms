import React from 'react';
import { Button, Card, LoadingBlock } from '@/components/ui/kit';

/**
 * The new registro's loading and load-error states (redesign, release GC2, A1), drawn inside the frame
 * by the page. Today's texts and test id; the retry calls the hook's own load.
 */

export function RegistroCargandoNuevo() {
  return (
    <div className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-7">
      <LoadingBlock label="Cargando..." />
    </div>
  );
}

export function RegistroErrorNuevo({ loadError, onRetry }: { loadError: string; onRetry: () => void }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:px-6">
      <Card className="grid gap-3 p-6 text-brand_primary" role="alert">
        <h1 className="font-mont text-[1.0625rem] font-extrabold uppercase tracking-[0.06em]">No pudimos cargar el registro</h1>
        <p className="text-[0.9375rem]">{loadError}</p>
        <p className="text-sm text-gray-600">Para proteger tus respuestas, el formulario estará disponible cuando podamos recuperarlas.</p>
        <div>
          <Button variant="default" data-testid="retry-assessment-load" onClick={onRetry}>
            Reintentar carga
          </Button>
        </div>
      </Card>
    </div>
  );
}
