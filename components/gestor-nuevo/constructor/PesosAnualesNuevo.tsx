import React from 'react';
import { AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { Badge, Button } from '../../ui/kit';
import { ETIQUETA } from './constructorNuevo';
import {
  CAJA,
  CAJA_CABEZA,
  CAMPO_PESO,
  PUNTO_CAMBIOS,
  palabraCategoria,
  type ModuleExpectations,
  type WeightObjective,
} from './expectativasNuevo';

/**
 * «Distribución de Pesos» of «Calibración» in the new look (redesign, Gestor de Cambio, release GC4, part B):
 * the per-year weights box, drawn from the page's own state with the page's own setters and handlers (passed
 * in), fetching nothing. The same words, conditions, year tabs (by hand, with today's `role`, ids and `aria-*`,
 * nothing added), copy menu, totals, `aria-label`s and `title`s as today; today's state-only inline handlers
 * are copied as they are. Shown by the page's view only when the template has processes.
 */
type Setter<T> = React.Dispatch<React.SetStateAction<T>>;

export interface PesosAnualesNuevoProps {
  isDraft: boolean;
  isAdmin: boolean;
  moduleExpectations: ModuleExpectations[];
  isWeightDistributorOpen: boolean;
  setIsWeightDistributorOpen: Setter<boolean>;
  weightsDirtyByYear: Record<number, boolean>;
  setWeightsDirtyByYear: Setter<Record<number, boolean>>;
  selectedWeightYear: number;
  setSelectedWeightYear: Setter<number>;
  showCopyDropdown: boolean;
  setShowCopyDropdown: Setter<boolean>;
  yearWeightsExplicit: Record<number, boolean>;
  yearWeights: Record<number, WeightObjective[]>;
  setYearWeights: Setter<Record<number, WeightObjective[]>>;
  expandedWeightObjective: string | null;
  setExpandedWeightObjective: Setter<string | null>;
  expandedWeightModule: string | null;
  setExpandedWeightModule: Setter<string | null>;
  isSavingWeights: boolean;
  handleCopyFromYear: (sourceYear: number) => void;
  handleSaveYearWeights: () => Promise<void> | void;
  /** The page's even split (largest remainder). */
  distributeEquitably: (count: number) => number[];
  /** The page's sum of a group's weights. */
  weightSum: (items: Array<{ weight: number }>) => number;
}

/** «Total: n%»: success when the group sums 100 (±0.5), as today's colour said. */
function Total({ sum }: { sum: number }) {
  return (
    <Badge tone={Math.abs(sum - 100) <= 0.5 ? 'success' : 'warning'} plain>
      Total: {sum}%
    </Badge>
  );
}

const TAB =
  'relative rounded-full border px-3 py-1.5 font-mont text-[0.625rem] font-bold uppercase tracking-[0.12em] transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent focus-visible:ring-offset-2';
const TAB_ACTIVA = 'border-brand_accent bg-brand_accent text-brand_primary';
const TAB_OTRA = 'border-brand_primary/20 bg-white text-gray-600 hover:border-brand_primary/50 hover:text-brand_primary';

export default function PesosAnualesNuevo({
  isDraft,
  isAdmin,
  moduleExpectations,
  isWeightDistributorOpen,
  setIsWeightDistributorOpen,
  weightsDirtyByYear,
  setWeightsDirtyByYear,
  selectedWeightYear,
  setSelectedWeightYear,
  showCopyDropdown,
  setShowCopyDropdown,
  yearWeightsExplicit,
  yearWeights,
  setYearWeights,
  expandedWeightObjective,
  setExpandedWeightObjective,
  expandedWeightModule,
  setExpandedWeightModule,
  isSavingWeights,
  handleCopyFromYear,
  handleSaveYearWeights,
  distributeEquitably,
  weightSum,
}: PesosAnualesNuevoProps) {
  const currentYearObjs = yearWeights[selectedWeightYear] || [];
  return (
    <section className={CAJA} data-testid="pesos-anuales-nuevo">
      <div className={CAJA_CABEZA}>
        <button
          type="button"
          onClick={() => setIsWeightDistributorOpen(prev => !prev)}
          className="flex flex-1 items-center gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
          aria-expanded={isWeightDistributorOpen}
          aria-controls="weight-distributor-panel"
        >
          <span className={ETIQUETA}>Distribución de Pesos</span>
          {Object.values(weightsDirtyByYear).some(Boolean) && (
            <span className={PUNTO_CAMBIOS} title="Cambios sin guardar" aria-label="Cambios sin guardar" />
          )}
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsWeightDistributorOpen(prev => !prev)}
            className="rounded p-1 text-brand_primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent focus-visible:ring-offset-1"
            aria-label={isWeightDistributorOpen ? 'Cerrar distribución de pesos' : 'Abrir distribución de pesos'}
          >
            {isWeightDistributorOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {isWeightDistributorOpen && (
        <div id="year-weight-panel" role="tabpanel" aria-labelledby={`year-tab-${selectedWeightYear}`} className="grid gap-4 p-4">
          {/* The year tabs, by hand (gc4.md D7), and the year's actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Año de transformación">
              {[1, 2, 3, 4, 5].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  role="tab"
                  id={`year-tab-${yr}`}
                  aria-selected={selectedWeightYear === yr}
                  aria-controls="year-weight-panel"
                  onClick={() => setSelectedWeightYear(yr)}
                  className={`${TAB} ${selectedWeightYear === yr ? TAB_ACTIVA : TAB_OTRA}`}
                >
                  Año {yr}
                  {weightsDirtyByYear[yr] && (
                    <span
                      className={`absolute -right-1 -top-1 h-2 w-2 rounded-full border border-white ${selectedWeightYear === yr ? 'bg-brand_primary' : 'bg-brand_accent'}`}
                      title="Cambios sin guardar"
                    />
                  )}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {/* Copy from year menu */}
              <div className="relative">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCopyDropdown(prev => !prev)}
                  disabled={!isDraft || !isAdmin}
                >
                  Copiar de...
                  <ChevronDown className="h-3 w-3" />
                </Button>
                {showCopyDropdown && (
                  <div className="absolute right-0 top-10 z-10 min-w-28 overflow-hidden rounded-lg border border-brand_primary/[0.12] bg-white shadow-lg">
                    {[1, 2, 3, 4, 5]
                      .filter((yr) => yr !== selectedWeightYear)
                      .map((yr) => (
                        <button
                          key={yr}
                          type="button"
                          onClick={() => handleCopyFromYear(yr)}
                          className="w-full px-3 py-2 text-left text-[0.8125rem] text-brand_primary hover:bg-brand_primary/[0.07] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
                        >
                          Año {yr}
                          {!yearWeightsExplicit[yr] && (
                            <span className="ml-1 italic text-gray-600">(predeterminado)</span>
                          )}
                        </button>
                      ))}
                  </div>
                )}
              </div>
              {isDraft && isAdmin && weightsDirtyByYear[selectedWeightYear] && (
                <Button variant="primary" size="sm" onClick={() => handleSaveYearWeights()} disabled={isSavingWeights}>
                  {isSavingWeights ? 'Guardando...' : `Guardar Año ${selectedWeightYear}`}
                </Button>
              )}
            </div>
          </div>

          {/* Unsaved changes of the year shown */}
          {weightsDirtyByYear[selectedWeightYear] && (
            <div className="flex items-center gap-2 rounded border border-l-4 border-brand_accent_hover/40 border-l-brand_accent_hover bg-amber-100 px-3 py-2 text-[0.8125rem] text-brand_primary">
              <AlertCircle className="h-3.5 w-3.5 flex-none" />
              <span>Cambios sin guardar para Año {selectedWeightYear}</span>
            </div>
          )}

          {/* Level 1: processes (of the year shown) */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[0.875rem] font-bold text-brand_primary">Procesos Generativos</h4>
              <div className="flex items-center gap-3">
                <Total sum={weightSum(currentYearObjs)} />
                {isDraft && isAdmin && currentYearObjs.length > 1 && (
                  <Button
                    variant="quiet"
                    size="sm"
                    onClick={() => {
                      const percents = distributeEquitably(currentYearObjs.length);
                      setYearWeights(prev => ({
                        ...prev,
                        [selectedWeightYear]: (prev[selectedWeightYear] || []).map((o, i) => ({ ...o, weight: percents[i] })),
                      }));
                      setWeightsDirtyByYear(prev => ({ ...prev, [selectedWeightYear]: true }));
                    }}
                  >
                    Distribuir equitativamente
                  </Button>
                )}
              </div>
            </div>
            <div className="grid gap-2">
              {currentYearObjs.map((obj) => (
                <div key={obj.id} className="overflow-hidden rounded-lg border border-brand_primary/[0.12]">
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-center gap-3 bg-gray-50 px-3 py-2 text-left hover:bg-brand_primary/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
                    onClick={() => setExpandedWeightObjective(prev => prev === obj.id ? null : obj.id)}
                    aria-expanded={expandedWeightObjective === obj.id}
                  >
                    <div className="flex flex-1 items-center gap-2">
                      {expandedWeightObjective === obj.id ? <ChevronUp className="h-3.5 w-3.5 text-gray-600" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-600" />}
                      <span className="text-[0.8125rem] font-semibold text-brand_primary">{obj.name}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={obj.weight}
                        disabled={!isDraft || !isAdmin || currentYearObjs.length === 1}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(100, parseInt(e.target.value) || 0));
                          setYearWeights(prev => ({
                            ...prev,
                            [selectedWeightYear]: (prev[selectedWeightYear] || []).map(o => o.id === obj.id ? { ...o, weight: val } : o),
                          }));
                          setWeightsDirtyByYear(prev => ({ ...prev, [selectedWeightYear]: true }));
                        }}
                        aria-label={`Peso de ${obj.name} (%) Año ${selectedWeightYear}`}
                        className={CAMPO_PESO}
                      />
                      <span className="text-xs text-gray-600">%</span>
                    </div>
                  </button>

                  {/* Level 2: practices */}
                  {expandedWeightObjective === obj.id && obj.modules.length > 0 && (
                    <div className="grid gap-2 border-t border-brand_primary/[0.08] p-3">
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <h5 className={ETIQUETA}>Practicas Generativas</h5>
                        <div className="flex items-center gap-3">
                          <Total sum={weightSum(obj.modules)} />
                          {isDraft && isAdmin && obj.modules.length > 1 && (
                            <Button
                              variant="quiet"
                              size="sm"
                              onClick={() => {
                                const percents = distributeEquitably(obj.modules.length);
                                setYearWeights(prev => ({
                                  ...prev,
                                  [selectedWeightYear]: (prev[selectedWeightYear] || []).map(o => o.id === obj.id
                                    ? { ...o, modules: o.modules.map((m, mi) => ({ ...m, weight: percents[mi] })) }
                                    : o
                                  ),
                                }));
                                setWeightsDirtyByYear(prev => ({ ...prev, [selectedWeightYear]: true }));
                              }}
                            >
                              Distribuir equitativamente
                            </Button>
                          )}
                        </div>
                      </div>
                      {obj.modules.map((mod) => (
                        <div key={mod.id} className="overflow-hidden rounded border border-brand_primary/[0.08]">
                          <button
                            type="button"
                            className="flex w-full cursor-pointer items-center gap-3 bg-white px-3 py-2 text-left hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
                            onClick={() => setExpandedWeightModule(prev => prev === mod.id ? null : mod.id)}
                            aria-expanded={expandedWeightModule === mod.id}
                          >
                            <div className="flex flex-1 items-center gap-2">
                              {expandedWeightModule === mod.id ? <ChevronUp className="h-3 w-3 text-gray-600" /> : <ChevronDown className="h-3 w-3 text-gray-600" />}
                              <span className="text-[0.8125rem] text-brand_primary">{mod.name}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="1"
                                value={mod.weight}
                                disabled={!isDraft || !isAdmin || obj.modules.length === 1}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => {
                                  const val = Math.max(0, Math.min(100, parseInt(e.target.value) || 0));
                                  setYearWeights(prev => ({
                                    ...prev,
                                    [selectedWeightYear]: (prev[selectedWeightYear] || []).map(o => o.id === obj.id
                                      ? { ...o, modules: o.modules.map(m => m.id === mod.id ? { ...m, weight: val } : m) }
                                      : o
                                    ),
                                  }));
                                  setWeightsDirtyByYear(prev => ({ ...prev, [selectedWeightYear]: true }));
                                }}
                                aria-label={`Peso de ${mod.name} (%) Año ${selectedWeightYear}`}
                                className={CAMPO_PESO}
                              />
                              <span className="text-xs text-gray-600">%</span>
                            </div>
                          </button>

                          {/* Level 3: indicators */}
                          {expandedWeightModule === mod.id && mod.indicators.length > 0 && (
                            <div className="border-t border-brand_primary/[0.08] px-3 pb-2">
                              <div className="my-1 flex flex-wrap items-center justify-between gap-2">
                                <h6 className={ETIQUETA}>Indicadores</h6>
                                <div className="flex items-center gap-3">
                                  <Total sum={weightSum(mod.indicators)} />
                                  {isDraft && isAdmin && mod.indicators.length > 1 && (
                                    <Button
                                      variant="quiet"
                                      size="sm"
                                      onClick={() => {
                                        const percents = distributeEquitably(mod.indicators.length);
                                        setYearWeights(prev => ({
                                          ...prev,
                                          [selectedWeightYear]: (prev[selectedWeightYear] || []).map(o => o.id === obj.id
                                            ? {
                                                ...o, modules: o.modules.map(m => m.id === mod.id
                                                  ? { ...m, indicators: m.indicators.map((ind, ii) => ({ ...ind, weight: percents[ii] })) }
                                                  : m
                                                )
                                              }
                                            : o
                                          ),
                                        }));
                                        setWeightsDirtyByYear(prev => ({ ...prev, [selectedWeightYear]: true }));
                                      }}
                                    >
                                      Distribuir equitativamente
                                    </Button>
                                  )}
                                </div>
                              </div>
                              {mod.indicators.map((ind) => {
                                // Whether this indicator has an expectation for the year shown (today's check)
                                const hasExpectation = moduleExpectations.some(m =>
                                  m.indicators.some(i => {
                                    if (i.indicatorId !== ind.id) return false;
                                    const yearKey = `year${selectedWeightYear}` as 'year1' | 'year2' | 'year3' | 'year4' | 'year5';
                                    return i.expectationsGT[yearKey] !== null;
                                  })
                                );
                                const isInactive = !hasExpectation;

                                return (
                                  <div
                                    key={ind.id}
                                    className={`flex items-center gap-3 border-b border-brand_primary/[0.06] py-1.5 last:border-0 ${isInactive ? 'opacity-50' : ''}`}
                                    title={isInactive ? `Sin expectativa para Año ${selectedWeightYear} — no participará en el registro` : undefined}
                                  >
                                    <div className="flex min-w-0 flex-1 items-center gap-2">
                                      <Badge tone="neutral" plain className="flex-none">
                                        {palabraCategoria(ind.category)}
                                      </Badge>
                                      <span className="truncate text-[0.8125rem] text-brand_primary">{ind.name}</span>
                                      {isInactive && (
                                        <span className="flex-none text-xs italic text-gray-600">(sin expectativa)</span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="1"
                                        value={ind.weight}
                                        disabled={!isDraft || !isAdmin || mod.indicators.length === 1}
                                        onChange={(e) => {
                                          const val = Math.max(0, Math.min(100, parseInt(e.target.value) || 0));
                                          setYearWeights(prev => ({
                                            ...prev,
                                            [selectedWeightYear]: (prev[selectedWeightYear] || []).map(o => o.id === obj.id
                                              ? {
                                                  ...o, modules: o.modules.map(m => m.id === mod.id
                                                    ? { ...m, indicators: m.indicators.map(i => i.id === ind.id ? { ...i, weight: val } : i) }
                                                    : m
                                                  )
                                                }
                                              : o
                                            ),
                                          }));
                                          setWeightsDirtyByYear(prev => ({ ...prev, [selectedWeightYear]: true }));
                                        }}
                                        aria-label={`Peso de ${ind.name} (%) Año ${selectedWeightYear}`}
                                        className={CAMPO_PESO}
                                      />
                                      <span className="text-xs text-gray-600">%</span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
