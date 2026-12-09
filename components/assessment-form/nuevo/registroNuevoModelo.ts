import { AREA_LABELS, GenerationType, TransformationArea } from '@/types/assessment-builder';
import type { ModuleData, ObjectiveData, ResponseData } from '@/components/assessment';
import type { DraftState } from '@/lib/services/assessment-builder/responseDraft';
import type {
  AssessmentResponseFormDecisions,
  AssessmentResponseFormState,
} from '@/hooks/useAssessmentResponseForm';

/**
 * What the new registro view draws (redesign, release GC2), and the two pure adapters that fill it: one
 * from the docente registro's hook (`modeloDesdeFormulario`), one from the demo registro's page state
 * (`modeloDemo`). The view decides nothing of its own: every condition below is today's expression or one
 * of the approved changes (C2, C3, C4), worked out here from the hook's values and its `decide()`.
 *
 * What the demo does not have is an ABSENT group (`guardado`, `envio`, `contexto`, `borrador`, `salida`),
 * never a made-up value: the view draws a group only when it is there.
 */

export type CambioRespuesta = (
  indicatorId: string,
  field: keyof ResponseData,
  value: ResponseData[keyof ResponseData]
) => void;

export interface RegistroNuevoModelo {
  encabezado: {
    eyebrow: string;
    titulo: string;
    /** Today's `HelpButton sectionId="proceso-de-cambio"` beside the title (the docente registro only). */
    conAyuda: boolean;
  };
  progreso: { total: number; answered: number; percentage: number };
  objectives: ObjectiveData[];
  modules: ModuleData[];
  responses: Record<string, ResponseData>;
  expandedModules: Set<string>;
  toggleModule: (moduleId: string) => void;
  onResponseChange: CambioRespuesta;
  canEdit: boolean | undefined;

  /** The save status, its failures and the browser backup (A6, A7). */
  guardado?: {
    showSaveStatus: boolean;
    saving: boolean;
    hasUnsavedChanges: boolean;
    lastSavedAt: DraftState['lastSavedAt'];
    saveError: DraftState['saveError'];
    storageError: boolean;
    saveRefusal: string[] | null;
    describeRefusal: (reasons: string[]) => string[];
  };
  /** Saving by hand, sending, completed and read-only states (A3, A8, A15, A17, C2, C3, C4). */
  envio?: {
    isCompleted: boolean;
    saving: boolean;
    showSaveButton: boolean | undefined;
    saveDisabled: boolean;
    onSave: () => void;
    showSubmitButton: boolean;
    submitDisabled: boolean;
    submitting: boolean;
    onSubmit: () => void;
    /** «Sin autorización para enviar»: today's condition, and not for an archived registro (C4). */
    showSubmitUnavailable: boolean;
    confirmOpen: boolean;
    onConfirm: () => void;
    onCancelConfirm: () => void;
    /** C2: how many indicators are still missing before sending, or null when the line is not shown. */
    faltan: number | null;
    /** C3: the read-only line, or null. */
    soloLectura: 'lectura' | 'archivado' | null;
  };
  /** The five cells of what is being evaluated (A4). */
  contexto?: {
    curso: string;
    nivel: string;
    anio: string;
    generacion: string;
    estado: string;
  };
  /** A draft found in this browser (A5). */
  borrador?: {
    show: boolean;
    recovery: DraftState['recovery'];
    onRecover: (key: string) => void;
    onDiscard: () => void;
  };
  /** «Volver a registros» (A3), and the question asked before leaving with unsaved answers (C5). */
  salida?: {
    leaving: boolean;
    onBack: () => void;
    /** C5's pop-up: open while `url` holds the stopped address. */
    pregunta?: { url: string | null; quedarse: () => void; salir: () => void };
  };
  /** The demo registro's own pieces, with today's texts and conditions. */
  demo?: {
    year: number;
    onYearChange: (year: number) => void;
    generationType: GenerationType;
    onGenerationChange: (generation: GenerationType) => void;
    onReset: () => void;
    onViewResults: () => void;
  };
}

type Formulario = AssessmentResponseFormState & AssessmentResponseFormDecisions;

/** The docente registro: everything from the hook's return and its `decide()`. */
export function modeloDesdeFormulario(
  form: AssessmentResponseFormState,
  decisions: AssessmentResponseFormDecisions
): RegistroNuevoModelo {
  const f: Formulario = { ...form, ...decisions };
  const archived = f.instance?.status === 'archived';
  const missing = f.progress.total - f.progress.answered;
  return {
    encabezado: {
      eyebrow: AREA_LABELS[f.template?.area as TransformationArea] || 'Registro',
      titulo: f.template?.name || 'Registro',
      conAyuda: true,
    },
    progreso: f.progress,
    objectives: f.objectives,
    modules: f.modules,
    responses: f.responses,
    expandedModules: f.expandedModules,
    toggleModule: f.toggleModule,
    onResponseChange: f.handleResponseChange,
    canEdit: f.canEdit,
    guardado: {
      showSaveStatus: f.showSaveStatus,
      saving: f.saving,
      hasUnsavedChanges: f.hasUnsavedChanges,
      lastSavedAt: f.draftState.lastSavedAt,
      saveError: f.draftState.saveError,
      storageError: f.draftState.storageError,
      saveRefusal: f.saveRefusal,
      describeRefusal: f.describeRefusal,
    },
    envio: {
      isCompleted: f.isCompleted,
      saving: f.saving,
      showSaveButton: f.showSaveButton,
      saveDisabled: f.saveDisabled,
      onSave: f.handleManualSave,
      showSubmitButton: f.showSubmitButton,
      submitDisabled: f.submitDisabled,
      submitting: f.submitting,
      onSubmit: f.handleSubmit,
      showSubmitUnavailable: f.showSubmitUnavailable && !archived,
      confirmOpen: f.confirmSubmitOpen,
      onConfirm: f.confirmSubmit,
      onCancelConfirm: f.cancelSubmitConfirm,
      faltan: f.showSubmitButton && f.progress.percentage < 100 && !f.showRecovery && missing >= 1 ? missing : null,
      soloLectura: archived ? 'archivado' : !f.isCompleted && !f.assignee?.canEdit ? 'lectura' : null,
    },
    contexto: {
      curso: f.instance?.courseInfo?.courseName || 'Sin curso asignado',
      nivel: f.gradeLabel || 'Sin nivel',
      anio: f.instance?.transformationYear ? `Año ${f.instance.transformationYear}` : 'Sin año',
      generacion: f.generationLabel,
      estado: f.statusLabel,
    },
    borrador: {
      show: f.showRecovery,
      recovery: f.draftState.recovery,
      onRecover: f.recoverDraft,
      onDiscard: f.discardRecoveryDrafts,
    },
    salida: {
      leaving: f.leaving,
      onBack: f.handleBack,
      pregunta: { url: f.leaveUrl, quedarse: f.stayAfterLeaveQuestion, salir: f.leaveAfterLeaveQuestion },
    },
  };
}

/** The demo registro: its page state; no saving, sending, context, draft or leaving. */
export function modeloDemo(page: {
  template: { name?: string; area?: string } | null;
  progress: { total: number; answered: number; percentage: number };
  objectives: ObjectiveData[];
  modules: ModuleData[];
  responses: Record<string, ResponseData>;
  expandedModules: Set<string>;
  toggleModule: (moduleId: string) => void;
  handleResponseChange: CambioRespuesta;
  year: number;
  setYear: (year: number) => void;
  generationType: GenerationType;
  setGenerationType: (generation: GenerationType) => void;
  handleReset: () => void;
  handleViewResults: () => void;
}): RegistroNuevoModelo {
  return {
    encabezado: {
      eyebrow: AREA_LABELS[page.template?.area as TransformationArea] || 'Evaluación',
      titulo: page.template?.name || 'Evaluación Demo',
      conAyuda: false,
    },
    progreso: page.progress,
    objectives: page.objectives,
    modules: page.modules,
    responses: page.responses,
    expandedModules: page.expandedModules,
    toggleModule: page.toggleModule,
    onResponseChange: page.handleResponseChange,
    canEdit: true,
    demo: {
      year: page.year,
      onYearChange: page.setYear,
      generationType: page.generationType,
      onGenerationChange: page.setGenerationType,
      onReset: page.handleReset,
      onViewResults: page.handleViewResults,
    },
  };
}
