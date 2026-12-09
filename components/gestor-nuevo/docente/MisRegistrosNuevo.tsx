import React from 'react';
import { BarChart3, ChevronRight, ClipboardCheck, Eye, Filter, RefreshCw } from 'lucide-react';
import { Badge, Button, Card, EmptyState, LoadingBlock, PageHeader, Select } from '@/components/ui/kit';
import HelpButton from '@/components/tutorials/HelpButton';
import { AREA_LABELS, GENERATION_TYPE_LABELS, GRADE_LEVEL_LABELS, type GradeLevel } from '@/types/assessment-builder';
import { TONO_ESTADO, tonoGeneracion, versionesDe, type RegistroItem } from './docenteNuevo';

/**
 * «Mis Registros» in the new look (redesign, Gestor de Cambio, release GC3, part C). The page keeps the session
 * check, the avatar read, the list read (with its filter) and its toast; this view draws what they left with
 * today's texts, test ids and links, and fetches nothing.
 */

export interface MisRegistrosNuevoProps {
  assessments: RegistroItem[];
  pendingAssessments: RegistroItem[];
  completedAssessments: RegistroItem[];
  archivedAssessments: RegistroItem[];
  loading: boolean;
  statusFilter: string;
  setStatusFilter: (value: string) => void;
  statusLabels: Record<string, { label: string; icon: React.ReactNode }>;
}

/** Today's «Cargando...» while the session is checked, inside the frame. */
export function MisRegistrosCargandoNuevo() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <LoadingBlock label="Cargando..." />
    </div>
  );
}

function Seccion({ title, items, all, statusLabels }: { title: string; items: RegistroItem[]; all: RegistroItem[]; statusLabels: MisRegistrosNuevoProps['statusLabels'] }) {
  return (
    <section className="grid gap-4">
      <h2 className="text-xs font-bold uppercase tracking-[0.15em] text-gray-600 nuevo:font-mont">{title}</h2>
      <div className="grid gap-4">
        {items.map((assessment) => (
          <TarjetaRegistro key={assessment.id} assessment={assessment} allAssessments={all} statusLabels={statusLabels} />
        ))}
      </div>
    </section>
  );
}

function TarjetaRegistro({
  assessment,
  allAssessments,
  statusLabels,
}: {
  assessment: RegistroItem;
  allAssessments: RegistroItem[];
  statusLabels: MisRegistrosNuevoProps['statusLabels'];
}) {
  const statusConfig = statusLabels[assessment.status];
  const isCompleted = assessment.status === 'completed';
  const isArchived = assessment.status === 'archived';
  const { isNewerVersion } = versionesDe(assessment, allAssessments);

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="grid min-w-0 flex-1 gap-3">
          <h3 className="text-lg font-semibold leading-snug text-brand_primary nuevo:font-bold">{assessment.templateName}</h3>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-gray-600">v{assessment.templateVersion}</span>
            <Badge tone={TONO_ESTADO[assessment.status]} plain>
              {statusConfig.icon}
              {statusConfig.label}
            </Badge>
            {assessment.generationType && (
              <Badge tone={tonoGeneracion(assessment.generationType)} plain title={GENERATION_TYPE_LABELS[assessment.generationType]}>
                {assessment.generationType}
              </Badge>
            )}
            {isNewerVersion && (
              <Badge tone="warning" plain>
                <RefreshCw aria-hidden="true" className="h-3 w-3" />
                Actualizado
              </Badge>
            )}
          </div>

          {isNewerVersion && (
            <p className="flex items-center gap-1.5 text-xs text-gray-600">
              <RefreshCw aria-hidden="true" className="h-3 w-3 flex-shrink-0" />
              Nueva versión — el instrumento fue actualizado desde tu último registro
            </p>
          )}

          {isArchived && (
            <p className="text-xs text-gray-600">Registro archivado: disponible solo para consulta, no se puede continuar ni enviar.</p>
          )}

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-gray-600">
            <span className="font-medium text-brand_primary">{AREA_LABELS[assessment.templateArea]}</span>
            {(assessment.gradeLevel || assessment.courseName) && (
              <span data-testid={`assessment-card-course-${assessment.id}`} className="text-brand_primary">
                {[
                  assessment.gradeLevel
                    ? (GRADE_LEVEL_LABELS[assessment.gradeLevel as GradeLevel] ?? assessment.gradeLevel)
                    : null,
                  assessment.courseName,
                ]
                  .filter((part, index, parts) => part && parts.indexOf(part) === index)
                  .join(' · ')}
              </span>
            )}
            <span>Año {assessment.transformationYear}</span>
            <span>Asignado: {new Date(assessment.assignedAt).toLocaleDateString('es-CL')}</span>
            {assessment.completedAt && <span>Completado: {new Date(assessment.completedAt).toLocaleDateString('es-CL')}</span>}
          </div>
        </div>

        <div className="flex-shrink-0">
          {isCompleted ? (
            <Button href={`/docente/assessments/${assessment.id}/results`} variant="outline">
              <BarChart3 aria-hidden="true" className="h-4 w-4" />
              Ver Resultados
            </Button>
          ) : isArchived ? (
            <Button href={`/docente/assessments/${assessment.id}`} variant="outline">
              <Eye aria-hidden="true" className="h-4 w-4" />
              Ver registro
            </Button>
          ) : (
            <Button href={`/docente/assessments/${assessment.id}`} variant="primary">
              Continuar
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

export default function MisRegistrosNuevo(p: MisRegistrosNuevoProps) {
  const { assessments } = p;
  return (
    <div className="mx-auto grid max-w-4xl gap-8 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<ClipboardCheck />}
        title="Mis Registros"
        description={`${assessments.length} registro${assessments.length !== 1 ? 's' : ''} asignado${assessments.length !== 1 ? 's' : ''}`}
        actions={<HelpButton sectionId="proceso-de-cambio" />}
      />

      <div className="flex items-center gap-3">
        <Filter aria-hidden="true" className="h-4 w-4 flex-none text-gray-600" />
        <Select
          value={p.statusFilter}
          onChange={(e) => p.setStatusFilter(e.target.value)}
          aria-label="Filtrar por estado"
          data-testid="assessment-status-filter"
          className="sm:w-64"
        >
          <option value="">Todos los estados</option>
          <option value="pending">Pendiente</option>
          <option value="in_progress">En Progreso</option>
          <option value="completed">Completado</option>
          <option value="archived">Archivado</option>
        </Select>
      </div>

      {p.loading ? (
        <LoadingBlock label="Cargando registros..." />
      ) : assessments.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardCheck strokeWidth={1.25} />}
            title="No hay registros asignados"
            description="Cuando te asignen registros, aparecerán aquí."
          />
        </Card>
      ) : (
        <div className="grid gap-10">
          {p.pendingAssessments.length > 0 && (
            <Seccion title={`Por Completar (${p.pendingAssessments.length})`} items={p.pendingAssessments} all={assessments} statusLabels={p.statusLabels} />
          )}
          {p.completedAssessments.length > 0 && (
            <Seccion title={`Completados (${p.completedAssessments.length})`} items={p.completedAssessments} all={assessments} statusLabels={p.statusLabels} />
          )}
          {p.archivedAssessments.length > 0 && (
            <Seccion title={`Archivados (${p.archivedAssessments.length})`} items={p.archivedAssessments} all={assessments} statusLabels={p.statusLabels} />
          )}
        </div>
      )}
    </div>
  );
}
