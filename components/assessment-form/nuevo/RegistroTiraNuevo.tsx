import React from 'react';
import { BarChart3, CheckCircle2, Clock, RotateCcw, Save, Send } from 'lucide-react';
import { Button } from '@/components/ui/kit';
import { SpinnerMark } from '@/components/ui/kit/Loading';
import type { RegistroNuevoModelo } from './registroNuevoModelo';

/**
 * The new registro's strip that stays in view under the top bar (redesign, release GC2, C1 with A3, A6,
 * A8, C2, C4): how far the registro is, whether it is saved, and the actions. Every text and condition is
 * today's or an approved one; the strip only draws what the model gives it.
 */
const RegistroTiraNuevo: React.FC<{ modelo: RegistroNuevoModelo }> = ({ modelo }) => {
  const { progreso, guardado, envio, demo } = modelo;
  const full = progreso.percentage === 100;
  const draftLine = Boolean(
    guardado && guardado.showSaveStatus && guardado.hasUnsavedChanges && !guardado.storageError && !guardado.saveError
  );

  return (
    <div
      data-testid="registro-tira"
      className="sticky top-14 z-30 flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-brand_primary/[0.12] bg-white px-4 py-2.5 sm:px-6 lg:px-7"
    >
      <div className="grid min-w-0 flex-1 basis-full gap-[5px] sm:basis-[220px] sm:max-w-[380px]">
        <div className="flex items-baseline justify-between gap-3">
          <span className="font-mont text-[0.625rem] font-bold uppercase tracking-[0.2em] text-gray-600">Progreso</span>
          <span className="text-sm tabular-nums text-gray-600" data-testid="registro-tira-progreso">
            {progreso.answered} de {progreso.total} indicadores ({progreso.percentage}%)
          </span>
        </div>
        <span className="block h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
          <i
            data-lleno={full ? 'true' : 'false'}
            className={`block h-full rounded-full transition-[width] motion-reduce:transition-none ${full ? 'bg-brand_accent' : 'bg-brand_primary'}`}
            style={{ width: `${progreso.percentage}%` }}
          />
        </span>
        {demo && full && (
          <span className="flex items-center gap-1.5 text-sm font-medium text-green-600">
            <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
            Todos los indicadores respondidos
          </span>
        )}
      </div>

      {guardado?.showSaveStatus && (
        <div className="flex min-w-0 flex-1 basis-full items-center gap-2 text-sm text-gray-600 sm:basis-[220px]" aria-live="polite" data-testid="assessment-save-status">
          <span aria-hidden="true" className="flex-none">
            {guardado.saving ? <SpinnerMark size="sm" /> : guardado.hasUnsavedChanges ? <Clock className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          </span>
          <span className="grid min-w-0">
            <span>
              {guardado.saving ? 'Guardando respuestas…' : guardado.hasUnsavedChanges
                ? 'Cambios pendientes de guardar en el servidor.' : 'Respuestas guardadas en el servidor.'}
            </span>
            {draftLine && <span className="text-xs">Hay un borrador de tus cambios en este navegador para recuperarlos al volver.</span>}
            {guardado.lastSavedAt && <span className="text-xs">Último guardado: {new Date(guardado.lastSavedAt).toLocaleTimeString('es-CL')}</span>}
          </span>
        </div>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-2.5">
        {envio?.saving && (
          <span className="flex items-center gap-2 text-sm text-gray-600">
            <SpinnerMark size="sm" />
            Guardando...
          </span>
        )}
        {envio?.showSaveButton && (
          <Button variant="outline" onClick={envio.onSave} disabled={envio.saveDisabled} data-testid="assessment-save-button">
            <Save aria-hidden="true" />
            Guardar
          </Button>
        )}
        {envio?.showSubmitButton && (
          <Button variant="primary" onClick={envio.onSubmit} disabled={envio.submitDisabled} data-testid="assessment-submit-button">
            {envio.submitting ? (
              <>
                <SpinnerMark size="sm" />
                Enviando...
              </>
            ) : (
              <>
                <Send aria-hidden="true" />
                Enviar
              </>
            )}
          </Button>
        )}
        {envio?.showSubmitUnavailable && (
          <span
            data-testid="assessment-submit-unavailable"
            className="text-sm text-gray-600"
            title="Solo el docente responsable puede enviar este registro"
          >
            Sin autorización para enviar
          </span>
        )}
        {demo && (
          <>
            <Button variant="outline" onClick={demo.onReset}>
              <RotateCcw aria-hidden="true" />
              Reiniciar
            </Button>
            <Button variant="primary" onClick={demo.onViewResults} disabled={progreso.percentage < 100}>
              <BarChart3 aria-hidden="true" />
              Ver Resultados
            </Button>
          </>
        )}
      </div>

      {envio?.faltan != null && (
        <p className="basis-full text-right text-xs text-gray-600" data-testid="registro-tira-faltan">
          {envio.faltan === 1 ? 'Para enviar falta 1 indicador por responder.' : `Para enviar faltan ${envio.faltan} indicadores por responder.`}
        </p>
      )}
    </div>
  );
};

export default RegistroTiraNuevo;
