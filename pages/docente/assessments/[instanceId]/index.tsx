import React from 'react';
import MainLayout from '@/components/layout/MainLayout';
import { ResponsiveFunctionalPageHeader } from '@/components/layout/FunctionalPageHeader';
import {
  ClipboardCheck,
  ArrowLeft,
  Save,
  Send,
  CheckCircle,
  Loader2,
} from 'lucide-react';
import HelpButton from '@/components/tutorials/HelpButton';
import {
  AREA_LABELS,
  ENTITY_LABELS,
  TransformationArea,
} from '@/types/assessment-builder';
import { ModuleCard } from '@/components/assessment';
import { useAssessmentResponseForm } from '@/hooks/useAssessmentResponseForm';

const AssessmentResponseForm: React.FC = () => {
  const assessmentForm = useAssessmentResponseForm();
  const {
    user,
    loading,
    loadError,
    loadedScope,
    submitting,
    avatarUrl,
    instance,
    template,
    modules,
    objectives,
    responses,
    progress,
    expandedModules,
    confirmSubmitOpen,
    setConfirmSubmitOpen,
    leaving,
    draftState,
    saveRefusal,
    scope,
    draftSession,
    saving,
    hasUnsavedChanges,
    fetchAssessment,
    toggleModule,
    handleResponseChange,
    describeRefusal,
    handleManualSave,
    handleBack,
    recoverDraft,
    handleSubmit,
    confirmSubmit,
    handleLogout,
  } = assessmentForm;

  if (loadError) {
    return (
      <div className="max-w-xl mx-auto p-8" role="alert">
        <h1 className="text-xl font-semibold">No pudimos cargar el registro</h1>
        <p className="mt-3">{loadError}</p>
        <p className="mt-2">Para proteger tus respuestas, el formulario estará disponible cuando podamos recuperarlas.</p>
        <button data-testid="retry-assessment-load" className="mt-4 px-4 py-2 bg-brand_primary text-white rounded" onClick={() => void fetchAssessment()}>
          Reintentar carga
        </button>
      </div>
    );
  }

  // Loading state
  if (loading || !user || loadedScope !== scope || !draftSession) {
    return (
      <div className="min-h-screen bg-brand_light flex justify-center items-center">
        <p className="text-xl text-brand_primary">Cargando...</p>
      </div>
    );
  }

  const { isCompleted, canSubmit, gradeLabel, generationLabel, statusLabel, canEdit } = assessmentForm.decide();

  return (
    <MainLayout
      user={user}
      currentPage="assessments"
      pageTitle=""
      breadcrumbs={[]}
      isAdmin={false}
      onLogout={handleLogout}
      avatarUrl={avatarUrl}
    >
      <ResponsiveFunctionalPageHeader
        icon={<ClipboardCheck />}
        title={template?.name || 'Registro'}
        subtitle={AREA_LABELS[template?.area as TransformationArea] || 'Registro'}
      >
        <HelpButton sectionId="proceso-de-cambio" />
      </ResponsiveFunctionalPageHeader>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Back button and actions */}
        <div className="flex items-center justify-between mb-8">
          <button
            type="button"
            onClick={handleBack}
            disabled={leaving}
            data-testid="assessment-back-button"
            className="inline-flex items-center text-sm text-brand_primary/50 hover:text-brand_primary transition-colors disabled:opacity-60"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            {leaving ? 'Guardando y volviendo...' : 'Volver a registros'}
          </button>

          <div className="flex items-center gap-3">
            {saving && (
              <span className="text-sm text-brand_primary/40 flex items-center">
                <Loader2 className="w-4 h-4 animate-spin mr-1" />
                Guardando...
              </span>
            )}
            {!isCompleted && canEdit && (
              <button
                onClick={handleManualSave}
                disabled={saving || submitting || leaving || !hasUnsavedChanges}
                data-testid="assessment-save-button"
                className="inline-flex items-center px-4 py-2 text-sm font-medium border border-brand_primary/15 text-brand_primary/70 rounded-lg hover:bg-brand_primary/[0.03] disabled:opacity-40 transition-colors"
              >
                <Save className="w-4 h-4 mr-1.5" />
                Guardar
              </button>
            )}
            {!isCompleted && canSubmit && (
              <button
                onClick={handleSubmit}
                disabled={submitting || leaving || !draftState.ready || draftState.recovery.length > 0 || progress.percentage < 100}
                data-testid="assessment-submit-button"
                className="inline-flex items-center px-5 py-2 text-sm font-semibold bg-brand_accent text-brand_primary rounded-lg hover:bg-brand_accent_hover disabled:opacity-40 transition-colors shadow-sm"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                    Enviando...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4 mr-1.5" />
                    Enviar
                  </>
                )}
              </button>
            )}
            {!isCompleted && !canSubmit && (
              <span
                data-testid="assessment-submit-unavailable"
                className="text-sm text-brand_primary/50"
                title="Solo el docente responsable puede enviar este registro"
              >
                Sin autorización para enviar
              </span>
            )}
          </div>
        </div>

        {confirmSubmitOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="assessment-submit-confirm-title"
            data-testid="assessment-submit-confirm"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
          >
            <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
              <h2 id="assessment-submit-confirm-title" className="text-lg font-semibold text-brand_primary">
                ¿Enviar el registro?
              </h2>
              <p className="mt-2 text-sm text-brand_primary/70">
                Al enviar, el registro queda completado y no podrás modificar tus respuestas.
                Tus respuestas pendientes se guardarán antes de enviar.
              </p>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(false)}
                  data-testid="assessment-submit-cancel"
                  className="px-4 py-2 text-sm font-medium border border-brand_primary/15 text-brand_primary/70 rounded-lg hover:bg-brand_primary/[0.03]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmSubmit}
                  data-testid="assessment-submit-confirm-button"
                  className="px-5 py-2 text-sm font-semibold bg-brand_accent text-brand_primary rounded-lg hover:bg-brand_accent_hover shadow-sm"
                >
                  Sí, enviar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Context summary: what exactly is being evaluated */}
        <dl
          data-testid="assessment-context-summary"
          className="bg-white rounded-xl border border-brand_primary/[0.08] p-5 mb-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-6 gap-y-4"
        >
          <div>
            <dt className="text-[11px] font-semibold text-brand_primary/45 uppercase tracking-wider">Curso</dt>
            <dd className="text-sm font-medium text-brand_primary mt-0.5" data-testid="assessment-context-course">
              {instance?.courseInfo?.courseName || 'Sin curso asignado'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-brand_primary/45 uppercase tracking-wider">Nivel</dt>
            <dd className="text-sm font-medium text-brand_primary mt-0.5" data-testid="assessment-context-grade">
              {gradeLabel || 'Sin nivel'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-brand_primary/45 uppercase tracking-wider">Año de transformación</dt>
            <dd className="text-sm font-medium text-brand_primary mt-0.5" data-testid="assessment-context-year">
              {instance?.transformationYear ? `Año ${instance.transformationYear}` : 'Sin año'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-brand_primary/45 uppercase tracking-wider">Generación</dt>
            <dd className="text-sm font-medium text-brand_primary mt-0.5" data-testid="assessment-context-generation">
              {generationLabel}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-brand_primary/45 uppercase tracking-wider">Estado</dt>
            <dd className="text-sm font-medium text-brand_primary mt-0.5" data-testid="assessment-context-status">
              {statusLabel}
            </dd>
          </div>
        </dl>
        {draftState.recovery.length > 0 && (
          <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-5" role="alert">
            <h2 className="font-semibold">Encontramos un borrador pendiente en este navegador</h2>
            <p className="mt-2 text-sm">Puedes recuperarlo para continuar. Sus respuestas reemplazarán las correspondientes del formulario; las demás se conservarán. Si otra persona o pestaña actualizó el registro, revisa antes de recuperar.</p>
            {draftState.recovery.map(draft => (
              <button key={draft.key} data-testid="recover-assessment-draft" className="mt-3 mr-3 rounded bg-brand_primary px-4 py-2 text-white"
                onClick={() => recoverDraft(draft.key)}>
                Recuperar borrador ({new Date(draft.savedAt).toLocaleString('es-CL')})
              </button>
            ))}
            <button data-testid="discard-assessment-drafts" className="mt-3 underline" onClick={() => draftSession.discardRecovery()}>
              Descartar borradores y usar las respuestas del servidor
            </button>
          </div>
        )}
        {!isCompleted && draftState.ready && !draftState.recovery.length && (
          <div className="mb-5 text-sm" aria-live="polite" data-testid="assessment-save-status">
            {saving ? 'Guardando respuestas…' : hasUnsavedChanges
              ? 'Cambios pendientes de guardar en el servidor.' : 'Respuestas guardadas en el servidor.'}
            {hasUnsavedChanges && !draftState.storageError && <p>Hay un borrador de tus cambios en este navegador para recuperarlos al volver.</p>}
            {draftState.saveError && <p className="mt-1 text-amber-800">{draftState.saveError}</p>}
            {draftState.saveError && saveRefusal && (
              <ul className="mt-1 list-disc pl-5 text-amber-800" data-testid="assessment-save-refusal">
                {describeRefusal(saveRefusal).map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
            )}
            {draftState.lastSavedAt && <p>Último guardado: {new Date(draftState.lastSavedAt).toLocaleTimeString('es-CL')}</p>}
          </div>
        )}
        {draftState.storageError && (
          <p role="alert" className="mb-5 rounded border border-amber-300 bg-amber-50 p-4 text-sm">
            No pudimos asegurar el respaldo en este navegador. No cierres la página con cambios pendientes; espera la confirmación del guardado en el servidor.
          </p>
        )}

        {/* Progress bar */}
        <div className="bg-white rounded-xl border border-brand_primary/[0.08] p-5 mb-8">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-brand_primary/50 uppercase tracking-wider">Progreso</span>
            <span className="text-sm text-brand_primary/50 font-medium tabular-nums">
              {progress.answered} de {progress.total} indicadores ({progress.percentage}%)
            </span>
          </div>
          <div className="w-full bg-brand_primary/[0.06] rounded-full h-2">
            <div
              className={`h-2 rounded-full transition-all ${
                progress.percentage === 100 ? 'bg-brand_accent' : 'bg-brand_primary'
              }`}
              style={{ width: `${progress.percentage}%` }}
            />
          </div>
          {isCompleted && (
            <div role="status" className="mt-3 text-brand_primary">
              <div className="flex items-center font-semibold">
                <CheckCircle className="w-4 h-4 mr-2 text-brand_accent" />
                <span className="text-sm">Registro completado</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed">
                Los informes individuales y del colegio se generarán una vez que todas las personas responsables hayan completado sus registros y los asesores correspondientes hayan aportado su retroalimentación al proceso.
              </p>
            </div>
          )}
        </div>

        {/* 3-level hierarchy: Objectives → Acciones → Indicators */}
        {objectives.length > 0 ? (
          <div className="space-y-8">
            {objectives.map((objective) => (
              <div key={objective.id} className="space-y-4">
                {/* Objective header */}
                <div className="flex items-center gap-4 px-1">
                  <div className="h-px flex-1 bg-brand_accent/40" />
                  <h3 className="text-xs font-bold text-brand_primary/60 uppercase tracking-[0.15em] whitespace-nowrap">
                    {ENTITY_LABELS.objective}: {objective.name}
                  </h3>
                  <div className="h-px flex-1 bg-brand_accent/40" />
                </div>
                {objective.description && (
                  <p className="text-sm text-brand_primary/45 px-1 leading-relaxed">{objective.description}</p>
                )}

                {/* Acciones within this objective */}
                <div className="space-y-3">
                  {objective.modules.map((module) => (
                    <ModuleCard
                      key={module.id}
                      module={module}
                      responses={responses}
                      expanded={expandedModules.has(module.id)}
                      onToggle={() => toggleModule(module.id)}
                      onResponseChange={handleResponseChange}
                      canEdit={canEdit}
                    />
                  ))}
                  {objective.modules.length === 0 && (
                    <p className="text-sm text-brand_primary/30 italic px-2">
                      Sin {ENTITY_LABELS.modules.toLowerCase()} en este {ENTITY_LABELS.objective.toLowerCase()}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Flat modules fallback (backward compat) */
          <div className="space-y-4">
            {modules.map((module) => (
              <ModuleCard
                key={module.id}
                module={module}
                responses={responses}
                expanded={expandedModules.has(module.id)}
                onToggle={() => toggleModule(module.id)}
                onResponseChange={handleResponseChange}
                canEdit={canEdit}
              />
            ))}
          </div>
        )}
      </div>
    </MainLayout>
  );
};

export default AssessmentResponseForm;
