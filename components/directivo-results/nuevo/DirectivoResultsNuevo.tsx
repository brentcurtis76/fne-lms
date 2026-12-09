import React from 'react';
import { AlertTriangle, BarChart3, CheckCircle2, RefreshCw, School, Target, Users } from 'lucide-react';
import { MATURITY_LEVELS } from '@/types/assessment-builder';
import { Button, Card, EmptyState, Field, Notice, PageHeader, Select } from '../../ui/kit';
import { cx } from '../../ui/kit/cx';
import { NivelMarca } from '../../gestor-nuevo/NivelMarca';
import { BarrasNuevo, ClaveNuevo } from '../../gestor-nuevo/BarrasNuevo';
import { RadarNuevo } from '../../gestor-nuevo/RadarNuevo';
import { BarraDividida } from '../../gestor-nuevo/BarraDividida';
import { CifraNuevo } from '../../gestor-nuevo/CifraNuevo';
import type { DirectivoResults, DirectivoResultsDecision } from '@/hooks/useDirectivoResults';
import { cuentasNuevo } from './resultadosNuevoCuentas';
import { CursosTablaNuevo } from './CursosTablaNuevo';
import { MARGEN_NUEVO } from './ResultadosEstadosNuevo';

// The kit's tab style (components/ui/kit/Tabs.tsx), on two plain buttons with today's semantics (gc2.md Part 7.5).
const TAB = cx(
  '-mb-px inline-flex flex-none items-center whitespace-nowrap border-b-[3px] px-[14px] py-3 font-mont text-[0.6875rem] font-bold uppercase tracking-[0.14em] no-underline',
  'transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand_accent motion-reduce:transition-none'
);
const TAB_ON = 'border-brand_accent text-brand_primary';
const TAB_OFF = 'border-transparent text-gray-600 hover:text-brand_primary';

const H3 = 'font-mont text-[0.8125rem] font-bold uppercase leading-[1.5] tracking-[0.1em] text-brand_primary';
const GRAF = 'grid content-start gap-3.5 p-[18px]';

/** The «Colegio» select of an admin or consultor (gc2.md C11): today's school list and today's choice handler. */
function ColegioSelect({ r }: { r: DirectivoResults & DirectivoResultsDecision }) {
  const { schools, selectedSchoolId, schoolResults, handleSchoolSelect } = r;
  const missing = selectedSchoolId !== null && !schools.some((s) => s.id === selectedSchoolId);
  return (
    <Field label="Colegio" className="min-w-[220px]">
      <Select
        data-testid="results-school-select"
        value={selectedSchoolId ?? ''}
        onChange={(event) => handleSchoolSelect(Number(event.target.value))}
      >
        {missing && <option value={selectedSchoolId as number}>{schoolResults?.school?.name || 'Escuela'}</option>}
        {schools.map((school) => (
          <option key={school.id} value={school.id}>
            {school.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/**
 * The new look's «Panel de Resultados» (redesign, release GC2; mock-up pages/maqueta/resultados.tsx): the kit's
 * header with the «Colegio» select for admins and consultores, the year line, today's notices and empty states, the
 * two tabs, four key figures, bars and a radar drawn without a chart library, the area cards, the split bar, the
 * course bars and the course table. Every value is the hook's (`r`, with `decide()`'s values); levels and verdicts
 * are the server's. The view loads nothing and decides nothing beyond gc2.md Part 2.
 */
export function DirectivoResultsNuevo({ directivoResults: r }: { directivoResults: DirectivoResults & DirectivoResultsDecision }) {
  const {
    schoolResults,
    refreshing,
    activeTab,
    choosesSchool,
    handleRefresh,
    showOverviewTab,
    showCoursesTab,
    hasResults,
    areas,
    overall,
    areaChartData,
    radarData,
    refreshDisabled,
    showsExpectedLevel,
    hasUnavailableResults,
    unavailableNoteIsSingular,
    showsOverview,
    showsCourses,
    showsRadar,
    showsCourseSummary,
    showsNoCourses,
  } = r;
  const cuentas = cuentasNuevo(r);

  return (
    <div className={cx(MARGEN_NUEVO, 'mx-auto grid max-w-[1180px] grid-cols-[minmax(0,1fr)] gap-5')}>
      <PageHeader
        eyebrow="Gestor de Cambio"
        title="Panel de Resultados"
        description={choosesSchool ? undefined : schoolResults?.school?.name || 'Escuela'}
        actions={
          <>
            {choosesSchool && <ColegioSelect r={r} />}
            <Button variant="outline" onClick={handleRefresh} disabled={refreshDisabled} className="self-end">
              <RefreshCw aria-hidden="true" className={cx('h-4 w-4', refreshing && 'animate-spin motion-reduce:animate-none')} />
              Actualizar
            </Button>
          </>
        }
      />

      <div
        data-testid="results-nuevo-body"
        data-refreshing={refreshing ? 'true' : 'false'}
        className={cx('grid grid-cols-[minmax(0,1fr)] gap-5 transition-opacity motion-reduce:transition-none', refreshing && 'opacity-[.55]')}
      >
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.875rem] text-brand_primary">
          <span>
            Año de transformación: <b>{schoolResults?.transformationYear || 1}</b>
          </span>
          {showsExpectedLevel && <span className="text-gray-600">(Nivel esperado: {schoolResults.expectedLevel.label})</span>}
        </p>

        {hasUnavailableResults && (
          <Notice tone="warning" data-testid="results-unavailable-note">
            {unavailableNoteIsSingular()
              ? 'Un registro completado aún no tiene resultado disponible y no se incluye en los promedios.'
              : `${schoolResults!.unavailableResults} registros completados aún no tienen resultado disponible y no se incluyen en los promedios.`}
          </Notice>
        )}

        {!hasResults ? (
          <Card>
            {hasUnavailableResults ? (
              <EmptyState
                icon={<School strokeWidth={1.25} />}
                title={<span data-testid="results-all-unavailable">Resultados aún no disponibles</span>}
                description="Hay registros completados, pero sus resultados todavía no están disponibles."
              />
            ) : (
              <EmptyState
                icon={<School strokeWidth={1.25} />}
                title="No hay registros completados"
                description="Cuando los docentes completen sus registros, los resultados aparecerán aquí."
              />
            )}
          </Card>
        ) : (
          <>
            <div className="flex gap-1 overflow-x-auto border-b border-brand_primary/[.24]">
              <button onClick={showOverviewTab} className={cx(TAB, activeTab === 'overview' ? TAB_ON : TAB_OFF)}>
                Vista General
              </button>
              <button onClick={showCoursesTab} className={cx(TAB, activeTab === 'courses' ? TAB_ON : TAB_OFF)}>
                Por Curso
              </button>
            </div>

            {showsOverview && (
              <>
                <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-[minmax(0,1.35fr)_repeat(3,minmax(0,1fr))]">
                  <CifraNuevo
                    destacada
                    etiqueta="Promedio General"
                    icono={<Target />}
                    valor={`${Math.round(overall?.avgScore || 0)}%`}
                    testId="results-kpi-overall"
                  >
                    <NivelMarca nivel={Math.round(overall?.avgLevel ?? 0)} nombre={overall?.levelLabel || 'Por Comenzar'} />
                    <span className="flex items-center gap-1.5 text-[0.8125rem] text-gray-600">
                      {overall?.meetsExpectations ? (
                        <>
                          <CheckCircle2 aria-hidden="true" className="h-[15px] w-[15px] flex-none text-green-600" />
                          Cumple el nivel esperado
                        </>
                      ) : (
                        <>
                          <AlertTriangle aria-hidden="true" className="h-[15px] w-[15px] flex-none text-amber-700" />
                          Bajo el nivel esperado
                        </>
                      )}
                    </span>
                  </CifraNuevo>
                  <CifraNuevo etiqueta="Registros" icono={<Users />} valor={overall?.totalInstances || 0} testId="results-kpi-instances">
                    <span className="text-[0.8125rem] text-gray-600">completados</span>
                  </CifraNuevo>
                  <CifraNuevo etiqueta="Áreas" icono={<BarChart3 />} valor={Object.keys(areas).length} testId="results-kpi-areas">
                    <span className="text-[0.8125rem] text-gray-600">evaluadas</span>
                  </CifraNuevo>
                  <CifraNuevo
                    etiqueta="Cumplen Expectativa"
                    icono={<CheckCircle2 />}
                    valor={`${cuentas.cumplen.length}/${cuentas.conResultado.length}`}
                    testId="results-kpi-expectations"
                  >
                    <span className="text-[0.8125rem] text-gray-600">cursos</span>
                  </CifraNuevo>
                </div>

                <div className={cx('grid gap-4', showsRadar && 'lg:grid-cols-2')}>
                  <Card className={GRAF}>
                    <h3 className={H3}>Promedio por Vía de Transformación</h3>
                    <BarrasNuevo
                      testId="results-area-bars"
                      filas={areaChartData.map((row) => ({
                        id: row.fullArea,
                        nombre: row.name,
                        valor: row.score,
                        pista: `${row.score}% · Puntuación (${row.count} registros)`,
                      }))}
                    />
                    <ClaveNuevo>Puntuación, de 0 a 100</ClaveNuevo>
                  </Card>
                  {showsRadar && (
                    <Card className={GRAF}>
                      <h3 className={H3}>Perfil de Transformación</h3>
                      <RadarNuevo puntos={radarData.map((p) => ({ nombre: p.subject, valor: p.score }))} />
                      <div className="flex justify-center">
                        <ClaveNuevo muestra="area">Promedio</ClaveNuevo>
                      </div>
                    </Card>
                  )}
                </div>

                <section className="grid gap-3">
                  <h3 className={H3}>Detalle por Área</h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {Object.values(areas).map((area) => {
                      const levelInfo = MATURITY_LEVELS.find((l) => l.value === Math.round(area.avgLevel)) || MATURITY_LEVELS[0];
                      return (
                        <Card key={area.area} className="grid gap-2 px-4 py-3.5" data-testid={`results-area-${area.area}`}>
                          <div className="flex items-baseline justify-between gap-2">
                            <b className="text-brand_primary">{area.label}</b>
                            <span className="text-[0.8125rem] text-gray-600">{area.count} eval.</span>
                          </div>
                          <span className="text-[2rem] font-bold leading-[1.05] text-brand_primary">{Math.round(area.avgScore)}%</span>
                          <NivelMarca nivel={levelInfo.value} nombre={levelInfo.label} />
                        </Card>
                      );
                    })}
                  </div>
                </section>
              </>
            )}

            {showsCourses && (
              <>
                {showsCourseSummary && (
                  <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start">
                    <Card className={GRAF} data-testid="results-expectations-summary">
                      <h3 className={H3}>Cumplimiento de Expectativas</h3>
                      <BarraDividida cumplen={cuentas.cumplen.length} enDesarrollo={cuentas.enDesarrollo} />
                      <p className="text-[0.8125rem] text-gray-600">
                        De {cuentas.conResultado.length} cursos con resultado. Nivel esperado: {schoolResults?.expectedLevel?.label}.
                      </p>
                    </Card>
                    <Card className={GRAF}>
                      <h3 className={H3}>Resumen por Curso</h3>
                      <BarrasNuevo
                        testId="results-course-bars"
                        filas={cuentas.conResultado.map((c) => {
                          const valor = Math.round(c.summary.avgScore);
                          return {
                            id: c.courseId,
                            nombre: c.courseName,
                            valor,
                            pista: `${c.courseName} (${c.gradeLevelLabel}) · ${
                              c.generationType === 'GT' ? 'Generación Tractor' : 'Generación Innova'
                            } · ${valor}% · ${c.summary.meetsExpectations ? 'Cumple' : 'En desarrollo'}`,
                            extra: c.summary.meetsExpectations ? (
                              <CheckCircle2 aria-hidden="true" data-verdict="cumple" className="h-[15px] w-[15px] flex-none text-green-600" />
                            ) : (
                              <AlertTriangle aria-hidden="true" data-verdict="en-desarrollo" className="h-[15px] w-[15px] flex-none text-amber-700" />
                            ),
                          };
                        })}
                      />
                      <ClaveNuevo>Promedio del curso, de 0 a 100</ClaveNuevo>
                    </Card>
                  </div>
                )}

                <section className="grid gap-3">
                  <h3 className={H3}>Detalle por Curso</h3>
                  {showsNoCourses ? (
                    <Card>
                      <EmptyState
                        icon={<Users strokeWidth={1.25} />}
                        title="No hay cursos configurados"
                        description="Configure los cursos en el cuestionario transversal para ver resultados por curso."
                      />
                    </Card>
                  ) : (
                    <CursosTablaNuevo k={r} />
                  )}
                </section>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
