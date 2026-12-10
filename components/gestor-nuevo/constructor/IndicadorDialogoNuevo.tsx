import React from 'react';
import { Plus, X } from 'lucide-react';
import { Button, Dialog, Field, Input, Select, Textarea } from '../../ui/kit';
import type { FrequencyUnit, IndicatorCategory } from '../../../types/assessment-builder';
import { ENTITY_LABELS, FREQUENCY_UNIT_LABELS, FREQUENCY_UNIT_OPTIONS } from '../../../types/assessment-builder';
import { NivelMarca } from '../NivelMarca';
import { ESTRELLA, TEXTO_SUAVE } from './constructorNuevo';
import { ICONO_EDITOR_PELIGRO, type IndicadorEditor, type Setter } from './editorNuevo';

/**
 * The editor's indicator pop-up in the new look (redesign, Gestor de Cambio, release GC4, part C2a): the kit's
 * wide dialog around the editor page's own state (gc4.md D4). Today's title, field ids, placeholders, hints,
 * options, `frequency-*` and `indicator-save-btn` test ids, and today's parts per category (frequency, the
 * «Traspaso» sample, the «Detalle» options, the level descriptors with a nameless `NivelMarca` beside each
 * unchanged label, gc4.md D6). The state-only handlers are today's, character for character, on the page's
 * setter. The frequency check is the page's (it stays there with its validator): the view only calls it, and
 * only while the category is «frecuencia», as today. Escape, the veil, the kit X «Cerrar» and «Cancelar» close
 * it through the page's setter. No state of its own, no fetch.
 */

/** The page's `indicatorForm`. */
export interface IndicatorForm {
  code: string;
  name: string;
  description: string;
  evaluationGuidance: string;
  category: IndicatorCategory;
  frequencyUnit: string;
  frequencyUnitOptions: FrequencyUnit[];
  frequencyMin: string;
  frequencyMax: string;
  frequencyStep: string;
  level0Descriptor: string;
  level1Descriptor: string;
  level2Descriptor: string;
  level3Descriptor: string;
  level4Descriptor: string;
  detalleOptions: string[];
}

/** What the page's frequency check returns (`validateFrequencyConfig(frequencyConfigFromForm())`). */
export interface FrequencyConfigCheck {
  valid: boolean;
  errors: string[];
}

export interface IndicadorDialogoNuevoProps {
  isIndicatorModalOpen: boolean;
  setIsIndicatorModalOpen: Setter<boolean>;
  editingIndicator: IndicadorEditor | null;
  isFirstIndicatorLocked: boolean;
  indicatorForm: IndicatorForm;
  setIndicatorForm: Setter<IndicatorForm>;
  isSaving: boolean;
  handleSaveIndicator: () => void;
  /** The page's `() => validateFrequencyConfig(frequencyConfigFromForm())` (E:2728). */
  checkFrequencyConfig: () => FrequencyConfigCheck;
  /**
   * `false` while the evaluator preview is drawn over this pop-up (send-back 1): Escape, the veil and the X are
   * then left to the preview, so one Escape closes one pop-up, the preview first, as today. Default `true`.
   */
  dismissable?: boolean;
}

/** A small label over a field without its own id (today's descriptors and the «Traspaso» sample). */
const ETIQUETA_PEQUENA = 'block text-xs font-semibold text-brand_primary';
/** A part of the form that only one category shows. */
const PARTE = 'grid gap-3 border-t border-brand_primary/[0.12] pt-4';
/** The title line of such a part. */
const TITULO_PARTE = 'text-sm font-semibold text-brand_primary';
/** The quiet words after a part's title. */
const NOTA_TITULO = 'ml-2 text-xs font-normal text-gray-600';
/** Today's red line under a part that is not filled. */
const ERROR_PARTE = 'text-xs text-red-600';
/** Today's amber line (the first indicator's lock, the frequency check). */
const AVISO_PARTE = 'text-xs text-amber-700';
/** A tick box with its words, drawn by hand as today (the box inside its label). */
const CASILLA = 'flex cursor-pointer items-center gap-2 rounded border border-brand_primary/[0.16] p-2 hover:bg-brand_primary/[0.04]';
const CASILLA_CAJA = 'h-4 w-4 rounded border-brand_gray_medium text-brand_primary focus:ring-brand_accent';

export default function IndicadorDialogoNuevo({
  isIndicatorModalOpen,
  setIsIndicatorModalOpen,
  editingIndicator,
  isFirstIndicatorLocked,
  indicatorForm,
  setIndicatorForm,
  isSaving,
  handleSaveIndicator,
  checkFrequencyConfig,
  dismissable = true,
}: IndicadorDialogoNuevoProps) {
  return (
    <Dialog
      open={isIndicatorModalOpen}
      onClose={() => setIsIndicatorModalOpen(false)}
      dismissable={dismissable}
      title={editingIndicator ? `Editar ${ENTITY_LABELS.indicator}` : `Nuevo ${ENTITY_LABELS.indicator}`}
      size="wide"
      data-testid="indicador-dialogo-nuevo"
      footer={
        <>
          <Button variant="quiet" onClick={() => setIsIndicatorModalOpen(false)}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={handleSaveIndicator} disabled={isSaving} data-testid="indicator-save-btn">
            {isSaving ? 'Guardando...' : editingIndicator ? 'Actualizar' : 'Crear'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={<>Nombre <span className={ESTRELLA}>*</span></>}>
          <Input
            id="indicator-name"
            type="text"
            value={indicatorForm.name}
            onChange={(e) => setIndicatorForm({ ...indicatorForm, name: e.target.value })}
            placeholder="Ej: Conocimiento de contextos"
          />
        </Field>
        <Field label="Código">
          <Input
            id="indicator-code"
            type="text"
            value={indicatorForm.code}
            onChange={(e) => setIndicatorForm({ ...indicatorForm, code: e.target.value })}
            placeholder="Ej: P1.1"
          />
        </Field>
      </div>

      <div className="grid gap-1.5">
        <Field label="Descripción">
          <Textarea
            id="indicator-description"
            value={indicatorForm.description}
            onChange={(e) => setIndicatorForm({ ...indicatorForm, description: e.target.value })}
            rows={2}
            placeholder="Descripción del indicador..."
          />
        </Field>
        <p className={TEXTO_SUAVE}>
          Aparece como texto de ayuda junto al indicador cuando el evaluador lo completa. Aclara qué se está midiendo.
        </p>
      </div>

      <div className="grid gap-1.5">
        <Field label="Orientaciones para interpretar el indicador">
          <Textarea
            id="indicator-evaluation-guidance"
            value={indicatorForm.evaluationGuidance}
            onChange={(e) => setIndicatorForm({ ...indicatorForm, evaluationGuidance: e.target.value })}
            rows={3}
            placeholder="Instrucciones para el LLM al interpretar este indicador en el informe..."
          />
        </Field>
        <p className={TEXTO_SUAVE}>
          Instrucciones para la IA al generar el informe a partir de las respuestas del registro. Ejemplo: &quot;Realizar esto más de una vez al año no es necesario — no señalar baja frecuencia como problema.&quot;
        </p>
      </div>

      <div className="grid gap-1.5">
        <Field label={<>Categoría <span className={ESTRELLA}>*</span></>}>
          <Select
            id="indicator-category"
            value={indicatorForm.category}
            onChange={(e) => setIndicatorForm({ ...indicatorForm, category: e.target.value as IndicatorCategory })}
            disabled={isFirstIndicatorLocked}
          >
            <option value="cobertura">Cobertura (Sí/No)</option>
            <option value="frecuencia">Frecuencia (Número)</option>
            <option value="profundidad">Profundidad (Niveles 0-4)</option>
            <option value="traspaso">Traspaso (Evidencia + Sugerencias)</option>
            {!isFirstIndicatorLocked && (
              <option value="detalle">Detalle (Selección múltiple)</option>
            )}
          </Select>
        </Field>
        {isFirstIndicatorLocked && (
          <p className={AVISO_PARTE}>
            El primer indicador de cada práctica siempre es de tipo Cobertura
          </p>
        )}
      </div>

      {indicatorForm.category === 'frecuencia' && (
        <div className={PARTE}>
          <div>
            <p className={TITULO_PARTE}>
              Períodos permitidos <span className={ESTRELLA}>*</span>
              <span className={NOTA_TITULO}>
                (selecciona al menos uno)
              </span>
            </p>
            <p className={TEXTO_SUAVE}>
              El docente podrá elegir entre estas opciones al responder
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {FREQUENCY_UNIT_OPTIONS.map((unit) => (
              <label key={unit} className={CASILLA}>
                <input
                  type="checkbox"
                  checked={indicatorForm.frequencyUnitOptions.includes(unit)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setIndicatorForm({
                        ...indicatorForm,
                        frequencyUnitOptions: [...indicatorForm.frequencyUnitOptions, unit],
                      });
                    } else {
                      const remaining = indicatorForm.frequencyUnitOptions.filter((u) => u !== unit);
                      setIndicatorForm({
                        ...indicatorForm,
                        frequencyUnitOptions: remaining,
                        // The default period must stay among the allowed ones.
                        frequencyUnit: indicatorForm.frequencyUnit === unit ? (remaining[0] ?? '') : indicatorForm.frequencyUnit,
                      });
                    }
                  }}
                  data-testid={`frequency-allowed-unit-${unit}`}
                  className={CASILLA_CAJA}
                />
                <span className="text-sm capitalize text-brand_primary">
                  Por {FREQUENCY_UNIT_LABELS[unit]}
                </span>
              </label>
            ))}
          </div>
          {indicatorForm.frequencyUnitOptions.length === 0 && (
            <p className={ERROR_PARTE}>
              Debes seleccionar al menos un período
            </p>
          )}

          <div className="grid gap-1.5">
            <Field label={<>Período por defecto <span className={ESTRELLA}>*</span></>}>
              <Select
                id="frequency-default-unit"
                data-testid="frequency-default-unit"
                value={indicatorForm.frequencyUnit}
                onChange={(e) => setIndicatorForm({ ...indicatorForm, frequencyUnit: e.target.value })}
              >
                {indicatorForm.frequencyUnitOptions.map((unit) => (
                  <option key={unit} value={unit}>
                    Por {FREQUENCY_UNIT_LABELS[unit]}
                  </option>
                ))}
              </Select>
            </Field>
            <p className={TEXTO_SUAVE}>
              Se muestra seleccionado al docente hasta que elija otro período permitido
            </p>
          </div>

          <div>
            <p className={TITULO_PARTE}>
              Rango de puntuación <span className={ESTRELLA}>*</span>
            </p>
            <p className={TEXTO_SUAVE}>
              El puntaje del indicador se normaliza entre el mínimo y el máximo. Requerido para publicar.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Valor mínimo">
              <Input
                id="frequency-min"
                data-testid="frequency-min"
                type="number"
                value={indicatorForm.frequencyMin}
                onChange={(e) => setIndicatorForm({ ...indicatorForm, frequencyMin: e.target.value })}
              />
            </Field>
            <Field label="Valor máximo">
              <Input
                id="frequency-max"
                data-testid="frequency-max"
                type="number"
                value={indicatorForm.frequencyMax}
                onChange={(e) => setIndicatorForm({ ...indicatorForm, frequencyMax: e.target.value })}
              />
            </Field>
            <Field label="Paso">
              <Input
                id="frequency-step"
                data-testid="frequency-step"
                type="number"
                min={0}
                value={indicatorForm.frequencyStep}
                onChange={(e) => setIndicatorForm({ ...indicatorForm, frequencyStep: e.target.value })}
              />
            </Field>
          </div>
          {(() => {
            const check = checkFrequencyConfig();
            return check.valid ? null : (
              <p className={AVISO_PARTE} data-testid="frequency-config-hint">
                Para publicar: {check.errors[0]}
              </p>
            );
          })()}
        </div>
      )}

      {indicatorForm.category === 'traspaso' && (
        <div className={PARTE}>
          <div>
            <p className={TITULO_PARTE}>Vista previa de campos Traspaso</p>
            <p className={TEXTO_SUAVE}>
              Los docentes verán estos dos campos al responder este indicador
            </p>
          </div>
          <div className="grid gap-3 rounded bg-brand_primary/[0.04] p-3">
            <div className="grid gap-1">
              <label className={ETIQUETA_PEQUENA}>
                Enlace de Evidencia (URL)
              </label>
              <Input type="text" disabled placeholder="https://..." />
            </div>
            <div className="grid gap-1">
              <label className={ETIQUETA_PEQUENA}>
                Sugerencias de Mejora
              </label>
              <Textarea disabled rows={2} placeholder="Describe las sugerencias de mejora..." />
            </div>
          </div>
        </div>
      )}

      {indicatorForm.category === 'detalle' && (
        <div className={PARTE}>
          <div>
            <p className={TITULO_PARTE}>
              Opciones de selección <span className={ESTRELLA}>*</span>
              <span className={NOTA_TITULO}>
                (mínimo 2, máximo 15)
              </span>
            </p>
            <p className={TEXTO_SUAVE}>
              El evaluador podrá marcar todas las que aplican
            </p>
          </div>
          <div className="grid gap-2">
            {indicatorForm.detalleOptions.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Input
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const newOptions = [...indicatorForm.detalleOptions];
                    newOptions[idx] = e.target.value;
                    setIndicatorForm({ ...indicatorForm, detalleOptions: newOptions });
                  }}
                  placeholder={`Opción ${idx + 1}`}
                  maxLength={200}
                  className="flex-1"
                />
                {indicatorForm.detalleOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      const newOptions = indicatorForm.detalleOptions.filter((_, i) => i !== idx);
                      setIndicatorForm({ ...indicatorForm, detalleOptions: newOptions });
                    }}
                    className={ICONO_EDITOR_PELIGRO}
                    aria-label="Eliminar opción"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {indicatorForm.detalleOptions.length < 15 && (
            <div>
              <Button
                variant="quiet"
                size="sm"
                onClick={() => {
                  setIndicatorForm({
                    ...indicatorForm,
                    detalleOptions: [...indicatorForm.detalleOptions, ''],
                  });
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar opción
              </Button>
            </div>
          )}
          {indicatorForm.detalleOptions.map(o => o.trim()).filter(o => o.length > 0).length < 2 && (
            <p className={ERROR_PARTE}>
              Debes ingresar al menos 2 opciones
            </p>
          )}
        </div>
      )}

      {indicatorForm.category === 'profundidad' && (
        <div className={PARTE}>
          <p className={TITULO_PARTE}>
            Descriptores de nivel <span className={ESTRELLA}>*</span>
            <span className={NOTA_TITULO}>
              (al menos uno requerido)
            </span>
          </p>
          <div className="grid gap-3">
            <div className="grid gap-1">
              <div className="flex items-center gap-2">
                <NivelMarca nivel={0} />
                <label className={ETIQUETA_PEQUENA}>
                  Nivel 0 - No implementado
                </label>
              </div>
              <Input
                type="text"
                value={indicatorForm.level0Descriptor}
                onChange={(e) => setIndicatorForm({ ...indicatorForm, level0Descriptor: e.target.value })}
                placeholder="Descriptor para nivel 0..."
              />
            </div>
            <div className="grid gap-1">
              <div className="flex items-center gap-2">
                <NivelMarca nivel={1} />
                <label className={ETIQUETA_PEQUENA}>
                  Nivel 1 - Inicial
                </label>
              </div>
              <Input
                type="text"
                value={indicatorForm.level1Descriptor}
                onChange={(e) => setIndicatorForm({ ...indicatorForm, level1Descriptor: e.target.value })}
                placeholder="Descriptor para nivel 1..."
              />
            </div>
            <div className="grid gap-1">
              <div className="flex items-center gap-2">
                <NivelMarca nivel={2} />
                <label className={ETIQUETA_PEQUENA}>
                  Nivel 2 - En desarrollo
                </label>
              </div>
              <Input
                type="text"
                value={indicatorForm.level2Descriptor}
                onChange={(e) => setIndicatorForm({ ...indicatorForm, level2Descriptor: e.target.value })}
                placeholder="Descriptor para nivel 2..."
              />
            </div>
            <div className="grid gap-1">
              <div className="flex items-center gap-2">
                <NivelMarca nivel={3} />
                <label className={ETIQUETA_PEQUENA}>
                  Nivel 3 - Consolidado
                </label>
              </div>
              <Input
                type="text"
                value={indicatorForm.level3Descriptor}
                onChange={(e) => setIndicatorForm({ ...indicatorForm, level3Descriptor: e.target.value })}
                placeholder="Descriptor para nivel 3..."
              />
            </div>
            <div className="grid gap-1">
              <div className="flex items-center gap-2">
                <NivelMarca nivel={4} />
                <label className={ETIQUETA_PEQUENA}>
                  Nivel 4 - Ejemplar
                </label>
              </div>
              <Input
                type="text"
                value={indicatorForm.level4Descriptor}
                onChange={(e) => setIndicatorForm({ ...indicatorForm, level4Descriptor: e.target.value })}
                placeholder="Descriptor para nivel 4..."
              />
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
