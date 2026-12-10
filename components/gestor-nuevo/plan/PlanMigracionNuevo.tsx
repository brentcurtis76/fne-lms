import React from 'react';
import { AlertTriangle, ArrowLeft, Building2, CheckCircle, Lock, Save, TrendingUp } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingBlock,
  Notice,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../ui/kit';
import CompletionStatusBadge from '../../school/CompletionStatusBadge';
import type { GenerationType, Grade, MigrationPlanEntry } from '../../../types/assessment-builder';
import { effectiveGenerationType } from '../../../lib/services/assessment-builder/migrationPlanRule';
import { AnilloPorcentaje } from '../AnilloPorcentaje';
import { CeldaGeneracion } from '../CeldaGeneracion';
import { NOTA_PLAN, PAGINA_PLAN, type EstadoPlan } from './planNuevo';

/**
 * «Plan de Migración» (`/school/migration-plan`) in the new look (redesign, release GC3, part B), drawn only for
 * an account that chose it. It draws the page's own state and calls the page's own handlers: the same requests,
 * the same words, the same conditions, in today's order. It fetches nothing. The change history is not drawn
 * here: the page keeps it mounted across a change of look and this view only lends it a place
 * (`historyPlace`, `components/sessions/admin-nuevo/keptNode.tsx`). Differences of form only: a `PageHeader`,
 * kit cards and notices, percentage rings in place of today's chart, the kit's table with two-state cells.
 */

export interface PlanCompletionStatus {
  is_completed: boolean;
  completed_at: string | null;
  completed_by_name: string | null;
  last_updated_at: string | null;
  last_updated_by_name: string | null;
}

export interface PlanMigracionNuevoProps {
  estado: EstadoPlan;
  isAdmin: boolean;
  canWritePlan: boolean;
  schoolId: number | null;
  schoolName: string;
  schools: any[];
  handleSchoolSelect: (selectedSchoolId: number) => void;
  handleBackToSchoolSelection: () => void;
  completionStatus: PlanCompletionStatus | null;
  grades: Grade[];
  entries: MigrationPlanEntry[];
  transformationYear: number | null;
  planGrid: Record<number, Record<number, GenerationType>>;
  giPercentages: Record<number, number>;
  hasChanges: boolean;
  saving: boolean;
  saveEnabled: boolean;
  toggleCell: (yearNumber: number, gradeId: number, isLocked: boolean) => void;
  handleSave: () => void;
  handleGiPercentageChange: (year: number, value: string) => void;
  calculateTransformationPercentage: (year: number) => number;
  hasYear5GI: () => boolean;
  /** The place this view lends the kept change history. */
  historyPlace: (place: HTMLElement | null) => void;
}

const YEARS = [1, 2, 3, 4, 5];

function Negado({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className={PAGINA_PLAN}>
      <Card className="mx-auto w-full max-w-[640px]">
        <EmptyState
          headingLevel={2}
          title={titulo}
          description={texto}
          action={
            <Button variant="primary" href="/dashboard">
              Ir al Panel
            </Button>
          }
        />
      </Card>
    </div>
  );
}

export function PlanMigracionNuevo(props: PlanMigracionNuevoProps) {
  const {
    estado,
    isAdmin,
    canWritePlan,
    schoolId,
    schoolName,
    schools,
    handleSchoolSelect,
    handleBackToSchoolSelection,
    completionStatus,
    grades,
    entries,
    transformationYear,
    planGrid,
    giPercentages,
    hasChanges,
    saving,
    saveEnabled,
    toggleCell,
    handleSave,
    handleGiPercentageChange,
    calculateTransformationPercentage,
    hasYear5GI,
    historyPlace,
  } = props;

  if (estado === 'cargando') {
    return (
      <div className={PAGINA_PLAN} data-testid="plan-nuevo-loading">
        <LoadingBlock label="Cargando..." />
      </div>
    );
  }

  if (estado === 'denegado') {
    return <Negado titulo="Acceso Denegado" texto="No tienes permiso para acceder al Plan de Migración." />;
  }

  if (estado === 'escuelas') {
    return (
      <div className={PAGINA_PLAN} data-testid="plan-nuevo-escuelas">
        <PageHeader icon={<CheckCircle />} title="Plan de Migración" description="Selecciona una escuela" />
        <Card className="w-full max-w-3xl">
          <CardHeader>
            <CardTitle as="h2">Selecciona una Escuela</CardTitle>
          </CardHeader>
          <CardBody className="grid gap-3">
            {schools.map((school) => (
              <Card key={school.id} interactive onClick={() => handleSchoolSelect(school.id)} className="px-4 py-3">
                <span className="font-semibold text-brand_primary">{school.name}</span>
              </Card>
            ))}
          </CardBody>
        </Card>
      </div>
    );
  }

  if (estado === 'sin-escuela') {
    return <Negado titulo="Sin Escuela Asignada" texto="No se encontró una escuela asociada a tu cuenta." />;
  }

  return (
    <div className={PAGINA_PLAN} data-testid="plan-nuevo-body">
      <PageHeader icon={<CheckCircle />} title="Plan de Migración" description={schoolName || 'Definir generaciones por año'} />

      {completionStatus && (
        <div>
          <CompletionStatusBadge
            isCompleted={completionStatus.is_completed}
            completedByName={completionStatus.completed_by_name ?? undefined}
            completedAt={completionStatus.completed_at ?? undefined}
            lastUpdatedByName={completionStatus.last_updated_by_name ?? undefined}
            lastUpdatedAt={completionStatus.last_updated_at ?? undefined}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {isAdmin ? (
          <Button variant="quiet" onClick={handleBackToSchoolSelection}>
            <ArrowLeft />
            Volver a Selección de Escuelas
          </Button>
        ) : (
          <Button variant="quiet" href="/school/transversal-context">
            <ArrowLeft />
            Volver al Contexto Transversal
          </Button>
        )}
        <Button variant="outline" href={`/school/transversal-context${schoolId ? `?school_id=${schoolId}` : ''}`}>
          <Building2 />
          Ver Contexto Transversal
        </Button>
      </div>

      {grades.length > 0 && (
        <Card data-testid="plan-nuevo-proyeccion">
          <CardHeader className="block">
            <CardTitle className="flex items-center gap-2">
              <TrendingUp aria-hidden="true" className="h-4 w-4 flex-none" />
              Proyección de Transformación
            </CardTitle>
            <p className={`mt-1 ${NOTA_PLAN}`}>Porcentaje estimado de transformación al final de cada año</p>
          </CardHeader>
          <CardBody>
            <div className="flex items-start justify-around gap-6 overflow-x-auto px-2 py-4">
              {YEARS.map((year) => {
                const percentage = calculateTransformationPercentage(year);
                const isCurrentYear = year === transformationYear;
                return (
                  <div key={year} className="flex min-w-[96px] flex-col items-center gap-3">
                    <AnilloPorcentaje porcentaje={percentage} actual={isCurrentYear} />
                    <span className={`text-[0.8125rem] font-semibold ${isCurrentYear ? 'text-brand_primary' : 'text-gray-600'}`}>
                      Año {year}
                    </span>
                    {isCurrentYear && <Badge tone="accent">(Actual)</Badge>}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 grid gap-3 border-t border-brand_primary/[0.12] pt-4">
              <p className={`text-center ${NOTA_PLAN}`}>
                <strong>GT</strong> = 100% transformado desde el inicio
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                <span className={`font-semibold ${NOTA_PLAN}`}>
                  <strong>GI</strong> por año:
                </span>
                {YEARS.map((year) => (
                  <div key={year} className="flex items-center gap-1">
                    <span className={NOTA_PLAN}>Año {year}:</span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={giPercentages[year]}
                      onChange={(e) => handleGiPercentageChange(year, e.target.value)}
                      className="h-8 w-14 rounded-sm border border-brand_primary/30 bg-white px-1 text-center text-[0.8125rem] text-brand_primary focus:border-brand_primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
                    />
                    <span className={NOTA_PLAN}>%</span>
                  </div>
                ))}
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      <Notice tone="neutral" icon={<AlertTriangle className="h-5 w-5" />}>
        <h3 className="font-bold">Planificación de Generaciones</h3>
        <p className="mt-1">
          Define qué niveles serán <strong>Generación Tractor (GT)</strong> y cuáles <strong>Generación Innova (GI)</strong> para cada año de transformación.
          Los niveles de Medio Menor a Segundo Básico son siempre GT y no pueden modificarse.
        </p>
        {transformationYear && (
          <p className="mt-2">
            <strong>Año actual de transformación:</strong> Año {transformationYear}
          </p>
        )}
      </Notice>

      {hasYear5GI() && (
        <Notice tone="warning" title="Advertencia" data-testid="plan-nuevo-advertencia">
          El Año 5 tiene niveles marcados como GI. Se recomienda que todos los niveles sean GT en el Año 5.
        </Notice>
      )}

      <Card className="overflow-hidden">
        <CardHeader className="flex-wrap">
          <CardTitle as="h2">Matriz de Migración</CardTitle>
          <div className="flex flex-wrap items-center gap-4 text-[0.8125rem] text-gray-600">
            <span className="flex items-center gap-2">
              <span className="inline-flex h-6 items-center rounded-sm border border-brand_accent bg-brand_accent px-2 font-mont text-[0.6875rem] font-bold tracking-[0.12em] text-brand_primary">
                GT
              </span>
              <span>Generación Tractor</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="inline-flex h-6 items-center rounded-sm border-2 border-dashed border-brand_primary/30 bg-white px-2 font-mont text-[0.6875rem] font-bold tracking-[0.12em] text-brand_primary">
                GI
              </span>
              <span>Generación Innova</span>
            </span>
          </div>
        </CardHeader>

        <Table boxClassName="nuevo:border-0">
          <TableHead>
            <TableRow>
              <TableHeaderCell className="sticky left-0 z-10 bg-gray-100">Nivel</TableHeaderCell>
              {YEARS.map((year) => (
                <TableHeaderCell
                  key={year}
                  className={`min-w-[100px] text-center ${year === transformationYear ? 'bg-brand_accent/20 text-brand_primary' : ''}`}
                >
                  Año {year}
                  {year === transformationYear && <span className="mt-0.5 block normal-case tracking-normal">(Actual)</span>}
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {grades.map((grade) => (
              <TableRow key={grade.id}>
                <TableCell className="sticky left-0 z-10 bg-white font-semibold">
                  <div className="flex items-center gap-2">
                    {grade.name}
                    {grade.is_always_gt && (
                      <span title="Siempre GT">
                        <Lock className="h-3.5 w-3.5 text-gray-600" />
                      </span>
                    )}
                  </div>
                </TableCell>
                {YEARS.map((year) => {
                  const isLocked = grade.is_always_gt;
                  const genType = planGrid[year]?.[grade.id] || effectiveGenerationType(isLocked, null);
                  const isCurrentYear = year === transformationYear;
                  return (
                    <TableCell key={`${grade.id}-${year}`} className={`text-center ${isCurrentYear ? 'bg-brand_accent/10' : ''}`}>
                      <CeldaGeneracion
                        genType={genType}
                        isLocked={isLocked}
                        canWritePlan={canWritePlan}
                        onClick={() => toggleCell(year, grade.id, isLocked)}
                      />
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand_primary/[0.12] px-[18px] py-3">
          <div className="text-[0.8125rem]">
            {hasChanges ? (
              <Badge tone="warning">Tienes cambios sin guardar</Badge>
            ) : entries.length === 0 ? (
              <span className="text-gray-600">Plan sin guardar: se muestra lo que el sistema aplica hoy</span>
            ) : (
              <span className="text-gray-600">Todos los cambios guardados</span>
            )}
          </div>
          {canWritePlan && (
            <Button variant="primary" data-testid="migration-plan-save" onClick={handleSave} disabled={!saveEnabled} loading={saving}>
              {saving ? (
                'Guardando...'
              ) : (
                <>
                  <Save />
                  Guardar Plan
                </>
              )}
            </Button>
          )}
        </div>
      </Card>

      {grades.length > 0 && <div ref={historyPlace} style={{ display: 'contents' }} />}
    </div>
  );
}
