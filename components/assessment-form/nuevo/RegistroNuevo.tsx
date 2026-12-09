import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Eye, Lock } from 'lucide-react';
import HelpButton from '@/components/tutorials/HelpButton';
import { ENTITY_LABELS, GenerationType } from '@/types/assessment-builder';
import { Badge, Button, ConfirmDialog, Dialog, Notice, PageHeader } from '@/components/ui/kit';
import PracticaNuevo from './PracticaNuevo';
import RegistroIndiceNuevo from './RegistroIndiceNuevo';
import RegistroTiraNuevo from './RegistroTiraNuevo';
import type { RegistroNuevoModelo } from './registroNuevoModelo';

/**
 * The registro in the new look (redesign, release GC2), for the docente registro and the demo registro.
 * It draws only what its model gives it (`registroNuevoModelo.ts`): no data call, no timer, no condition
 * of its own beyond the approved list. The strip stays in view; the index sits beside the body on a
 * desktop; the body holds the header, the context, the notices and the prácticas by process.
 */

const LEAVE_WITH_UNSAVED_MESSAGE =
  'Tienes respuestas sin guardar en el servidor. Salir puede requerir recuperar el borrador de este navegador. ¿Deseas salir de todos modos?';

const CELL_TERM = 'font-mont text-[0.625rem] font-medium uppercase tracking-[0.2em] text-gray-600';
const CELL_VALUE = 'm-0 text-sm font-semibold text-brand_primary';

const RegistroNuevo: React.FC<{ modelo: RegistroNuevoModelo }> = ({ modelo }) => {
  const {
    encabezado, objectives, modules, responses, expandedModules, toggleModule, onResponseChange, canEdit,
    guardado, envio, contexto, borrador, salida, demo,
  } = modelo;

  const practica = (module: (typeof modules)[number]) => (
    <PracticaNuevo
      key={module.id}
      module={module}
      responses={responses}
      expanded={expandedModules.has(module.id)}
      onToggle={() => toggleModule(module.id)}
      onResponseChange={onResponseChange}
      canEdit={canEdit}
    />
  );

  return (
    <div data-testid="registro-nuevo">
      <RegistroTiraNuevo modelo={modelo} />

      <div className="mx-auto grid max-w-[1240px] items-start gap-7 px-4 pb-10 pt-[22px] sm:px-6 lg:grid-cols-[250px_minmax(0,1fr)] lg:px-7">
        <RegistroIndiceNuevo
          objectives={objectives}
          modules={modules}
          responses={responses}
          expandedModules={expandedModules}
          toggleModule={toggleModule}
        />

        <div className="grid min-w-0 gap-5">
          {guardado?.showSaveStatus && guardado.saveError && (
            <Notice tone="error" data-testid="registro-nuevo-guardado-fallo">
              <p>{guardado.saveError}</p>
              {guardado.saveRefusal && (
                <ul className="mt-1 list-disc pl-5" data-testid="assessment-save-refusal">
                  {guardado.describeRefusal(guardado.saveRefusal).map((reason) => <li key={reason}>{reason}</li>)}
                </ul>
              )}
              {guardado.hasUnsavedChanges && !guardado.storageError && (
                <p className="mt-1">Hay un borrador de tus cambios en este navegador para recuperarlos al volver.</p>
              )}
            </Notice>
          )}

          <div className="grid gap-3">
            {salida && (
              <div>
                <Button variant="outline" size="sm" onClick={salida.onBack} disabled={salida.leaving} data-testid="assessment-back-button">
                  <ArrowLeft aria-hidden="true" />
                  {salida.leaving ? 'Guardando y volviendo...' : 'Volver a registros'}
                </Button>
              </div>
            )}
            {demo && (
              <div>
                <Link
                  href="/demo/assessments"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand_primary underline-offset-4 hover:underline"
                >
                  <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                  Volver a Demos
                </Link>
              </div>
            )}
            <PageHeader
              eyebrow={encabezado.eyebrow}
              title={encabezado.titulo}
              actions={encabezado.conAyuda ? <HelpButton sectionId="proceso-de-cambio" /> : undefined}
            />
          </div>

          {demo && (
            <>
              <Notice tone="warning" icon={<Eye />}>
                MODO DEMO — Las respuestas no se guardan. Este es un entorno de práctica.
              </Notice>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <label htmlFor="demo-year" className="text-sm font-medium text-gray-600">
                    Año:
                  </label>
                  <select
                    id="demo-year"
                    value={demo.year}
                    onChange={(e) => demo.onYearChange(parseInt(e.target.value, 10))}
                    className="min-h-[36px] rounded border border-brand_primary/25 bg-white px-3 text-sm text-brand_primary focus:border-brand_primary focus:outline-none focus:ring-2 focus:ring-brand_accent/50"
                  >
                    {[1, 2, 3, 4, 5].map((y) => (
                      <option key={y} value={y}>Año {y}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-1 rounded-full bg-gray-100 p-0.5">
                  {(['GT', 'GI'] as GenerationType[]).map((generation) => (
                    <button
                      key={generation}
                      type="button"
                      onClick={() => demo.onGenerationChange(generation)}
                      className={`rounded-full px-3.5 py-1.5 font-mont text-[0.6875rem] font-bold tracking-[0.14em] transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent ${
                        demo.generationType === generation ? 'bg-brand_primary text-white' : 'text-gray-600 hover:text-brand_primary'
                      }`}
                    >
                      {generation}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {contexto && (
            <dl
              data-testid="assessment-context-summary"
              className="m-0 grid grid-cols-2 overflow-hidden rounded-lg border border-brand_primary/[0.12] bg-white sm:grid-cols-3 lg:grid-cols-5"
            >
              {([
                ['Curso', contexto.curso, 'assessment-context-course'],
                ['Nivel', contexto.nivel, 'assessment-context-grade'],
                ['Año de transformación', contexto.anio, 'assessment-context-year'],
                ['Generación', contexto.generacion, 'assessment-context-generation'],
              ] as const).map(([term, value, testId]) => (
                <div key={testId} className="grid content-start gap-[3px] border-b border-r border-brand_primary/[0.08] px-4 py-3">
                  <dt className={CELL_TERM}>{term}</dt>
                  <dd className={CELL_VALUE} data-testid={testId}>{value}</dd>
                </div>
              ))}
              <div className="grid content-start gap-[3px] border-b border-r border-brand_primary/[0.08] px-4 py-3">
                <dt className={CELL_TERM}>Estado</dt>
                <dd className={CELL_VALUE} data-testid="assessment-context-status">
                  <Badge>{contexto.estado}</Badge>
                </dd>
              </div>
            </dl>
          )}

          {envio?.isCompleted && (
            <Notice tone="success" role="status" title="Registro completado" data-testid="registro-nuevo-completado">
              <p className="mt-1">
                Los informes individuales y del colegio se generarán una vez que todas las personas responsables hayan completado sus registros y los asesores correspondientes hayan aportado su retroalimentación al proceso.
              </p>
            </Notice>
          )}

          {borrador?.show && (
            <Notice tone="warning" role="alert" title="Encontramos un borrador pendiente en este navegador" data-testid="registro-nuevo-borrador">
              <p className="mt-1">Puedes recuperarlo para continuar. Sus respuestas reemplazarán las correspondientes del formulario; las demás se conservarán. Si otra persona o pestaña actualizó el registro, revisa antes de recuperar.</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 [&>button]:whitespace-normal">
                {borrador.recovery.map((draft) => (
                  <Button key={draft.key} size="sm" data-testid="recover-assessment-draft" onClick={() => borrador.onRecover(draft.key)}>
                    Recuperar borrador ({new Date(draft.savedAt).toLocaleString('es-CL')})
                  </Button>
                ))}
                <button
                  type="button"
                  data-testid="discard-assessment-drafts"
                  className="text-sm font-semibold text-brand_primary underline underline-offset-4"
                  onClick={borrador.onDiscard}
                >
                  Descartar borradores y usar las respuestas del servidor
                </button>
              </div>
            </Notice>
          )}

          {guardado?.storageError && (
            <Notice tone="warning" role="alert" data-testid="registro-nuevo-respaldo">
              No pudimos asegurar el respaldo en este navegador. No cierres la página con cambios pendientes; espera la confirmación del guardado en el servidor.
            </Notice>
          )}

          {envio?.soloLectura && (
            <Notice tone="neutral" icon={<Lock />} data-testid="registro-nuevo-solo-lectura">
              {envio.soloLectura === 'archivado'
                ? 'Este registro está archivado: puedes ver las respuestas, pero no modificarlas.'
                : 'Solo lectura: puedes ver las respuestas, pero no modificarlas.'}
            </Notice>
          )}

          {objectives.length > 0 ? (
            <div className="grid gap-8">
              {objectives.map((objective) => (
                <section key={objective.id} className="grid gap-3">
                  <div className="mt-2.5 flex items-center gap-3.5 text-center">
                    <span aria-hidden="true" className="h-px flex-1 bg-brand_accent_hover" />
                    <h2 className="font-mont text-[0.8125rem] font-extrabold uppercase tracking-[0.12em] text-brand_primary">
                      {ENTITY_LABELS.objective}: {objective.name}
                    </h2>
                    <span aria-hidden="true" className="h-px flex-1 bg-brand_accent_hover" />
                  </div>
                  {objective.description && <p className="text-center text-sm text-gray-600">{objective.description}</p>}
                  {objective.modules.map(practica)}
                  {objective.modules.length === 0 && (
                    <p className="text-center text-sm italic text-gray-600">
                      Sin {ENTITY_LABELS.modules.toLowerCase()} en este {ENTITY_LABELS.objective.toLowerCase()}
                    </p>
                  )}
                </section>
              ))}
            </div>
          ) : (
            <div className="grid gap-3">{modules.map(practica)}</div>
          )}
        </div>
      </div>

      {envio && (
        <Dialog
          open={envio.confirmOpen}
          onClose={envio.onCancelConfirm}
          title={<span id="assessment-submit-confirm-title">¿Enviar el registro?</span>}
          data-testid="assessment-submit-confirm"
          footer={
            <>
              <Button variant="outline" onClick={envio.onCancelConfirm} data-testid="assessment-submit-cancel">
                Cancelar
              </Button>
              <Button variant="confirm" onClick={envio.onConfirm} data-testid="assessment-submit-confirm-button">
                Sí, enviar
              </Button>
            </>
          }
        >
          <p>
            Al enviar, el registro queda completado y no podrás modificar tus respuestas.
            Tus respuestas pendientes se guardarán antes de enviar.
          </p>
        </Dialog>
      )}

      {salida?.pregunta && (
        <ConfirmDialog
          open={salida.pregunta.url != null}
          title={LEAVE_WITH_UNSAVED_MESSAGE}
          confirmLabel="Aceptar"
          cancelLabel="Cancelar"
          onConfirm={salida.pregunta.salir}
          onCancel={salida.pregunta.quedarse}
          data-testid="assessment-leave-confirm"
        />
      )}
    </div>
  );
};

export default RegistroNuevo;
