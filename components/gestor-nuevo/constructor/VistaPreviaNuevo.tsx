import React from 'react';
import { X } from 'lucide-react';
import { Badge, Notice } from '../../ui/kit';
import { CATEGORY_LABELS } from '../../../types/assessment-builder';
import { NivelMarca } from '../NivelMarca';
import { TEXTO_SUAVE } from './constructorNuevo';
import type { IndicadorEditor, ModuloEditor, Setter } from './editorNuevo';

/**
 * The editor's «Vista Previa del Evaluador» in the new look (redesign, Gestor de Cambio, release GC4, part C2a).
 * As gc4.md D4 rules it keeps a hand-made shell, restyled with tokens: a fixed veil that closes it on a click,
 * the window with today's `role="dialog"`, `aria-modal` and `aria-labelledby="preview-modal-title"`, and today's
 * close button «Cerrar vista previa» that takes the first focus. No focus trap and no scroll lock are added; the
 * page's own Escape handler closes it, as today. Inside: the module as the evaluator sees it, the category as a
 * neutral badge, the instructions and the closing note as neutral notices, a nameless `NivelMarca` beside each
 * level digit (gc4.md D6), the «Cobertura» gate with today's answers on the page's setter. No state of its own,
 * no fetch (the page loads the indicators before it opens it).
 */
export interface VistaPreviaNuevoProps {
  isPreviewOpen: boolean;
  setIsPreviewOpen: Setter<boolean>;
  previewModule: ModuloEditor | null;
  previewCoberturaAnswer: boolean | null;
  setPreviewCoberturaAnswer: Setter<boolean | null>;
}

/** The veil over the page, and the box that centres the window on it. */
const CAPA = 'fixed inset-0 z-50 overflow-y-auto';
const CENTRO = 'flex min-h-screen items-center justify-center px-4 pb-20 pt-4 sm:p-0';
const VELO = 'fixed inset-0 bg-brand_primary/[0.62]';
/** The window: as the kit's wide dialog, yellow line on top. */
const VENTANA =
  'relative my-8 inline-block max-h-[85vh] w-full max-w-[760px] overflow-y-auto rounded-lg border-t-[3px] border-brand_accent bg-white text-left align-middle shadow-xl';
const CABEZA = 'flex items-start justify-between gap-4 px-5 pb-3 pt-[18px]';
const TITULO =
  'font-mont text-[1.0625rem] font-extrabold uppercase leading-[1.4] tracking-[0.06em] text-brand_primary';
const CERRAR =
  'grid h-8 w-8 flex-none place-content-center rounded-full text-gray-600 transition-colors hover:bg-brand_primary/[0.08] hover:text-brand_primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent motion-reduce:transition-none';
const CUERPO = 'grid gap-4 px-5 pb-5 pt-1 text-brand_primary';
const INDICADOR = 'grid gap-2 rounded border border-brand_primary/[0.12] p-4';
/** A sample field the evaluator would fill (disabled here). */
const MUESTRA =
  'rounded border border-brand_gray_medium bg-gray-100 px-2 py-1 text-sm text-gray-600 placeholder:text-gray-600';
const OPCION = 'flex items-center gap-2 text-sm text-brand_primary';

export default function VistaPreviaNuevo({
  isPreviewOpen,
  setIsPreviewOpen,
  previewModule,
  previewCoberturaAnswer,
  setPreviewCoberturaAnswer,
}: VistaPreviaNuevoProps) {
  if (!(isPreviewOpen && previewModule)) return null;
  return (
    <div className={CAPA} data-testid="vista-previa-nuevo">
      <div className={CENTRO}>
        <div className={VELO} data-testid="vista-previa-nuevo-velo" onClick={() => setIsPreviewOpen(false)} />

        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-modal-title"
          className={VENTANA}
        >
          <div className={CABEZA}>
            <div className="grid min-w-0 gap-1">
              <h3 id="preview-modal-title" className={TITULO}>Vista Previa del Evaluador</h3>
              <p className={TEXTO_SUAVE}>Así verá esta práctica quien complete el registro</p>
            </div>
            <button
              onClick={() => setIsPreviewOpen(false)}
              aria-label="Cerrar vista previa"
              autoFocus
              className={CERRAR}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className={CUERPO}>
            <div className="grid gap-1">
              <h4 className="text-lg font-extrabold text-brand_primary">{previewModule.name}</h4>
              {previewModule.description && (
                <p className={TEXTO_SUAVE}>{previewModule.description}</p>
              )}
            </div>

            {previewModule.instructions && (
              <Notice tone="neutral">
                {previewModule.instructions}
              </Notice>
            )}

            <div className="grid gap-4">
              {!previewModule.indicatorsLoaded ? (
                <p className={`${TEXTO_SUAVE} italic`}>Cargando indicadores...</p>
              ) : (previewModule.indicators || []).length === 0 ? (
                <p className={`${TEXTO_SUAVE} italic`}>Esta práctica aún no tiene indicadores.</p>
              ) : (
                (() => {
                  const sorted = [...(previewModule.indicators || [])].sort((a, b) => a.displayOrder - b.displayOrder);
                  return (
                    <>
                      {sorted.map((indicator, idx) => {
                        const isFirstIndicator = idx === 0;

                        // Gate logic: non-first indicators only show if cobertura = Sí
                        if (!isFirstIndicator) {
                          if (previewCoberturaAnswer === null) return null;
                          if (previewCoberturaAnswer === false) return null;
                        }

                        return (
                          <div key={indicator.id} className={INDICADOR}>
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge tone="neutral">
                                {CATEGORY_LABELS[indicator.category]}
                              </Badge>
                              {indicator.code && (
                                <span className="rounded bg-gray-100 px-1 font-mono text-xs text-gray-600">{indicator.code}</span>
                              )}
                            </div>
                            <h5 className="font-semibold text-brand_primary">{indicator.name}</h5>
                            {indicator.description && (
                              <p className={TEXTO_SUAVE}>{indicator.description}</p>
                            )}

                            <div className="mt-1">
                              {indicator.category === 'cobertura' && (
                                <div className="flex gap-4">
                                  <label className={`${OPCION} cursor-pointer`}>
                                    <input
                                      type="radio"
                                      name={`preview-${indicator.id}`}
                                      checked={previewCoberturaAnswer === true}
                                      onChange={() => setPreviewCoberturaAnswer(true)}
                                    /> Sí
                                  </label>
                                  <label className={`${OPCION} cursor-pointer`}>
                                    <input
                                      type="radio"
                                      name={`preview-${indicator.id}`}
                                      checked={previewCoberturaAnswer === false}
                                      onChange={() => setPreviewCoberturaAnswer(false)}
                                    /> No
                                  </label>
                                </div>
                              )}
                              {indicator.category === 'frecuencia' && (
                                <input type="number" disabled placeholder="Valor" className={`w-24 ${MUESTRA}`} />
                              )}
                              {indicator.category === 'profundidad' && (
                                <div className="grid gap-2">
                                  {([0, 1, 2, 3, 4] as const).map(level => {
                                    const descriptorKey = `level${level}Descriptor` as keyof IndicadorEditor;
                                    const desc = indicator[descriptorKey] as string | undefined;
                                    return desc ? (
                                      <label key={level} className="flex items-start gap-2 text-sm text-brand_primary">
                                        <input type="radio" disabled name={`preview-prof-${indicator.id}`} className="mt-1" />
                                        <NivelMarca nivel={level} />
                                        <span><strong>{level}:</strong> {desc}</span>
                                      </label>
                                    ) : null;
                                  })}
                                </div>
                              )}
                              {indicator.category === 'traspaso' && (
                                <div className="grid gap-3">
                                  <div className="grid gap-1">
                                    <label className="block text-sm font-semibold text-brand_primary">
                                      Adjunte link a carpeta con evidencia de sus respuestas
                                    </label>
                                    <input type="url" disabled placeholder="https://..." className={`w-full ${MUESTRA}`} />
                                    <p className="text-xs text-gray-600">El archivo enlazado debe ser accesible para cualquier persona con el link</p>
                                  </div>
                                  <div className="grid gap-1">
                                    <label className="block text-sm font-semibold text-brand_primary">
                                      Mejoras sugeridas
                                    </label>
                                    <textarea disabled placeholder="¿Con la experiencia adquirida, qué mejoras sugieres...?" className={`w-full ${MUESTRA}`} rows={3} />
                                  </div>
                                </div>
                              )}
                              {indicator.category === 'detalle' && (
                                <div className="grid gap-2">
                                  <p className="text-xs text-gray-600">Selecciona todas las que aplican:</p>
                                  {(indicator.detalleOptions || []).map((opt, optIdx) => (
                                    <label key={optIdx} className={OPCION}>
                                      <input type="checkbox" disabled className="h-4 w-4 rounded border-brand_gray_medium" />
                                      {opt}
                                    </label>
                                  ))}
                                  {(!indicator.detalleOptions || indicator.detalleOptions.length === 0) && (
                                    <p className="text-xs italic text-gray-600">Sin opciones definidas</p>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {previewCoberturaAnswer === null && sorted.length > 1 && (
                        <div className={`py-3 text-center italic ${TEXTO_SUAVE}`}>
                          Seleccione Sí o No para ver cómo se comporta el registro
                        </div>
                      )}
                      {previewCoberturaAnswer === false && (
                        <div className="grid gap-1 rounded border border-brand_primary/[0.12] bg-gray-50 p-4 text-center">
                          <p className="text-sm text-gray-600">Esta práctica no se implementa en este establecimiento</p>
                          <p className="text-xs text-gray-600">Los demás indicadores no se mostrarán al evaluador</p>
                        </div>
                      )}
                    </>
                  );
                })()
              )}
            </div>

            <Notice tone="neutral" className="text-xs">
              <strong>Comportamiento real:</strong> El primer indicador (Cobertura) actúa como filtro.
              Pruebe seleccionando Sí o No arriba para ver cómo cambia la vista del evaluador.
            </Notice>
          </div>
        </div>
      </div>
    </div>
  );
}
