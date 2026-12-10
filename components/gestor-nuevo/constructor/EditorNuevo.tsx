import React from 'react';
import { ClipboardList } from 'lucide-react';
import { Button, LoadingBlock, PageHeader } from '../../ui/kit';
import { ENTITY_LABELS } from '../../../types/assessment-builder';
import type { AssessmentTemplate } from '../../../types/assessment-builder';
import { AVISO_INTERIOR, AVISO_TITULO, CAJA_AVISO, PAGINA_CONSTRUCTOR } from './constructorNuevo';
import EditorCabeceraNuevo, { type EditorCabeceraNuevoProps } from './EditorCabeceraNuevo';
import EditorObjetivosNuevo, { type EditorObjetivosNuevoProps } from './EditorObjetivosNuevo';
import EditorDemoNuevo, { type EditorDemoNuevoProps } from './EditorDemoNuevo';
import ObjetivoDialogoNuevo, { type ObjetivoDialogoNuevoProps } from './ObjetivoDialogoNuevo';
import ModuloDialogoNuevo, { type ModuloDialogoNuevoProps } from './ModuloDialogoNuevo';
import IndicadorDialogoNuevo, { type IndicadorDialogoNuevoProps } from './IndicadorDialogoNuevo';
import VersionesDialogoNuevo, { type VersionesDialogoNuevoProps } from './VersionesDialogoNuevo';
import VistaPreviaNuevo, { type VistaPreviaNuevoProps } from './VistaPreviaNuevo';
import ConfirmarEliminarDialogoNuevo from './ConfirmarEliminarDialogoNuevo';

/**
 * The template editor (`/admin/assessment-builder/[templateId]`) in the new look (redesign, Gestor de Cambio,
 * release GC4, part C2b), drawn only for an account that chose it: the frame of the page's body. It picks the
 * page's state as the page's own early returns do (`estado`, worked out by the page with today's conditions in
 * today's order), and in the main state draws the header, the three section views of part C1 and the six
 * pop-ups (five of part C2a, the delete confirm of part A). It holds no state and fetches nothing: every value,
 * setter and handler is the page's own, passed through unchanged, so a restore (which sends the page back to its
 * loading state and remounts this tree) loses nothing.
 */

/** Which of today's returns the page is at: loading, denied, not found, the editor. */
export type EstadoEditor = 'cargando' | 'denegado' | 'no-encontrado' | 'principal';

/** The delete confirm of a template that holds data (pop-up 6), as the page holds it. */
export interface EliminarEditorProps {
  /** `showDeleteConfirm && deleteConfirmData` (today's condition). */
  open: boolean;
  counts?: { instances: number; responses: number; snapshots: number; modules: number } | null;
  busy: boolean;
  /** Today's «Cancelar»: both states cleared (copied in the page). */
  onCancel: () => void;
  /** Today's «Eliminar Permanentemente»: `executeDelete(true)`. */
  onConfirm: () => void;
}

export interface EditorNuevoProps {
  estado: EstadoEditor;
  /** The template (only in the main state). */
  template: AssessmentTemplate | null;
  cabecera: Omit<EditorCabeceraNuevoProps, 'template'>;
  objetivos: EditorObjetivosNuevoProps;
  demo: Omit<EditorDemoNuevoProps, 'template'>;
  objetivo: ObjetivoDialogoNuevoProps;
  modulo: ModuloDialogoNuevoProps;
  indicador: IndicadorDialogoNuevoProps;
  versiones: VersionesDialogoNuevoProps;
  vistaPrevia: VistaPreviaNuevoProps;
  eliminar: EliminarEditorProps;
}

export default function EditorNuevo({
  estado,
  template,
  cabecera,
  objetivos,
  demo,
  objetivo,
  modulo,
  indicador,
  versiones,
  vistaPrevia,
  eliminar,
}: EditorNuevoProps) {
  // E-1: the session, the roles or the template still loading (also after a restore).
  if (estado === 'cargando') {
    return (
      <div className={PAGINA_CONSTRUCTOR} data-testid="editor-cargando">
        <LoadingBlock label="Cargando..." />
      </div>
    );
  }

  // E-2: neither admin nor consultor.
  if (estado === 'denegado') {
    return (
      <div className={CAJA_AVISO}>
        <div className={AVISO_INTERIOR} data-testid="editor-denegado">
          <h1 className={AVISO_TITULO}>Acceso Denegado</h1>
          <p className="text-gray-700">No tienes permiso para editar templates de registro.</p>
          <Button variant="default" href="/dashboard">
            Ir al Panel
          </Button>
        </div>
      </div>
    );
  }

  // E-3: no template.
  if (estado === 'no-encontrado' || !template) {
    return (
      <div className={CAJA_AVISO}>
        <div className={AVISO_INTERIOR} data-testid="editor-no-encontrado">
          <h1 className={AVISO_TITULO}>Template no encontrado</h1>
          <Button variant="default" href="/admin/assessment-builder">
            Volver a la lista
          </Button>
        </div>
      </div>
    );
  }

  // The preview opens when its indicators arrive (the page's `openModulePreview`), so it can come up over a kit
  // pop-up opened in the meantime. The page's Escape handler closes the preview first; the kit pop-ups under it
  // are then not dismissable (no Escape, veil or X of their own), so one Escape closes one pop-up, as today.
  const bajoVistaPrevia = vistaPrevia.isPreviewOpen && Boolean(vistaPrevia.previewModule);

  return (
    <>
      <div className={PAGINA_CONSTRUCTOR} data-testid="editor-nuevo">
        <PageHeader icon={<ClipboardList className="h-6 w-6" />} title="Constructor de Registros" description={template.name} />

        {/* E-4 to E-10: the way back, the notice, the card, the publishing bar */}
        <EditorCabeceraNuevo template={template} {...cabecera} />

        {/* E-11: the tree */}
        <EditorObjetivosNuevo {...objetivos} />

        {/* E-12: demo access (the view applies today's condition) */}
        <EditorDemoNuevo template={template} {...demo} />
      </div>

      {/* E-13: the six pop-ups */}
      <ObjetivoDialogoNuevo {...objetivo} dismissable={!bajoVistaPrevia} />
      <ModuloDialogoNuevo {...modulo} dismissable={!bajoVistaPrevia} />
      <IndicadorDialogoNuevo {...indicador} dismissable={!bajoVistaPrevia} />
      <VersionesDialogoNuevo {...versiones} dismissable={!bajoVistaPrevia} />
      <VistaPreviaNuevo {...vistaPrevia} />
      <ConfirmarEliminarDialogoNuevo
        open={eliminar.open}
        question={
          <>
            ¿Estás seguro de eliminar el template <strong>&quot;{template.name}&quot;</strong>?
          </>
        }
        counts={eliminar.counts}
        modulesLabel={ENTITY_LABELS.modules.toLowerCase()}
        busy={eliminar.busy}
        onCancel={eliminar.onCancel}
        onConfirm={eliminar.onConfirm}
        data-testid="editor-eliminar-confirmar"
      />
    </>
  );
}
