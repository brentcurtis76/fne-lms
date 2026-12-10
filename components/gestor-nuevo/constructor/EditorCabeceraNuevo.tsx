import React from 'react';
import Link from 'next/link';
import { Archive, ArrowLeft, Copy, Edit2, History, Play, RotateCcw, Target, Trash2, Upload } from 'lucide-react';
import { Badge, Button, Card, Input, Notice, Textarea } from '../../ui/kit';
import { AREA_LABELS, ENTITY_LABELS } from '../../../types/assessment-builder';
import type { AssessmentTemplate } from '../../../types/assessment-builder';
import { ENLACE_QUIETO, ETIQUETA, TEXTO_SUAVE, TITULO_TARJETA, estadoTemplate } from './constructorNuevo';
import {
  ICONO_EDITOR,
  PREGUNTA_EN_LINEA,
  SECCION,
  type ModuloEditor,
  type PendingConfirm,
  type Setter,
  type TemplateForm,
  type UsageStats,
} from './editorNuevo';

/**
 * The head of the template editor (`/admin/assessment-builder/[templateId]`) in the new look (redesign, Gestor
 * de Cambio, release GC4, part C1): the way back to the list, the «registros en uso» notice, the template card
 * with its inline edit form, and the publishing bar with its inline questions and the publish step (kept inline,
 * D5). It draws the page's own state with the page's own setters and handlers (passed in, not rewritten) and
 * fetches nothing: the same words, conditions, test ids, `aria-*` and `title`s as today.
 */
export interface EditorCabeceraNuevoProps {
  template: AssessmentTemplate;
  isDraft: boolean;
  isArchived: boolean;
  canEdit: boolean;
  isAdmin: boolean;
  usageStats: UsageStats;
  /** The template's modules (the publish button is off while there are none). */
  modules: ModuloEditor[];
  // The inline edit form of the name and description.
  isEditingTemplate: boolean;
  setIsEditingTemplate: Setter<boolean>;
  templateForm: TemplateForm;
  setTemplateForm: Setter<TemplateForm>;
  isSaving: boolean;
  handleUpdateTemplate: () => void;
  openVersionHistory: () => void;
  // The inline questions, one at a time.
  pendingConfirm: PendingConfirm;
  executeConfirm: () => void;
  cancelConfirm: () => void;
  // Delete, restore, duplicate, archive.
  isDeleting: boolean;
  handleDelete: () => void;
  isArchiving: boolean;
  handleRestore: () => void;
  isDuplicating: boolean;
  confirmDuplicate: () => void;
  confirmArchive: () => void;
  // The publish step.
  isPublishing: boolean;
  handlePublish: () => void;
  publishStep: null | 'confirm';
  setPublishStep: Setter<null | 'confirm'>;
  /** The line under «¿Publicar este template?», worked out by the page (`publishDeliveryPreviewText(deliveryPreview)`). */
  deliveryPreviewText: string;
  executePublish: () => void;
}

/** One inline question in place of the button that asked it: the answer «yes» and «Cancelar». */
function PreguntaEnLinea({
  pregunta,
  variant,
  executeConfirm,
  cancelConfirm,
}: {
  pregunta: string;
  variant: 'danger' | 'primary';
  executeConfirm: () => void;
  cancelConfirm: () => void;
}) {
  return (
    <span className={PREGUNTA_EN_LINEA}>
      <Button variant={variant} size="sm" onClick={executeConfirm}>
        {pregunta}
      </Button>
      <Button variant="quiet" size="sm" onClick={cancelConfirm}>
        Cancelar
      </Button>
    </span>
  );
}

export default function EditorCabeceraNuevo(props: EditorCabeceraNuevoProps) {
  const {
    template,
    isDraft,
    isArchived,
    canEdit,
    isAdmin,
    usageStats,
    modules,
    isEditingTemplate,
    setIsEditingTemplate,
    templateForm,
    setTemplateForm,
    isSaving,
    handleUpdateTemplate,
    openVersionHistory,
    pendingConfirm,
    executeConfirm,
    cancelConfirm,
    isDeleting,
    handleDelete,
    isArchiving,
    handleRestore,
    isDuplicating,
    confirmDuplicate,
    confirmArchive,
    isPublishing,
    handlePublish,
    publishStep,
    setPublishStep,
    deliveryPreviewText,
    executePublish,
  } = props;
  const statusStyle = estadoTemplate(template.status);
  const calibracion = `/admin/assessment-builder/${template.id}/expectations`;

  const botonEliminar = (
    <Button variant="danger-outline" onClick={handleDelete} disabled={isDeleting} title="Eliminar template">
      <Trash2 className="h-4 w-4" />
      {isDeleting ? 'Eliminando...' : 'Eliminar'}
    </Button>
  );

  const preguntaDuplicar = (
    <PreguntaEnLinea pregunta="¿Confirmar?" variant="primary" executeConfirm={executeConfirm} cancelConfirm={cancelConfirm} />
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5" data-testid="editor-cabecera-nuevo">
      {/* Back button */}
      <div>
        <Link href="/admin/assessment-builder" className={ENLACE_QUIETO}>
          <ArrowLeft className="h-4 w-4" />
          Volver a la lista
        </Link>
      </div>

      {/* E-4: a published template with answers */}
      {!isDraft && usageStats?.hasResponses && (
        <Notice tone="warning">
          <h4 className="font-semibold">
            Este template tiene registros en uso
          </h4>
          <p className="mt-1">
            Hay {usageStats.instanceCount} registro{usageStats.instanceCount !== 1 ? 's' : ''} asignado{usageStats.instanceCount !== 1 ? 's' : ''} con {usageStats.responseCount} respuesta{usageStats.responseCount !== 1 ? 's' : ''} registrada{usageStats.responseCount !== 1 ? 's' : ''}.
            Los cambios que realices afectarán a los nuevos registros. Las respuestas existentes mantendrán su snapshot actual.
          </p>
        </Notice>
      )}

      {/* E-5: the template card */}
      <Card className={SECCION} leading>
        <div className="flex items-start justify-between gap-3 border-b border-brand_primary/[0.12] px-[18px] py-4">
          <div className="min-w-0 flex-1">
            {isEditingTemplate ? (
              <div className="grid gap-4">
                <div className="grid gap-1.5">
                  <label className={ETIQUETA}>Nombre</label>
                  <Input
                    type="text"
                    value={templateForm.name}
                    onChange={(e) => setTemplateForm({ ...templateForm, name: e.target.value })}
                  />
                </div>
                <div className="grid gap-1.5">
                  <label className={ETIQUETA}>Descripción</label>
                  <Textarea
                    value={templateForm.description}
                    onChange={(e) => setTemplateForm({ ...templateForm, description: e.target.value })}
                    rows={2}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="default" size="sm" onClick={handleUpdateTemplate} disabled={isSaving}>
                    {isSaving ? 'Guardando...' : 'Guardar'}
                  </Button>
                  <Button
                    variant="quiet"
                    size="sm"
                    onClick={() => {
                      setIsEditingTemplate(false);
                      setTemplateForm({ name: template.name, description: template.description || '' });
                    }}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-2 flex flex-wrap items-center gap-3">
                  <h2 className={TITULO_TARJETA}>{template.name}</h2>
                  <Badge tone={statusStyle.tone} data-testid="template-status-badge">
                    {statusStyle.label}
                  </Badge>
                </div>
                {template.description && (
                  <p className={`mb-2 ${TEXTO_SUAVE}`}>{template.description}</p>
                )}
                <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${TEXTO_SUAVE}`}>
                  <span>Vía de Evolución: {AREA_LABELS[template.area]}</span>
                  <span>Versión: {template.version}</span>
                </div>
              </>
            )}
          </div>
          {!isEditingTemplate && (
            <div className="flex items-center gap-1.5">
              {canEdit && (
                <button
                  onClick={() => setIsEditingTemplate(true)}
                  aria-label="Editar información del template"
                  className={ICONO_EDITOR}
                  title="Editar información"
                >
                  <Edit2 className="h-4 w-4" />
                </button>
              )}
              <button
                onClick={openVersionHistory}
                aria-label="Ver historial de versiones"
                className={ICONO_EDITOR}
                title="Historial de versiones"
              >
                <History className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Publishing Actions: E-6 draft, E-8 archived, E-9 published */}
        <div className="flex flex-col gap-3 bg-brand_primary/[0.03] px-[18px] py-4 sm:flex-row sm:items-center sm:justify-between">
          {isDraft ? (
            <>
              <div className={`flex items-center gap-2 ${TEXTO_SUAVE}`}>
                <Edit2 className="h-4 w-4 flex-none" />
                <span>{isAdmin ? 'Modo edición - Puedes modificar el template' : 'Modo lectura - Solo visualización'}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && (
                  pendingConfirm?.key === 'delete-draft-template' ? (
                    <PreguntaEnLinea pregunta="¿Eliminar?" variant="danger" executeConfirm={executeConfirm} cancelConfirm={cancelConfirm} />
                  ) : (
                    botonEliminar
                  )
                )}
                <Button variant="outline" href={calibracion}>
                  <Target className="h-4 w-4" />
                  Calibración
                </Button>
                {isAdmin && (
                  publishStep === 'confirm' ? (
                    <span className={PREGUNTA_EN_LINEA}>
                      <span className="flex flex-col">
                        <span className="text-xs font-semibold text-brand_primary">¿Publicar este template?</span>
                        <span data-testid="publish-delivery-preview" className="text-xs text-gray-600">
                          {deliveryPreviewText}
                        </span>
                      </span>
                      <Button
                        variant="primary"
                        size="sm"
                        data-testid="publish-confirm-btn"
                        onClick={() => executePublish()}
                      >
                        Sí, publicar
                      </Button>
                      <Button
                        variant="quiet"
                        size="sm"
                        data-testid="publish-cancel-btn"
                        onClick={() => setPublishStep(null)}
                      >
                        Cancelar
                      </Button>
                    </span>
                  ) : (
                    <Button
                      variant="primary"
                      data-testid="publish-btn"
                      onClick={handlePublish}
                      disabled={isPublishing || modules.length === 0}
                      title={modules.length === 0 ? `Agrega ${ENTITY_LABELS.modules.toLowerCase()} e indicadores antes de publicar` : 'Publicar template'}
                    >
                      <Upload className="h-4 w-4" />
                      {isPublishing ? 'Publicando...' : 'Publicar'}
                    </Button>
                  )
                )}
              </div>
            </>
          ) : isArchived ? (
            <>
              <div className={`flex items-center gap-2 ${TEXTO_SUAVE}`}>
                <Archive className="h-4 w-4 flex-none" />
                <span>Template archivado v{template.version} - No disponible para nuevos registros</span>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2">
                  {botonEliminar}
                  <Button variant="primary" onClick={handleRestore} disabled={isArchiving}>
                    <RotateCcw className="h-4 w-4" />
                    {isArchiving ? 'Restaurando...' : 'Restaurar'}
                  </Button>
                  {pendingConfirm?.key === 'duplicate-template' ? (
                    preguntaDuplicar
                  ) : (
                    <Button variant="default" onClick={confirmDuplicate} disabled={isDuplicating}>
                      <Edit2 className="h-4 w-4" />
                      {isDuplicating ? 'Creando borrador...' : 'Editar (Nueva Versión)'}
                    </Button>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <div className={`flex flex-wrap items-center gap-2 ${TEXTO_SUAVE}`}>
                <Edit2 className="h-4 w-4 flex-none" />
                <span>{isAdmin ? `Template publicado v${template.version} - Puedes editar` : `Template publicado v${template.version} - Solo lectura`}</span>
                {usageStats?.hasResponses && (
                  <span className="text-xs">(con {usageStats.responseCount} respuestas)</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" href={`/demo/assessments/${template.id}`}>
                  <Play className="h-4 w-4" />
                  Probar Demo
                </Button>
                {isAdmin && (
                  pendingConfirm?.key === 'archive-template' ? (
                    <PreguntaEnLinea pregunta="¿Archivar?" variant="danger" executeConfirm={executeConfirm} cancelConfirm={cancelConfirm} />
                  ) : (
                    <Button variant="quiet" onClick={confirmArchive} disabled={isArchiving} title="Archivar template">
                      <Archive className="h-4 w-4" />
                      {isArchiving ? 'Archivando...' : 'Archivar'}
                    </Button>
                  )
                )}
                <Button variant="outline" href={calibracion}>
                  <Target className="h-4 w-4" />
                  Calibración
                </Button>
                {isAdmin && (
                  pendingConfirm?.key === 'duplicate-template' ? (
                    preguntaDuplicar
                  ) : (
                    <Button variant="outline" onClick={confirmDuplicate} disabled={isDuplicating} title="Crear copia borrador">
                      <Copy className="h-4 w-4" />
                      {isDuplicating ? 'Duplicando...' : 'Duplicar'}
                    </Button>
                  )
                )}
              </div>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
