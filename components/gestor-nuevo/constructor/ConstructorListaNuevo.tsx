import React from 'react';
import Link from 'next/link';
import { Archive, ClipboardList, Copy, Edit2, Eye, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  buttonClasses,
  type ConfirmDialogProps,
} from '../../ui/kit';
import { AREA_LABELS } from '../../../types/assessment-builder';
import type { AssessmentTemplate, Grade } from '../../../types/assessment-builder';
import ConfirmarEliminarDialogoNuevo from './ConfirmarEliminarDialogoNuevo';
import {
  ACCIONES,
  AVISO_INTERIOR,
  AVISO_TITULO,
  CAJA_AVISO,
  ESTRELLA,
  ETIQUETA,
  PAGINA_CONSTRUCTOR,
  PESTANA,
  PESTANA_ACTIVA,
  PESTANA_OTRA,
  PESTANAS,
  TEXTO_SUAVE,
  estadoTemplate,
  type EstadoConstructor,
} from './constructorNuevo';

/**
 * The «Constructor de Registros» list (`/admin/assessment-builder`) in the new look (redesign, Gestor de
 * Cambio, release GC4, part A), drawn only for an account that chose it. It draws the page's own state with
 * the page's own handlers and setters (passed in, not rewritten) and fetches nothing: the same words, tabs,
 * filters, actions and conditions as today. Differences of form only: a `PageHeader`, the vía rules in a
 * card, the kit's table (a card per template on a phone), status badges, the two pop-ups as kit dialogs that
 * cannot be dismissed (as today), and the two questions of the browser as the kit's confirm window, which
 * the page renders here (`confirmDialog`).
 */

/** One line of the vía rules card, worked out by the page (the vía's word and who answers it). */
export interface ViaFila {
  area: string;
  label: string;
  target: string;
}

/** The delete-with-data pop-up's state (the page's `deleteConfirmation`). */
export interface ConfirmacionEliminar {
  template: AssessmentTemplate;
  counts?: {
    instances: number;
    responses: number;
    snapshots: number;
    modules: number;
  };
}

export interface ConstructorListaNuevoProps {
  estado: EstadoConstructor;
  /** Every template of the tab (the header's count and the empty state read it). */
  templates: AssessmentTemplate[];
  /** The templates after today's search filter, as the page works it out. */
  filteredTemplates: AssessmentTemplate[];
  loading: boolean;
  isAdmin: boolean;
  activeTab: 'active' | 'archived';
  setActiveTab: (tab: 'active' | 'archived') => void;
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  statusFilter: string;
  setStatusFilter: (value: string) => void;
  areaFilter: string;
  setAreaFilter: (value: string) => void;
  /** The vía rules card's lines, or `null` while the rules are not loaded. */
  viaRows: ViaFila[] | null;
  isDeleting: string | null;
  isArchiving: string | null;
  handleDelete: (template: AssessmentTemplate) => void;
  handleArchive: (template: AssessmentTemplate) => void;
  handleRestore: (template: AssessmentTemplate) => void;
  openDuplicateModal: (template: AssessmentTemplate) => void;
  deleteConfirmation: ConfirmacionEliminar | null;
  setDeleteConfirmation: (value: ConfirmacionEliminar | null) => void;
  executeDelete: (templateId: string, confirm?: boolean) => void;
  duplicateModal: { template: AssessmentTemplate } | null;
  duplicateName: string;
  setDuplicateName: (value: string) => void;
  duplicateGradeId: number | '';
  setDuplicateGradeId: (value: number | '') => void;
  duplicateIsSchoolVia: boolean;
  duplicateReady: boolean;
  isDuplicating: boolean;
  grades: Grade[];
  closeDuplicateModal: () => void;
  handleDuplicate: () => void;
  /** The kit's confirm window of the two questions (`useConfirm` in the page). */
  confirmDialog: React.ReactElement<ConfirmDialogProps>;
}

const ICONO = buttonClasses({ variant: 'quiet', iconOnly: true });
const ICONO_PELIGRO = buttonClasses({ variant: 'danger-outline', iconOnly: true });

/**
 * Draws the page's confirm window (send-back 1, point 2). The page keeps `useConfirm` while only this view draws
 * its window, so when the view goes away with a question open (the look leaves «nuevo» without an answer, for
 * instance when the session changes in another tab) the question is answered «no» here, as «Cancelar» answers it:
 * the page's handler returns and sends nothing, and the question is not there when the view comes back. Only a
 * ref to the window drawn last and one cleanup; no state, no request.
 */
function VentanaPregunta({ ventana }: { ventana: React.ReactElement<ConfirmDialogProps> }) {
  const ultima = React.useRef(ventana);
  ultima.current = ventana;
  React.useEffect(
    () => () => {
      const { open, onCancel } = ultima.current.props;
      if (open) onCancel();
    },
    []
  );
  return ventana;
}

export default function ConstructorListaNuevo(p: ConstructorListaNuevoProps) {
  // L-1: the role check has not ended.
  if (p.estado === 'cargando') {
    return (
      <div className={PAGINA_CONSTRUCTOR} data-testid="constructor-lista-cargando">
        <LoadingBlock label="Cargando..." />
      </div>
    );
  }

  // L-2: neither admin nor consultor.
  if (p.estado === 'denegado') {
    return (
      <div className={CAJA_AVISO}>
        <div className={AVISO_INTERIOR} data-testid="constructor-lista-denegado">
          <h1 className={AVISO_TITULO}>Acceso Denegado</h1>
          <p className="text-gray-700">No tienes permiso para acceder al Constructor de Registros.</p>
          <Button variant="default" href="/dashboard">
            Ir al Panel
          </Button>
        </div>
      </div>
    );
  }

  const { templates, filteredTemplates, activeTab, isAdmin } = p;

  return (
    <div className={PAGINA_CONSTRUCTOR} data-testid="constructor-lista-nuevo">
      <PageHeader
        icon={<ClipboardList className="h-6 w-6" />}
        title="Constructor de Registros"
        description={`${templates.length} template${templates.length !== 1 ? 's' : ''}`}
        searchValue={p.searchQuery}
        onSearchChange={p.setSearchQuery}
        searchPlaceholder="Buscar templates..."
      />

      {/* Tabs drawn by hand: the same two buttons in a nav, nothing added (D7). */}
      <nav className={PESTANAS}>
        <button
          onClick={() => p.setActiveTab('active')}
          className={`${PESTANA} ${activeTab === 'active' ? PESTANA_ACTIVA : PESTANA_OTRA}`}
        >
          Activos
        </button>
        <button
          onClick={() => p.setActiveTab('archived')}
          className={`${PESTANA} ${activeTab === 'archived' ? PESTANA_ACTIVA : PESTANA_OTRA}`}
        >
          <Archive className="h-4 w-4" />
          Archivados
        </button>
      </nav>

      {/* Who answers each vía (read-only; rules change only by a reviewed update) */}
      {activeTab === 'active' && p.viaRows && (
        <Card className="grid gap-2 px-[18px] py-4" data-testid="via-rules-card">
          <h2 className={ETIQUETA}>Quién responde cada vía</h2>
          <ul className="grid grid-cols-1 gap-x-6 text-[0.8125rem] sm:grid-cols-2">
            {p.viaRows.map((row) => (
              <li key={row.area} className="flex justify-between gap-3 border-b border-brand_primary/[0.08] py-1.5">
                <span className="text-brand_primary">{row.label}</span>
                <span className="text-gray-600">{row.target}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-gray-600">
            El responsable del equipo directivo se elige por escuela en Contexto Transversal. Para cambiar quién
            responde una vía, contacte al equipo técnico: solo es posible mientras la vía no tenga templates
            publicados.
          </p>
        </Card>
      )}

      {/* Filters and Create Button */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-3">
          <Select value={p.statusFilter} onChange={(e) => p.setStatusFilter(e.target.value)} className="sm:w-56">
            <option value="">Todos los estados</option>
            <option value="draft">Borrador</option>
            <option value="published">Publicado</option>
          </Select>

          <Select value={p.areaFilter} onChange={(e) => p.setAreaFilter(e.target.value)} className="sm:w-56">
            <option value="">Todas las áreas</option>
            {Object.entries(AREA_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </div>

        {activeTab === 'active' && isAdmin && (
          <Button variant="primary" href="/admin/assessment-builder/create" data-testid="create-template-btn">
            <Plus className="h-4 w-4" />
            Nuevo Template
          </Button>
        )}
      </div>

      {/* Templates List */}
      {p.loading ? (
        <Card>
          <LoadingBlock label="Cargando templates..." />
        </Card>
      ) : filteredTemplates.length === 0 ? (
        <Card>
          {activeTab === 'archived' ? (
            <EmptyState
              icon={<Archive strokeWidth={1.25} />}
              title="No hay templates archivados"
              description="Los templates archivados aparecerán aquí"
            />
          ) : (
            <EmptyState
              icon={<ClipboardList strokeWidth={1.25} />}
              title={templates.length === 0 ? 'No hay templates todavía' : 'No se encontraron templates'}
              description={
                templates.length === 0
                  ? '¡Comienza creando tu primer template de registro!'
                  : 'Intenta con otros términos de búsqueda o filtros'
              }
              action={
                templates.length === 0 && isAdmin ? (
                  <Button variant="primary" href="/admin/assessment-builder/create">
                    <Plus className="h-4 w-4" />
                    Crear Template
                  </Button>
                ) : undefined
              }
            />
          )}
        </Card>
      ) : (
        <Table stackOnPhone>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Nombre</TableHeaderCell>
              <TableHeaderCell>Área</TableHeaderCell>
              <TableHeaderCell>Versión</TableHeaderCell>
              <TableHeaderCell>Estado</TableHeaderCell>
              <TableHeaderCell>Actualizado</TableHeaderCell>
              <TableHeaderCell align="right">Acciones</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredTemplates.map((template) => {
              const statusStyle = estadoTemplate(template.status);
              const soloVer = template.is_archived || !isAdmin;
              return (
                <TableRow key={template.id}>
                  <TableCell primary>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-brand_primary">{template.name}</span>
                      {template.grade && <Badge tone="neutral" plain>{template.grade.name}</Badge>}
                    </div>
                    {template.description && (
                      <div className={`max-w-xs truncate ${TEXTO_SUAVE}`}>{template.description}</div>
                    )}
                  </TableCell>
                  <TableCell label="Área">{AREA_LABELS[template.area]}</TableCell>
                  <TableCell label="Versión">
                    <span className="text-gray-600">{template.version}</span>
                  </TableCell>
                  <TableCell label="Estado">
                    <Badge tone={statusStyle.tone} data-testid="template-status-badge">
                      {statusStyle.label}
                    </Badge>
                  </TableCell>
                  <TableCell label="Actualizado">
                    <span className="text-gray-600">{new Date(template.updated_at).toLocaleDateString('es-CL')}</span>
                  </TableCell>
                  <TableCell label="Acciones" align="right">
                    <div className={ACCIONES}>
                      {/* View/Edit button - Eye for archived or consultor, Pencil for admin draft/published */}
                      <Link href={`/admin/assessment-builder/${template.id}`} className={ICONO} title={soloVer ? 'Ver' : 'Editar'}>
                        {soloVer ? <Eye className="h-4 w-4" /> : <Edit2 className="h-4 w-4" />}
                      </Link>

                      {/* Duplicate button - for non-archived templates (admin only) */}
                      {isAdmin && !template.is_archived && (
                        <button onClick={() => p.openDuplicateModal(template)} className={ICONO} title="Duplicar">
                          <Copy className="h-4 w-4" />
                        </button>
                      )}

                      {/* Archive button - for published, non-archived templates (admin only) */}
                      {isAdmin && template.status === 'published' && !template.is_archived && (
                        <button
                          onClick={() => p.handleArchive(template)}
                          disabled={p.isArchiving === template.id}
                          className={ICONO}
                          title="Archivar"
                        >
                          <Archive className="h-4 w-4" />
                        </button>
                      )}

                      {/* Restore button - for archived templates (admin only) */}
                      {isAdmin && template.is_archived && (
                        <button
                          onClick={() => p.handleRestore(template)}
                          disabled={p.isArchiving === template.id}
                          className={ICONO}
                          title="Restaurar"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                      )}

                      {/* Delete button - for draft templates OR archived templates (admin only) */}
                      {isAdmin && (template.status === 'draft' || template.is_archived) && (
                        <button
                          onClick={() => p.handleDelete(template)}
                          disabled={p.isDeleting === template.id}
                          className={ICONO_PELIGRO}
                          title="Eliminar"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      {/* Delete Confirmation Modal: not dismissable, as today (D4). */}
      <ConfirmarEliminarDialogoNuevo
        open={p.deleteConfirmation !== null}
        question={
          <>
            ¿Estás seguro de eliminar el template <strong>&quot;{p.deleteConfirmation?.template.name}&quot;</strong>?
          </>
        }
        counts={p.deleteConfirmation?.counts}
        busy={!!p.deleteConfirmation && p.isDeleting === p.deleteConfirmation.template.id}
        onCancel={() => p.setDeleteConfirmation(null)}
        onConfirm={() => {
          if (p.deleteConfirmation) p.executeDelete(p.deleteConfirmation.template.id, true);
        }}
        data-testid="assessment-builder-delete-confirm"
      />

      {/* Duplicate Template Modal: not dismissable, as today (D4). */}
      <Dialog
        open={p.duplicateModal !== null}
        onClose={p.closeDuplicateModal}
        dismissable={false}
        title="Duplicar Template"
        data-testid="assessment-builder-duplicate"
        footer={
          <>
            <Button variant="outline" onClick={p.closeDuplicateModal} disabled={p.isDuplicating}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={p.handleDuplicate} disabled={p.isDuplicating || !p.duplicateReady}>
              {p.isDuplicating ? 'Duplicando...' : 'Duplicar Template'}
            </Button>
          </>
        }
      >
        <p>
          Se creará una copia del template <strong>&quot;{p.duplicateModal?.template.name}&quot;</strong> con todos sus módulos, indicadores y expectativas.
        </p>

        <Field label={<>Nombre del nuevo template <span className={ESTRELLA}>*</span></>}>
          <Input
            id="duplicate-name"
            value={p.duplicateName}
            onChange={(e) => p.setDuplicateName(e.target.value)}
            placeholder="Nombre del template"
          />
        </Field>

        {/* Grade selector: only for vías assigned to the course docente */}
        {p.duplicateIsSchoolVia ? (
          <p className={TEXTO_SUAVE}>
            Esta vía se asigna a una persona del equipo directivo de cada escuela: la copia no lleva nivel.
          </p>
        ) : (
          <Field
            label={<>Nivel <span className={ESTRELLA}>*</span></>}
            help="Puede ser el mismo nivel que el original o diferente."
          >
            <Select
              id="duplicate-grade"
              value={p.duplicateGradeId}
              onChange={(e) => p.setDuplicateGradeId(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">Selecciona un nivel</option>
              {p.grades.map((grade) => (
                <option key={grade.id} value={grade.id}>
                  {grade.name} {grade.is_always_gt ? '(GT)' : ''}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </Dialog>

      <VentanaPregunta ventana={p.confirmDialog} />
    </div>
  );
}
