import React from 'react';
import { ChevronDown, ChevronUp, ClipboardList, Edit2, Eye, GripVertical, Lock, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState } from '../../ui/kit';
import { CATEGORY_LABELS, ENTITY_LABELS } from '../../../types/assessment-builder';
import { TEXTO_SUAVE, TITULO_TARJETA } from './constructorNuevo';
import {
  ACCIONES_FILA,
  AGARRE,
  BOTON_AGREGAR,
  FILA_ARBOL,
  NOMBRE_FILA,
  TITULO_FILA,
  ICONO_EDITOR,
  ICONO_EDITOR_PELIGRO,
  PREGUNTA_EN_LINEA,
  SECCION,
  type IndicadorEditor,
  type ModuloEditor,
  type ObjetivoEditor,
  type PendingConfirm,
  type Setter,
} from './editorNuevo';

/**
 * The editor's tree (objectives, their modules, the modules' indicators) in the new look (redesign, Gestor de
 * Cambio, release GC4, part C1). It draws the page's own state with the page's own setters, openers and inline
 * questions (passed in, not rewritten) and fetches nothing: the same words, conditions, test ids, `aria-*` and
 * `title`s as today. The objective's open/close is today's handler copied as it is, on the page's setter.
 */
export interface EditorObjetivosNuevoProps {
  objectives: ObjetivoEditor[];
  setObjectives: Setter<ObjetivoEditor[]>;
  modules: ModuloEditor[];
  canEdit: boolean;
  openObjectiveModal: (objective?: ObjetivoEditor) => void;
  openModuleModal: (objectiveId?: string, module?: ModuloEditor) => void;
  openIndicatorModal: (moduleId: string, indicator?: IndicadorEditor) => void;
  toggleModuleExpand: (moduleId: string) => void;
  openModulePreview: (module: ModuloEditor) => void;
  // The inline questions, one at a time.
  pendingConfirm: PendingConfirm;
  executeConfirm: () => void;
  cancelConfirm: () => void;
  confirmDeleteObjective: (objective: ObjetivoEditor) => void;
  confirmDeleteModule: (module: ModuloEditor) => void;
  confirmDeleteIndicator: (moduleId: string, indicator: IndicadorEditor) => void;
}

/** «¿Eliminar?» and «Cancelar» in place of the delete button that asked. */
function PreguntaEliminar({ executeConfirm, cancelConfirm }: { executeConfirm: () => void; cancelConfirm: () => void }) {
  return (
    <span className={PREGUNTA_EN_LINEA}>
      <Button variant="danger" size="sm" onClick={executeConfirm}>
        ¿Eliminar?
      </Button>
      <Button variant="quiet" size="sm" onClick={cancelConfirm}>
        Cancelar
      </Button>
    </span>
  );
}

export default function EditorObjetivosNuevo(props: EditorObjetivosNuevoProps) {
  const {
    objectives,
    setObjectives,
    modules,
    canEdit,
    openObjectiveModal,
    openModuleModal,
    openIndicatorModal,
    toggleModuleExpand,
    openModulePreview,
    pendingConfirm,
    executeConfirm,
    cancelConfirm,
    confirmDeleteObjective,
    confirmDeleteModule,
    confirmDeleteIndicator,
  } = props;

  return (
    <Card className={SECCION} data-testid="editor-objetivos-nuevo">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand_primary/[0.12] px-[18px] py-4">
        <div>
          <h3 className={TITULO_TARJETA}>{ENTITY_LABELS.objectives}</h3>
          <p className={TEXTO_SUAVE}>{objectives.length} objetivo{objectives.length !== 1 ? 's' : ''}</p>
        </div>
        {canEdit && (
          <Button variant="default" className={BOTON_AGREGAR} data-testid="add-objective-btn" onClick={() => openObjectiveModal()}>
            <Plus className="h-4 w-4" />
            Agregar {ENTITY_LABELS.objective}
          </Button>
        )}
      </div>

      {objectives.length === 0 ? (
        <EmptyState
          headingLevel={4}
          icon={<ClipboardList strokeWidth={1.25} />}
          title={`Sin ${ENTITY_LABELS.objectives.toLowerCase()}`}
          description={`Agrega ${ENTITY_LABELS.objectives.toLowerCase()} para organizar las ${ENTITY_LABELS.modules.toLowerCase()} e indicadores que componen el registro`}
          action={
            canEdit ? (
              <Button variant="default" className={BOTON_AGREGAR} onClick={() => openObjectiveModal()}>
                <Plus className="h-4 w-4" />
                Agregar {ENTITY_LABELS.objective}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="divide-y divide-brand_primary/[0.12]">
          {objectives.map((objective, objIndex) => {
            // Get modules that belong to this objective
            const objectiveModules = modules.filter(m => m.objective_id === objective.id);

            return (
              <div key={objective.id} data-testid="objective-card" className="px-[18px] py-4">
                {/* Objective header */}
                <div className={FILA_ARBOL}>
                  <div className={AGARRE}>
                    <GripVertical className="h-5 w-5" />
                  </div>
                  <div className={TITULO_FILA}>
                    <button
                      onClick={() => setObjectives(prev =>
                        prev.map(o => o.id === objective.id ? { ...o, isExpanded: !o.isExpanded } : o)
                      )}
                      aria-expanded={objective.isExpanded ?? false}
                      aria-label={`${objective.isExpanded ? 'Contraer' : 'Expandir'} ${ENTITY_LABELS.objective.toLowerCase()}: ${objective.name}`}
                      className="flex w-full items-center gap-2 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
                    >
                      {objective.isExpanded ? (
                        <ChevronUp className="h-4 w-4 flex-none text-gray-600" />
                      ) : (
                        <ChevronDown className="h-4 w-4 flex-none text-gray-600" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-gray-600">#{objIndex + 1}</span>
                          <span className={`${NOMBRE_FILA} font-bold text-brand_primary`}>{objective.name}</span>
                          <Badge tone="neutral" plain>
                            {objectiveModules.length} {objectiveModules.length !== 1 ? ENTITY_LABELS.modules.toLowerCase() : ENTITY_LABELS.module.toLowerCase()}
                          </Badge>
                        </div>
                        {objective.description && (
                          <p className={`truncate ${TEXTO_SUAVE}`}>{objective.description}</p>
                        )}
                      </div>
                    </button>
                  </div>
                  {canEdit && (
                    <div className={ACCIONES_FILA}>
                      <button
                        onClick={() => openObjectiveModal(objective)}
                        aria-label={`Editar ${ENTITY_LABELS.objective.toLowerCase()}: ${objective.name}`}
                        className={ICONO_EDITOR}
                        title={`Editar ${ENTITY_LABELS.objective.toLowerCase()}`}
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                      {pendingConfirm?.key === `delete-objective-${objective.id}` ? (
                        <PreguntaEliminar executeConfirm={executeConfirm} cancelConfirm={cancelConfirm} />
                      ) : (
                        <button
                          onClick={() => confirmDeleteObjective(objective)}
                          aria-label={`Eliminar ${ENTITY_LABELS.objective.toLowerCase()}: ${objective.name}`}
                          className={ICONO_EDITOR_PELIGRO}
                          title={`Eliminar ${ENTITY_LABELS.objective.toLowerCase()}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Expanded objective content - shows acciones */}
                {objective.isExpanded && (
                  <div className="mt-4 sm:ml-10">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-brand_primary">
                        {ENTITY_LABELS.modules} ({objectiveModules.length})
                      </h4>
                      {canEdit && (
                        <Button
                          variant="default"
                          size="sm"
                          className={BOTON_AGREGAR}
                          onClick={() => openModuleModal(objective.id)}
                          data-testid="add-module-btn"
                        >
                          <Plus className="h-3 w-3" />
                          Agregar {ENTITY_LABELS.module}
                        </Button>
                      )}
                    </div>

                    {objectiveModules.length === 0 ? (
                      <p className={`rounded bg-brand_primary/[0.03] p-3 italic ${TEXTO_SUAVE}`}>
                        Sin {ENTITY_LABELS.modules.toLowerCase()}. {canEdit ? `Agrega ${ENTITY_LABELS.modules.toLowerCase()} usando el botón de arriba.` : ''}
                      </p>
                    ) : (
                      <div className="grid gap-2">
                        {objectiveModules.map((module, modIndex) => (
                          <div key={module.id} data-testid="module-card" className="overflow-hidden rounded-lg border border-brand_primary/[0.12]">
                            <div className={`${FILA_ARBOL} bg-brand_primary/[0.03] p-3`}>
                              <div className={AGARRE}>
                                <GripVertical className="h-4 w-4" />
                              </div>
                              <div className={TITULO_FILA}>
                                <button
                                  onClick={() => toggleModuleExpand(module.id)}
                                  className="flex w-full items-center gap-2 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
                                >
                                  {module.isExpanded ? (
                                    <ChevronUp className="h-3.5 w-3.5 flex-none text-gray-600" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5 flex-none text-gray-600" />
                                  )}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-semibold text-gray-600">#{modIndex + 1}</span>
                                      <span className={`${NOMBRE_FILA} text-sm font-semibold text-brand_primary`}>{module.name}</span>
                                    </div>
                                    {module.description && (
                                      <p className="truncate text-xs text-gray-600">{module.description}</p>
                                    )}
                                  </div>
                                </button>
                              </div>
                              <div className={ACCIONES_FILA}>
                                <button
                                  onClick={() => openModulePreview(module)}
                                  aria-label={`Vista previa del evaluador: ${module.name}`}
                                  className={ICONO_EDITOR}
                                  title="Vista previa del evaluador"
                                >
                                  <Eye className="h-4 w-4" />
                                </button>
                                {canEdit && (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      onClick={() => openModuleModal(objective.id, module)}
                                      aria-label={`Editar ${ENTITY_LABELS.module.toLowerCase()}: ${module.name}`}
                                      className={ICONO_EDITOR}
                                      title={`Editar ${ENTITY_LABELS.module.toLowerCase()}`}
                                    >
                                      <Edit2 className="h-4 w-4" />
                                    </button>
                                    {pendingConfirm?.key === `delete-module-${module.id}` ? (
                                      <PreguntaEliminar executeConfirm={executeConfirm} cancelConfirm={cancelConfirm} />
                                    ) : (
                                      <button
                                        onClick={() => confirmDeleteModule(module)}
                                        aria-label={`Eliminar ${ENTITY_LABELS.module.toLowerCase()}: ${module.name}`}
                                        className={ICONO_EDITOR_PELIGRO}
                                        title={`Eliminar ${ENTITY_LABELS.module.toLowerCase()}`}
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Expanded accion content - indicators */}
                            {module.isExpanded && (
                              <div className="p-3 sm:ml-8">
                                {module.instructions && (
                                  <div className="mb-3">
                                    <span className="text-xs font-semibold text-gray-600">Instrucciones:</span>
                                    <p className="text-sm text-brand_primary">{module.instructions}</p>
                                  </div>
                                )}

                                <div className="mt-2">
                                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                    <h5 className="text-xs font-bold text-brand_primary">
                                      {ENTITY_LABELS.indicators} ({(module.indicators || []).length})
                                    </h5>
                                    {canEdit && (
                                      <Button
                                        variant="default"
                                        size="sm"
                                        className={BOTON_AGREGAR}
                                        onClick={() => openIndicatorModal(module.id)}
                                        data-testid="add-indicator-btn"
                                      >
                                        <Plus className="h-3 w-3" />
                                        Agregar
                                      </Button>
                                    )}
                                  </div>

                                  {!module.indicatorsLoaded ? (
                                    <p className={TEXTO_SUAVE}>Cargando indicadores...</p>
                                  ) : (module.indicators || []).length === 0 ? (
                                    <p className="text-xs italic text-gray-600">
                                      Sin indicadores. {canEdit ? 'Agrega indicadores usando el botón de arriba.' : ''}
                                    </p>
                                  ) : (
                                    <div className="grid gap-1">
                                      {(module.indicators || []).map((indicator, indIndex) => {
                                        const isLockedCobertura = indicator.displayOrder === 1 && indicator.category === 'cobertura';
                                        return (
                                          <div
                                            key={indicator.id}
                                            data-testid="indicator-row"
                                            className="flex items-start justify-between gap-2 rounded border border-brand_primary/[0.08] bg-white p-2"
                                          >
                                            <div className="min-w-0 flex-1">
                                              <div className="flex flex-wrap items-center gap-2">
                                                <span className="text-xs text-gray-600">#{indIndex + 1}</span>
                                                {isLockedCobertura && (
                                                  <span title={`${ENTITY_LABELS.indicator} de cobertura bloqueado (primer ${ENTITY_LABELS.indicator.toLowerCase()})`}><Lock className="h-3 w-3 text-gray-600" /></span>
                                                )}
                                                {indicator.code && (
                                                  <span className="rounded bg-gray-100 px-1 font-mono text-xs">
                                                    {indicator.code}
                                                  </span>
                                                )}
                                                <span className={`${NOMBRE_FILA} text-xs font-semibold text-brand_primary`}>
                                                  {indicator.name}
                                                </span>
                                                <Badge tone="neutral" plain>
                                                  {CATEGORY_LABELS[indicator.category]}
                                                </Badge>
                                              </div>
                                            </div>
                                            {canEdit && (
                                              <div className="flex items-center gap-1.5">
                                                <button
                                                  onClick={() => openIndicatorModal(module.id, indicator)}
                                                  aria-label={`Editar indicador: ${indicator.name}`}
                                                  className={ICONO_EDITOR}
                                                  title="Editar indicador"
                                                >
                                                  <Edit2 className="h-4 w-4" />
                                                </button>
                                                {!isLockedCobertura && (
                                                  pendingConfirm?.key === `delete-indicator-${indicator.id}` ? (
                                                    <PreguntaEliminar executeConfirm={executeConfirm} cancelConfirm={cancelConfirm} />
                                                  ) : (
                                                    <button
                                                      onClick={() => confirmDeleteIndicator(module.id, indicator)}
                                                      aria-label={`Eliminar indicador: ${indicator.name}`}
                                                      className={ICONO_EDITOR_PELIGRO}
                                                      title="Eliminar indicador"
                                                    >
                                                      <Trash2 className="h-4 w-4" />
                                                    </button>
                                                  )
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
