import React from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle,
  Edit2,
  HelpCircle,
  MapIcon,
  RefreshCw,
  UserCog,
  UserPlus,
} from 'lucide-react';
import { Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Notice, PageHeader, Select, Spinner } from '@/components/ui/kit';
import { cx } from '@/components/ui/kit/cx';
import CompletionStatusBadge from '@/components/school/CompletionStatusBadge';
import AvisoCerrable from '@/components/gestor-nuevo/AvisoCerrable';
import { GRADE_LEVEL_LABELS } from '@/types/assessment-builder';
import type { ContextGeneralQuestion, ContextGeneralResponse, GradeLevel, SchoolTransversalContext } from '@/types/assessment-builder';
import AsignarDocenteDialogoNuevo from './AsignarDocenteDialogoNuevo';
import CambiarDocenteDialogoNuevo from './CambiarDocenteDialogoNuevo';
import {
  ETIQUETA,
  ICONO_RESPUESTA,
  PAGINA,
  type DerivadosContexto,
  type DocenteOpcion,
  type EstadoCompletitud,
  type EstadoContexto,
} from './contextoNuevo';

/**
 * «Contexto Transversal» in the new look (redesign, Gestor de Cambio, release GC3), drawn only for an account
 * that chose it. It draws the page's own state, in the page's own order and on the page's own conditions, and
 * calls the page's own handlers; it fetches nothing. The three school pieces that read their own data (the
 * vías and the two histories) are NOT drawn here: the page keeps them mounted across a change of look and
 * this view only lends the places where they sit (`viaPlace`, `contextHistoryPlace`,
 * `responsesHistoryPlace`, see `components/sessions/admin-nuevo/keptNode.tsx`).
 */
export interface ContextoTransversalNuevoProps {
  estado: EstadoContexto;
  // Who is looking
  isAdminViewer: boolean;
  isReadOnlyViewer: boolean;
  canSelectSchool: boolean;
  canReplaceDocente: boolean;
  // The picker
  loadingSchools: boolean;
  schools: any[];
  onSelectSchool: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  // The school
  schoolId: number | null;
  schoolName: string;
  context: SchoolTransversalContext | null;
  courseStructure: any[];
  allQuestions: ContextGeneralQuestion[];
  customResponses: ContextGeneralResponse[];
  completionStatus: EstadoCompletitud;
  derivados: DerivadosContexto | null;
  widgetIcons: Record<string, React.FC<{ className?: string }>>;
  // Notices
  assignmentNotice: { courseName: string; message: string; warnings: string[] } | null;
  dismissAssignmentNotice: () => void;
  replacementNotice: { courseName: string; message: string } | null;
  dismissReplacementNotice: () => void;
  // Course actions
  resendingCourses: Record<string, boolean>;
  openAssignModal: (course: any) => void;
  openReplaceModal: (course: any) => void;
  resendRegistros: (courseId: string, docenteId: string) => void;
  onBackToSchoolSelection: () => void;
  // The places of the kept pieces
  viaPlace: (place: HTMLElement | null) => void;
  contextHistoryPlace: (place: HTMLElement | null) => void;
  responsesHistoryPlace: (place: HTMLElement | null) => void;
  // «Asignar Docente»
  assignModalOpen: boolean;
  selectedCourse: any;
  loadingDocentes: boolean;
  availableDocentes: DocenteOpcion[];
  selectedDocente: string;
  setSelectedDocente: (value: string) => void;
  assignError: string | null;
  assignErrorWarnings: string[];
  assigning: boolean;
  closeAssignModal: () => void;
  handleAssignDocente: () => void;
  // «Cambiar Docente»
  replaceModalOpen: boolean;
  replaceCourse: any;
  currentDocenteOf: (course: any) => any;
  loadingReplaceCandidates: boolean;
  replaceCandidates: DocenteOpcion[];
  selectedReplacement: string;
  setSelectedReplacement: (value: string) => void;
  setReplaceReason: (value: string) => void;
  replaceError: { code: string | null; message: string } | null;
  replaceReasonAsked: boolean;
  replaceReason: string;
  replacing: boolean;
  closeReplaceModal: () => void;
  handleReplaceDocente: () => void;
  docenteRoleLabel: (role: any) => string;
  /**
   * «Diseño 2027» (release 1), only for a switched-on school: the year row drawn under the header, whether
   * the 2026 content is hidden (it stays mounted), and the 2027 panel. Absent, the view is drawn as before.
   * Hidden, the 2026 content carries the `hidden` attribute and `display: none` in its style attribute, so no
   * class can show it. `ids2026` are the kit's ids of the «2026» tab and of the panel it controls.
   */
  ano2027?: {
    pestanas: React.ReactNode;
    ocultar2026: boolean;
    panel: React.ReactNode;
    ids2026?: { tab: string; panel: string };
  };
}

/** A place lent to a kept piece: an element of its own, with no children and no box. */
function Lugar({ placeRef }: { placeRef: (place: HTMLElement | null) => void }) {
  return <div ref={placeRef} style={{ display: 'contents' }} />;
}

/** One answer card: the icon, the question, what is shown. */
function Respuesta({
  icon: Icon,
  question,
  children,
}: {
  icon: React.FC<{ className?: string }>;
  question: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardBody className="flex items-start gap-4">
        <div className={ICONO_RESPUESTA}>
          <Icon className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className={cx(ETIQUETA, 'mb-1')}>{question}</h3>
          {children}
        </div>
      </CardBody>
    </Card>
  );
}

const CIFRA = 'text-2xl font-extrabold text-brand_primary';
const NOTA = 'mt-1 text-sm text-gray-600';

export default function ContextoTransversalNuevo(props: ContextoTransversalNuevoProps) {
  const {
    estado,
    isAdminViewer,
    isReadOnlyViewer,
    canSelectSchool,
    canReplaceDocente,
    loadingSchools,
    schools,
    onSelectSchool,
    schoolId,
    schoolName,
    context,
    courseStructure,
    allQuestions,
    customResponses,
    completionStatus,
    derivados,
    widgetIcons,
    assignmentNotice,
    dismissAssignmentNotice,
    replacementNotice,
    dismissReplacementNotice,
    resendingCourses,
    openAssignModal,
    openReplaceModal,
    resendRegistros,
    onBackToSchoolSelection,
    viaPlace,
    contextHistoryPlace,
    responsesHistoryPlace,
  } = props;

  // CT-1: today's loading return (no words of its own; the kit's spinner speaks «Cargando…»).
  if (estado === 'cargando') {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="md" />
      </div>
    );
  }

  // CT-2: access denied.
  if (estado === 'denegado') {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center px-4">
        <div className="grid justify-items-center gap-4 p-8 text-center" data-testid="access-denied">
          <h1 className="font-mont text-[1.625rem] font-extrabold text-brand_primary">
            Acceso Denegado
          </h1>
          <p className="text-gray-700">
            Solo directivos, consultores y administradores pueden acceder al contexto transversal.
          </p>
          <Button variant="default" href="/dashboard">
            Ir al Panel
          </Button>
        </div>
      </div>
    );
  }

  // CT-3: the school picker (admin and consultor).
  if (estado === 'selector') {
    return (
      <div className={cx(PAGINA, 'max-w-3xl')}>
        <PageHeader icon={<Building2 />} title="Contexto Transversal" description="Selecciona una escuela" />
        <Card>
          <CardBody className="grid justify-items-center gap-2 text-center">
            <Building2 className="h-12 w-12 text-brand_primary/30" />
            <h3 className="font-mont text-[0.8125rem] font-bold uppercase tracking-[0.1em] text-brand_primary">
              Selecciona una escuela
            </h3>
            <p className="mb-4 text-sm text-gray-600" data-testid="school-picker-hint">
              {isAdminViewer
                ? 'Como administrador, selecciona una escuela para ver su contexto transversal.'
                : 'Como consultor, selecciona una escuela para consultar su contexto transversal en modo solo lectura.'}
            </p>

            {loadingSchools ? (
              <div className="flex items-center justify-center">
                <Spinner size="sm" />
              </div>
            ) : schools.length > 0 ? (
              <div className="w-full max-w-xs">
                <Select onChange={onSelectSchool} defaultValue="">
                  <option value="" disabled>-- Seleccionar escuela --</option>
                  {schools.map((school) => (
                    <option key={school.id} value={school.id}>
                      {school.name}
                    </option>
                  ))}
                </Select>
              </div>
            ) : (
              <p className="text-sm text-gray-600">No hay escuelas disponibles</p>
            )}
          </CardBody>
        </Card>
      </div>
    );
  }

  const { coursesByGrade, hasCompleteContext, sortedGradeLevels } = derivados ?? {
    coursesByGrade: {},
    hasCompleteContext: false,
    sortedGradeLevels: [],
  };
  const editHref = `/school/transversal-context/edit${schoolId ? `?school_id=${schoolId}` : ''}`;
  const { ano2027 } = props;

  const contenido2026 = (
    <>
      {canSelectSchool && (
        <div>
          <Button variant="quiet" size="sm" onClick={onBackToSchoolSelection}>
            <ArrowLeft className="h-4 w-4" />
            Volver a Selección de Escuelas
          </Button>
        </div>
      )}

      {/* CT-4 */}
      {isReadOnlyViewer && (
        <Notice tone="neutral" role="status" data-testid="consultor-read-only-notice">
          <p className="font-semibold">Vista de solo lectura</p>
          <p className="mt-1">
            Como consultor puede consultar el contexto transversal de cualquier escuela registrada,
            pero no puede editarlo ni asignar o cambiar docentes.
          </p>
        </Notice>
      )}

      {/* CT-5 */}
      <Card leading={Boolean(hasCompleteContext)}>
        <CardBody className="flex flex-wrap items-center gap-3">
          {hasCompleteContext ? (
            <>
              <CheckCircle className="h-6 w-6 flex-none text-brand_primary" />
              <div className="min-w-0">
                <p className="font-semibold text-brand_primary">Contexto Estructural</p>
                <p className="text-sm text-gray-600">
                  Última actualización: {new Date(context.updated_at).toLocaleDateString('es-CL')}
                </p>
              </div>
            </>
          ) : (
            <>
              <AlertCircle className="h-6 w-6 flex-none text-brand_primary/70" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-brand_primary">Cuestionario pendiente</p>
                <p className="text-sm text-gray-600">
                  {isReadOnlyViewer
                    ? 'El equipo directivo de esta escuela aún no ha completado el cuestionario transversal'
                    : isAdminViewer
                      ? 'El equipo directivo debe completar el cuestionario transversal; como administrador también puede completarlo'
                      : 'Complete el cuestionario transversal para configurar su escuela'}
                </p>
              </div>
            </>
          )}
          {!isReadOnlyViewer && (
            <Button variant="default" size="sm" href={editHref} className="ml-auto">
              <Edit2 className="h-4 w-4" />
              {hasCompleteContext ? 'Editar' : 'Completar'}
            </Button>
          )}
        </CardBody>
      </Card>

      {/* CT-6 */}
      {schoolId && Object.keys(completionStatus).length > 0 && (
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <p className={ETIQUETA}>Contexto Estructural</p>
            <CompletionStatusBadge
              isCompleted={completionStatus.transversal_context?.is_completed ?? false}
              completedByName={completionStatus.transversal_context?.completed_by_name ?? undefined}
              completedAt={completionStatus.transversal_context?.completed_at ?? undefined}
              lastUpdatedByName={completionStatus.transversal_context?.last_updated_by_name ?? undefined}
              lastUpdatedAt={completionStatus.transversal_context?.last_updated_at ?? undefined}
            />
          </div>
          <div className="flex items-center gap-2">
            <p className={ETIQUETA}>Preguntas de Contexto</p>
            <CompletionStatusBadge
              isCompleted={completionStatus.context_responses?.is_completed ?? false}
              completedByName={completionStatus.context_responses?.completed_by_name ?? undefined}
              completedAt={completionStatus.context_responses?.completed_at ?? undefined}
              lastUpdatedByName={completionStatus.context_responses?.last_updated_by_name ?? undefined}
              lastUpdatedAt={completionStatus.context_responses?.last_updated_at ?? undefined}
            />
          </div>
        </div>
      )}

      {context && (
        <div>
          <Button variant="primary" href={`/school/migration-plan${schoolId ? `?school_id=${schoolId}` : ''}`}>
            <MapIcon className="h-4 w-4" />
            Ver Plan de Migración
          </Button>
        </div>
      )}

      {/* CT-7: the answers, by today's widget kinds and conditions */}
      {context && (
        <div className="grid gap-4">
          {allQuestions.map(q => {
            const widgetType = q.widget_type || 'generic';
            const IconComponent = widgetIcons[widgetType] || HelpCircle;

            if (widgetType === 'total_students') {
              return (
                <Respuesta key={q.id} icon={IconComponent} question={q.question_text}>
                  <p className={CIFRA}>
                    {context.total_students?.toLocaleString('es-CL') || 'No especificado'}
                  </p>
                </Respuesta>
              );
            }

            if (widgetType === 'grade_levels') {
              return (
                <Respuesta key={q.id} icon={IconComponent} question={<>{q.question_text} ({sortedGradeLevels.length} seleccionados)</>}>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {sortedGradeLevels.map(level => (
                      <span key={level} className="rounded bg-brand_accent/20 px-3 py-1.5 text-sm font-semibold text-brand_primary">
                        {GRADE_LEVEL_LABELS[level as GradeLevel] || level}
                      </span>
                    ))}
                    {sortedGradeLevels.length === 0 && (
                      <span className="text-gray-600">No hay niveles seleccionados</span>
                    )}
                  </div>
                </Respuesta>
              );
            }

            if (widgetType === 'courses_per_level') {
              if (!context.courses_per_level || Object.keys(context.courses_per_level).length === 0) {
                return null;
              }
              return (
                <Respuesta key={q.id} icon={IconComponent} question={q.question_text}>
                  <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
                    {sortedGradeLevels.map(level => {
                      const count = context.courses_per_level?.[level as GradeLevel] || 1;
                      return (
                        <div key={level} className="flex items-center justify-between gap-2 rounded border border-brand_primary/[0.12] p-2">
                          <span className="text-sm text-brand_primary">
                            {GRADE_LEVEL_LABELS[level as GradeLevel] || level}
                          </span>
                          <span className="rounded bg-brand_accent/30 px-2 py-0.5 text-sm font-bold text-brand_primary">
                            {count}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </Respuesta>
              );
            }

            if (widgetType === 'implementation_year') {
              return (
                <Respuesta key={q.id} icon={IconComponent} question={q.question_text}>
                  <p className={CIFRA}>
                    Año {context.implementation_year_2026 || 'No especificado'}
                  </p>
                  <p className={NOTA}>
                    {context.implementation_year_2026 === 1 && 'Incipiente - Primer año de transformación'}
                    {context.implementation_year_2026 === 2 && 'En Desarrollo - Segundo año de transformación'}
                    {context.implementation_year_2026 === 3 && 'Avanzado - Tercer año de transformación'}
                    {context.implementation_year_2026 === 4 && 'Consolidando - Cuarto año de transformación'}
                    {context.implementation_year_2026 === 5 && 'Consolidado - Quinto año de transformación'}
                  </p>
                </Respuesta>
              );
            }

            if (widgetType === 'period_system') {
              return (
                <Respuesta key={q.id} icon={IconComponent} question={q.question_text}>
                  <p className={cx(CIFRA, 'capitalize')}>
                    {context.period_system || 'No especificado'}
                  </p>
                  <p className={NOTA}>
                    {context.period_system === 'semestral' && '2 períodos por año académico'}
                    {context.period_system === 'trimestral' && '3 períodos por año académico'}
                  </p>
                </Respuesta>
              );
            }

            if (widgetType === 'programa_inicia') {
              return (
                <Respuesta key={q.id} icon={IconComponent} question={q.question_text}>
                  <p className={CIFRA}>
                    {context.programa_inicia_completed ? 'Sí' : 'No'}
                  </p>
                  {context.programa_inicia_completed && context.programa_inicia_hours && (
                    <p className={NOTA}>
                      {context.programa_inicia_hours} horas/año
                    </p>
                  )}
                </Respuesta>
              );
            }

            if (widgetType === 'generic') {
              // Custom responses are restricted: never rendered read-only.
              if (isReadOnlyViewer) return null;
              const resp = customResponses.find(r => r.question_id === q.id);
              const value = resp?.response;
              return (
                <Respuesta key={q.id} icon={IconComponent} question={q.question_text}>
                  <p className="text-base font-semibold text-brand_primary">
                    {value === undefined || value === null || value === ''
                      ? <span className="font-normal text-gray-600">Sin respuesta</span>
                      : q.question_type === 'boolean'
                        ? (value === true ? 'Sí' : 'No')
                        : q.question_type === 'multiselect' && Array.isArray(value)
                          ? (value as string[]).join(', ')
                          : String(value)
                    }
                  </p>
                </Respuesta>
              );
            }

            return null;
          })}
        </div>
      )}

      {/* CT-8 */}
      {assignmentNotice && (
        <AvisoCerrable
          tone="warning"
          data-testid="assign-docente-warnings"
          cerrarTestId="assign-docente-warnings-dismiss"
          onCerrar={dismissAssignmentNotice}
        >
          <p className="font-semibold">
            Docente asignado con advertencias: {assignmentNotice.courseName}
          </p>
          <p className="mt-1">{assignmentNotice.message}</p>
          <ul className="ml-5 mt-2 list-disc">
            {assignmentNotice.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </AvisoCerrable>
      )}

      {replacementNotice && (
        <AvisoCerrable
          tone="success"
          data-testid="replace-docente-success"
          cerrarTestId="replace-docente-success-dismiss"
          onCerrar={dismissReplacementNotice}
        >
          <p className="font-semibold">Docente cambiado: {replacementNotice.courseName}</p>
          <p className="mt-1">{replacementNotice.message}</p>
        </AvisoCerrable>
      )}

      {/* CT-9 */}
      {courseStructure.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader>
            <div className="grid gap-1">
              <CardTitle>Estructura de Cursos</CardTitle>
              <p className="text-sm text-gray-600">
                {courseStructure.length} cursos configurados
              </p>
            </div>
          </CardHeader>

          <div className="divide-y divide-brand_primary/[0.08]">
            {Object.entries(coursesByGrade).map(([gradeLevel, courses]) => (
              <div key={gradeLevel} className="px-[18px] py-[14px]">
                <h4 className={cx(ETIQUETA, 'mb-3')}>
                  {GRADE_LEVEL_LABELS[gradeLevel as GradeLevel] || gradeLevel}
                </h4>
                <div className="grid gap-2">
                  {courses.map(course => {
                    const activeAssignments = course.school_course_docente_assignments?.filter(
                      (a: any) => a.is_active
                    ) || [];
                    const activeCount = activeAssignments.length;
                    const isLocked = activeCount === 1;
                    const hasIntegrityConflict = activeCount > 1;
                    const canOfferAssign = activeCount === 0 && !isReadOnlyViewer;

                    return (
                      <Card
                        key={course.id}
                        data-testid={`course-card-${course.id}`}
                        data-tone={hasIntegrityConflict ? 'error' : isLocked ? 'accent' : 'neutral'}
                        className={cx(
                          'p-3',
                          hasIntegrityConflict
                            ? 'nuevo:border-red-600/40 nuevo:border-l-4 nuevo:border-l-red-600 nuevo:bg-red-100'
                            : isLocked
                              ? 'nuevo:border-l-4 nuevo:border-l-brand_accent nuevo:bg-brand_accent/10'
                              : ''
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-brand_primary">{course.course_name}</span>
                            {isLocked && <CheckCircle className="h-4 w-4 text-brand_primary" />}
                            {hasIntegrityConflict && <AlertCircle className="h-4 w-4 text-red-600" />}
                          </div>
                          {canOfferAssign && (
                            <Button
                              variant="quiet"
                              size="sm"
                              data-testid={`open-assign-docente-${course.id}`}
                              onClick={() => openAssignModal(course)}
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              Asignar
                            </Button>
                          )}
                        </div>

                        {activeCount > 0 && (
                          <div className="mt-2 grid gap-1">
                            {activeAssignments.map((assignment: any) => (
                              <div
                                key={assignment.id}
                                data-testid={`course-active-assignment-${assignment.id}`}
                                className="flex items-center justify-between rounded bg-white px-2 py-1 text-sm"
                              >
                                <span className="text-gray-700">
                                  {assignment.profiles?.name || assignment.docente_id}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {isLocked && (
                          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                            <p
                              data-testid={`course-assignment-locked-${course.id}`}
                              className="text-xs text-gray-700"
                            >
                              Este curso ya tiene un docente asignado. El equipo directivo puede cambiarlo con «Cambiar docente»:
                              los registros enviados se mantienen como resultado del curso y uno que ya comenzó se cierra como
                              historial. No es posible desasignar desde esta página.
                            </p>
                            <div className="flex flex-none flex-wrap gap-2">
                              {canReplaceDocente && (
                                <Button
                                  variant="quiet"
                                  size="sm"
                                  data-testid={`open-replace-docente-${course.id}`}
                                  onClick={() => openReplaceModal(course)}
                                >
                                  <UserCog className="h-3.5 w-3.5" />
                                  Cambiar docente
                                </Button>
                              )}
                              {canReplaceDocente && (
                                <Button
                                  variant="quiet"
                                  size="sm"
                                  data-testid={`resend-registros-${course.id}`}
                                  onClick={() => resendRegistros(course.id, activeAssignments[0].docente_id)}
                                  disabled={resendingCourses[course.id] === true}
                                >
                                  <RefreshCw className="h-3.5 w-3.5" />
                                  Reenviar registros
                                </Button>
                              )}
                            </div>
                          </div>
                        )}

                        {hasIntegrityConflict && (
                          <Notice tone="error" role="alert" data-testid={`course-assignment-integrity-warning-${course.id}`} className="mt-2">
                            <p className="font-semibold">Estado de asignación inválido</p>
                            <p className="mt-1">
                              Este curso registra {activeCount} docentes activos y solo debe tener uno. No es posible
                              asignar ni desasignar desde esta página: solicite una resolución administrativa controlada
                              para corregir la asignación de este curso.
                            </p>
                          </Notice>
                        )}
                      </Card>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* CT-10: the vías, kept by the page */}
      {context && schoolId && <Lugar placeRef={viaPlace} />}

      {/* CT-11: the two histories, kept by the page (a restricted surface: never read-only) */}
      {context && schoolId && !isReadOnlyViewer && (
        <>
          <Lugar placeRef={contextHistoryPlace} />
          <Lugar placeRef={responsesHistoryPlace} />
        </>
      )}

      {/* CT-12 */}
      {!context && (
        <Card>
          <EmptyState
            icon={<Building2 strokeWidth={1.25} />}
            title={isAdminViewer || isReadOnlyViewer ? 'Escuela sin configurar' : 'Configure su escuela'}
            description={
              isReadOnlyViewer
                ? 'El equipo directivo de esta escuela aún no ha completado el cuestionario transversal. No hay contexto que consultar por ahora.'
                : isAdminViewer
                  ? 'El equipo directivo de esta escuela aún no ha completado el cuestionario transversal. Como administrador puede completarlo ahora.'
                  : 'Complete el cuestionario transversal para configurar los datos de su escuela y habilitar los registros de transformación.'
            }
            action={
              !isReadOnlyViewer ? (
                <Button variant="default" href={editHref}>
                  <Edit2 className="h-4 w-4" />
                  Completar Cuestionario
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}

      {/* CT-13 */}
      <AsignarDocenteDialogoNuevo
        open={props.assignModalOpen}
        courseName={props.selectedCourse?.course_name}
        loadingDocentes={props.loadingDocentes}
        availableDocentes={props.availableDocentes}
        selectedDocente={props.selectedDocente}
        setSelectedDocente={props.setSelectedDocente}
        assignError={props.assignError}
        assignErrorWarnings={props.assignErrorWarnings}
        assigning={props.assigning}
        onClose={props.closeAssignModal}
        onSubmit={props.handleAssignDocente}
        roleLabel={props.docenteRoleLabel}
      />
      <CambiarDocenteDialogoNuevo
        open={props.replaceModalOpen}
        courseName={props.replaceCourse?.course_name}
        currentDocenteName={
          props.currentDocenteOf(props.replaceCourse)?.profiles?.name || props.currentDocenteOf(props.replaceCourse)?.docente_id || '—'
        }
        loadingCandidates={props.loadingReplaceCandidates}
        candidates={props.replaceCandidates}
        selectedReplacement={props.selectedReplacement}
        setSelectedReplacement={props.setSelectedReplacement}
        setReplaceReason={props.setReplaceReason}
        replaceError={props.replaceError}
        replaceReasonAsked={props.replaceReasonAsked}
        replaceReason={props.replaceReason}
        replacing={props.replacing}
        onClose={props.closeReplaceModal}
        onSubmit={props.handleReplaceDocente}
        roleLabel={props.docenteRoleLabel}
      />
    </>
  );

  return (
    <div className={PAGINA}>
      <PageHeader icon={<Building2 />} title="Contexto Transversal" description={schoolName || 'Mi Escuela'} />
      {ano2027 ? (
        <>
          {ano2027.pestanas}
          <div
            role="tabpanel"
            id={ano2027.ids2026?.panel}
            aria-labelledby={ano2027.ids2026?.tab}
            aria-label={ano2027.ids2026 ? undefined : '2026'}
            data-testid="contexto-2026"
            hidden={ano2027.ocultar2026}
            style={{ display: ano2027.ocultar2026 ? 'none' : 'contents' }}
          >
            {contenido2026}
          </div>
          {ano2027.panel}
        </>
      ) : (
        contenido2026
      )}
    </div>
  );
}
