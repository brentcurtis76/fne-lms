import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ClipboardList, Info, Lock, Save, Target } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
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
import { NivelMarca } from '../NivelMarca';
import { AREA_LABELS } from '../../../types/assessment-builder';
import {
  AVISO_INTERIOR,
  AVISO_TITULO,
  CAJA_AVISO,
  ENLACE_QUIETO,
  ETIQUETA,
  PAGINA_CONSTRUCTOR,
  TEXTO_SUAVE,
  TITULO_TARJETA,
  estadoTemplate,
} from './constructorNuevo';
import {
  CAJA,
  PUNTO_CAMBIOS,
  SELECTOR_CHICO,
  palabraCategoria,
  type CeldaFrecuencia,
  type EstadoExpectativas,
  type ModuleExpectations,
  type RenderYearCell,
  type TemplateInfo,
  type UpdateExpectation,
} from './expectativasNuevo';
import PesosAnualesNuevo, { type PesosAnualesNuevoProps } from './PesosAnualesNuevo';

/**
 * «Calibración» (`/admin/assessment-builder/[templateId]/expectations`) in the new look (redesign, Gestor de
 * Cambio, release GC4, part B), drawn only for an account that chose it. It draws the page's own state with the
 * page's own setters and handlers (passed in, not rewritten) and fetches nothing: the same words, conditions,
 * ids, test ids, `aria-*` and `title`s as today. The matrix's year cells are the page's own `renderYearCell`
 * (gc4.md ruling 7.6), so each frequency cell keeps the id the page's save focuses. The page's weights-wide
 * save (`handleSaveWeights`) is not offered here, as in today's look (D9).
 */
export interface ExpectativasNuevoProps {
  estado: EstadoExpectativas;
  /** The template (only in the main state). */
  template: TemplateInfo | null;
  isDraft: boolean;
  isAdmin: boolean;
  stats: { total: number; configured: number };
  isSaving: boolean;
  hasChanges: boolean;
  handleSaveAll: () => void;
  moduleExpectations: ModuleExpectations[];
  expandedDescriptors: string | null;
  setExpandedDescriptors: React.Dispatch<React.SetStateAction<string | null>>;
  updateExpectation: UpdateExpectation;
  renderYearCell: RenderYearCell;
  showFrequencyErrors: boolean;
  invalidFrequencyCells: CeldaFrecuencia[];
  outOfRangeCells: CeldaFrecuencia[];
  /** The page's words for a count that is not a whole number. */
  frequencyCountError: string;
  /** The weights box's state and handlers; shown only when `weightObjectivesCount > 0`. */
  weightObjectivesCount: number;
  pesos: Omit<PesosAnualesNuevoProps, 'isDraft' | 'isAdmin' | 'moduleExpectations'>;
}

const YEARS = ['year1', 'year2', 'year3', 'year4', 'year5'] as const;

export default function ExpectativasNuevo({
  estado,
  template,
  isDraft,
  isAdmin,
  stats,
  isSaving,
  hasChanges,
  handleSaveAll,
  moduleExpectations,
  expandedDescriptors,
  setExpandedDescriptors,
  updateExpectation,
  renderYearCell,
  showFrequencyErrors,
  invalidFrequencyCells,
  outOfRangeCells,
  frequencyCountError,
  weightObjectivesCount,
  pesos,
}: ExpectativasNuevoProps) {
  // X-1: the role check or the expectations read has not ended.
  if (estado === 'cargando') {
    return (
      <div className={PAGINA_CONSTRUCTOR} data-testid="expectativas-cargando">
        <LoadingBlock label="Cargando..." />
      </div>
    );
  }

  // X-2: neither admin nor consultor.
  if (estado === 'denegado') {
    return (
      <div className={CAJA_AVISO}>
        <div className={AVISO_INTERIOR} data-testid="expectativas-denegado">
          <h1 className={AVISO_TITULO}>Acceso Denegado</h1>
          <p className="text-gray-700">No tienes permiso para editar expectativas.</p>
          <Button variant="default" href="/dashboard">
            Ir al Panel
          </Button>
        </div>
      </div>
    );
  }

  // X-3: no template.
  if (estado === 'no-encontrado' || !template) {
    return (
      <div className={CAJA_AVISO}>
        <div className={AVISO_INTERIOR} data-testid="expectativas-no-encontrado">
          <h1 className={AVISO_TITULO}>Template no encontrado</h1>
          <Button variant="default" href="/admin/assessment-builder">
            Volver a la lista
          </Button>
        </div>
      </div>
    );
  }

  const status = estadoTemplate(isDraft ? 'draft' : 'published');
  const requiresDualTemplate = template.requiresDualExpectations;

  return (
    <>
      <div className={PAGINA_CONSTRUCTOR} data-testid="expectativas-nuevo">
        <PageHeader icon={<Target className="h-6 w-6" />} title="Calibración" description={template.name} />

        {/* X-4: back link, the count, the save or the read-only line */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={`/admin/assessment-builder/${template.id}`} className={ENLACE_QUIETO}>
            <ArrowLeft className="h-4 w-4" />
            Volver al template
          </Link>

          <div className="flex flex-wrap items-center gap-4">
            <div className={TEXTO_SUAVE}>
              <span className="font-semibold text-brand_primary">{stats.configured}</span> de <span className="font-semibold text-brand_primary">{stats.total}</span> indicadores configurados
            </div>
            {isDraft && isAdmin ? (
              <Button variant="primary" onClick={handleSaveAll} disabled={isSaving || !hasChanges}>
                <Save className="h-4 w-4" />
                {isSaving ? 'Guardando...' : 'Guardar Cambios'}
              </Button>
            ) : (
              <div className="flex items-center gap-2 text-[0.8125rem] text-gray-600">
                <Lock className="h-4 w-4" />
                {!isAdmin ? 'Solo lectura (consultor)' : 'Solo lectura (publicado)'}
              </div>
            )}
          </div>
        </div>

        {/* How to calibrate */}
        <Notice tone="neutral">
          <p className="mb-1 font-semibold">Cómo calibrar el template:</p>
          <ul className="list-inside list-disc space-y-1">
            <li><strong>Profundidad (0-4):</strong> Selecciona el nivel de madurez esperado para cada año de transformación</li>
            <li><strong>Cobertura:</strong> Marca si se espera que el indicador esté implementado en ese año</li>
            <li><strong>Frecuencia:</strong> Ingresa el valor mínimo esperado (ej: 4 veces por semestre)</li>
            <li><strong>Traspaso:</strong> Marca si se espera que el evaluador adjunte evidencia y sugerencias de mejora ese año</li>
            <li><strong>Detalle:</strong> Marca si se espera que el evaluador responda la selección múltiple ese año</li>
            <li><strong>Tolerancia:</strong> Define cuántos niveles por debajo de lo esperado se considera &quot;en camino&quot; (0-2)</li>
            <li>Deja en blanco (-) si no hay expectativa definida para ese año</li>
            <li><strong>Pesos:</strong> Distribuye la importancia relativa (%) de cada proceso, práctica e indicador. Deben sumar 100% en cada nivel.</li>
          </ul>
        </Notice>

        {/* The template */}
        <Card className="grid gap-3 p-4">
          <div>
            <h2 className={TITULO_TARJETA}>{template.name}</h2>
            <div className={`mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 ${TEXTO_SUAVE}`}>
              <span>Área: {AREA_LABELS[template.area]}</span>
              {template.gradeName && <span>Nivel: {template.gradeName}</span>}
              <span>Versión: {template.version}</span>
              <Badge tone={status.tone}>{status.label}</Badge>
            </div>
          </div>
          {/* X-5: dual expectations */}
          {template.requiresDualExpectations && (
            <Notice tone="neutral">
              Este nivel requiere <strong>expectativas duales</strong>: configure tanto
              <span className="mx-1 inline-flex items-center">
                <Badge tone="accent" plain>GT</Badge>
              </span>
              como
              <span className="mx-1 inline-flex items-center">
                <Badge tone="neutral" plain>GI</Badge>
              </span>
              para cada indicador.
            </Notice>
          )}
        </Card>

        {/* X-6: the weights */}
        {weightObjectivesCount > 0 && (
          <PesosAnualesNuevo {...pesos} isDraft={isDraft} isAdmin={isAdmin} moduleExpectations={moduleExpectations} />
        )}

        {/* X-7: frequency counts refused */}
        {showFrequencyErrors && invalidFrequencyCells.length > 0 && (
          <Notice tone="error" id="frequency-count-error" role="alert" data-testid="frequency-count-error">
            <p className="font-semibold">{frequencyCountError}</p>
            <p className="mt-1">Revisa: {invalidFrequencyCells.map(cell => cell.label).join('; ')}</p>
          </Notice>
        )}

        {outOfRangeCells.length > 0 && (
          <Notice tone="error" id="frequency-range-error" role="alert" data-testid="frequency-range-error">
            <p className="font-semibold">
              {outOfRangeCells.length === 1
                ? '1 expectativa de frecuencia no calza con las reglas de su indicador'
                : `${outOfRangeCells.length} expectativas de frecuencia no calzan con las reglas de sus indicadores`}{' '}
              (mínimo, máximo o pasos). No se podrá publicar el template hasta corregirlas.
            </p>
            <ul className="mt-1 list-disc pl-5">
              {outOfRangeCells.map(cell => (
                <li key={cell.key}>{cell.label}</li>
              ))}
            </ul>
          </Notice>
        )}

        {/* X-8, X-9: the matrix, one table per module */}
        {moduleExpectations.length === 0 ? (
          <Card>
            <EmptyState
              headingLevel={4}
              icon={<ClipboardList strokeWidth={1.25} />}
              title="Sin indicadores"
              description="Agrega módulos e indicadores al template antes de configurar expectativas."
              action={
                <Button variant="default" href={`/admin/assessment-builder/${template.id}`}>
                  Ir al editor de template
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="grid gap-5">
            {moduleExpectations.map((module) => (
              <section key={module.moduleId} className="grid gap-2">
                <h3 className={TITULO_TARJETA}>
                  {module.moduleOrder}. {module.moduleName}
                </h3>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell className="w-1/3">Indicador</TableHeaderCell>
                      <TableHeaderCell className="w-16 text-center">Tipo</TableHeaderCell>
                      <TableHeaderCell className="text-center">Año 1</TableHeaderCell>
                      <TableHeaderCell className="text-center">Año 2</TableHeaderCell>
                      <TableHeaderCell className="text-center">Año 3</TableHeaderCell>
                      <TableHeaderCell className="text-center">Año 4</TableHeaderCell>
                      <TableHeaderCell className="text-center">Año 5</TableHeaderCell>
                      <TableHeaderCell className="w-20 text-center">Toler.</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {module.indicators.map((indicator) => {
                      const requiresDual = requiresDualTemplate ?? false;
                      const hasDirtyRows = indicator.isDirtyGT || indicator.isDirtyGI;
                      const disabled = !isDraft || !isAdmin;

                      // GT row (always shown)
                      const gtRow = (
                        <TableRow key={`${indicator.indicatorId}-GT`} className={indicator.isDirtyGT ? 'bg-brand_accent/10' : ''}>
                          <TableCell rowSpan={requiresDual ? 2 : 1} className="min-w-[14rem]">
                            <div className="flex items-center gap-2">
                              {hasDirtyRows && <span className={PUNTO_CAMBIOS} title="Cambios sin guardar" />}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1 font-semibold text-brand_primary">
                                  {indicator.indicatorCode && (
                                    <span className="mr-1 rounded bg-gray-100 px-1 font-mono text-xs">
                                      {indicator.indicatorCode}
                                    </span>
                                  )}
                                  <span className="truncate">{indicator.indicatorName}</span>
                                  {indicator.indicatorCategory === 'profundidad' && indicator.levelDescriptors && (
                                    <button
                                      type="button"
                                      onClick={() => setExpandedDescriptors(prev => prev === indicator.indicatorId ? null : indicator.indicatorId)}
                                      className="ml-1 flex-none rounded text-gray-600 hover:text-brand_primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
                                      aria-label={`Ver descriptores de nivel para ${indicator.indicatorName}`}
                                      aria-expanded={expandedDescriptors === indicator.indicatorId}
                                    >
                                      <Info className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                                {expandedDescriptors === indicator.indicatorId && indicator.levelDescriptors && (
                                  <div className="mt-2 grid gap-1.5 rounded border-l-4 border-brand_accent bg-gray-50 p-2 text-xs font-normal">
                                    {(['level0', 'level1', 'level2', 'level3', 'level4'] as const).map((key, level) => {
                                      const desc = indicator.levelDescriptors?.[key];
                                      return desc ? (
                                        <div key={key} className="flex items-start gap-2">
                                          <span className="w-4 font-semibold text-brand_primary">{level}</span>
                                          <NivelMarca nivel={level} />
                                          <span className="text-gray-700">{desc}</span>
                                        </div>
                                      ) : null;
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            {requiresDual ? (
                              <Badge tone="accent" plain>GT</Badge>
                            ) : (
                              <Badge tone="neutral" plain>{palabraCategoria(indicator.indicatorCategory)}</Badge>
                            )}
                          </TableCell>
                          {YEARS.map((yearKey) => renderYearCell(module.moduleId, indicator, 'GT', yearKey, disabled))}
                          <TableCell className="text-center">
                            <select
                              value={indicator.expectationsGT.tolerance}
                              onChange={(e) => updateExpectation(
                                module.moduleId,
                                indicator.indicatorId,
                                'GT',
                                'tolerance',
                                parseInt(e.target.value, 10)
                              )}
                              disabled={!isDraft || !isAdmin}
                              className={SELECTOR_CHICO}
                            >
                              <option value="0">0</option>
                              <option value="1">1</option>
                              <option value="2">2</option>
                            </select>
                          </TableCell>
                        </TableRow>
                      );

                      // GI row (only for templates with dual expectations)
                      const giRow = requiresDual && indicator.expectationsGI ? (
                        <TableRow key={`${indicator.indicatorId}-GI`} className={indicator.isDirtyGI ? 'bg-brand_accent/10' : 'bg-gray-50'}>
                          <TableCell className="text-center">
                            <Badge tone="neutral" plain>GI</Badge>
                          </TableCell>
                          {YEARS.map((yearKey) => renderYearCell(module.moduleId, indicator, 'GI', yearKey, disabled))}
                          <TableCell className="text-center">
                            <select
                              value={indicator.expectationsGI.tolerance}
                              onChange={(e) => updateExpectation(
                                module.moduleId,
                                indicator.indicatorId,
                                'GI',
                                'tolerance',
                                parseInt(e.target.value, 10)
                              )}
                              disabled={!isDraft || !isAdmin}
                              className={SELECTOR_CHICO}
                            >
                              <option value="0">0</option>
                              <option value="1">1</option>
                              <option value="2">2</option>
                            </select>
                          </TableCell>
                        </TableRow>
                      ) : null;

                      return (
                        <React.Fragment key={indicator.indicatorId}>
                          {gtRow}
                          {giRow}
                        </React.Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </section>
            ))}
          </div>
        )}

        {/* The legend */}
        {moduleExpectations.length > 0 && (
          <section className={`${CAJA} grid gap-3 p-4`} data-testid="expectativas-leyenda">
            <h4 className="text-[0.875rem] font-bold text-brand_primary">Leyenda:</h4>

            {template?.requiresDualExpectations && (
              <div className="grid gap-2 border-b border-brand_primary/[0.12] pb-3">
                <p className={ETIQUETA}>Tipos de generación:</p>
                <div className={`flex flex-wrap gap-4 ${TEXTO_SUAVE}`}>
                  <div className="flex items-center gap-2">
                    <Badge tone="accent" plain>GT</Badge>
                    <span>Generacion Tractor (expectativas mas altas)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="neutral" plain>GI</Badge>
                    <span>Generacion Innova (expectativas adaptadas)</span>
                  </div>
                </div>
              </div>
            )}

            <p className={ETIQUETA}>Tipos de indicador:</p>
            <div className={`flex flex-wrap gap-4 ${TEXTO_SUAVE}`}>
              <div className="flex items-center gap-2">
                <Badge tone="neutral" plain>Cob</Badge>
                <span>Cobertura (Si/No implementado)</span>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="neutral" plain>Frec</Badge>
                <span>Frecuencia (minimo esperado por periodo)</span>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="neutral" plain>Prof</Badge>
                <span>Profundidad (niveles 0-4)</span>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="neutral" plain>Tras</Badge>
                <span>Traspaso (Se espera evidencia y mejoras ese ano)</span>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="neutral" plain>Det</Badge>
                <span>Detalle (Se espera que el evaluador complete la seleccion multiple ese ano)</span>
              </div>
            </div>
            <div className="border-t border-brand_primary/[0.12] pt-3">
              <p className={TEXTO_SUAVE}>
                <strong>Tolerancia:</strong> Número de niveles por debajo del esperado que se considera &quot;en camino&quot;.
                Por ejemplo, si el esperado es nivel 3 y tolerancia es 1, alcanzar nivel 2 se considera &quot;en camino&quot;.
              </p>
            </div>
          </section>
        )}
      </div>

      {/* X-10: unsaved changes (admin only) */}
      {hasChanges && isAdmin && (
        <Notice tone="warning" className="fixed bottom-4 right-4 z-20 items-center shadow-lg" data-testid="expectativas-cambios-sin-guardar">
          <span className="inline-flex flex-wrap items-center gap-3">
            <span>Hay cambios sin guardar</span>
            <Button variant="primary" size="sm" onClick={handleSaveAll} disabled={isSaving}>
              {isSaving ? 'Guardando...' : 'Guardar'}
            </Button>
          </span>
        </Notice>
      )}
    </>
  );
}
