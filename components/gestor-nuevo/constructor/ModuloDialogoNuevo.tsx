import React from 'react';
import { Button, Dialog, Field, Input, Textarea } from '../../ui/kit';
import { ENTITY_LABELS } from '../../../types/assessment-builder';
import { ESTRELLA, TEXTO_SUAVE } from './constructorNuevo';
import type { ModuloEditor, Setter } from './editorNuevo';

/**
 * The editor's module («Práctica Generativa») pop-up in the new look (redesign, Gestor de Cambio, release GC4,
 * part C2a): the kit's dialog around the editor page's own state (gc4.md D4). Today's title, field ids,
 * placeholders, hints and buttons; the hints stay plain lines under their fields, as today (not linked to the
 * field). Escape, the veil, the kit X «Cerrar» and «Cancelar» close it through the page's setter. No state of
 * its own, no fetch.
 */

/** The page's `moduleForm`. */
export type ModuleForm = { name: string; description: string; instructions: string };

export interface ModuloDialogoNuevoProps {
  isModuleModalOpen: boolean;
  setIsModuleModalOpen: Setter<boolean>;
  editingModule: ModuloEditor | null;
  moduleForm: ModuleForm;
  setModuleForm: Setter<ModuleForm>;
  isSaving: boolean;
  handleSaveModule: () => void;
  /**
   * `false` while the evaluator preview is drawn over this pop-up (send-back 1): Escape, the veil and the X are
   * then left to the preview, so one Escape closes one pop-up, the preview first, as today. Default `true`.
   */
  dismissable?: boolean;
}

export default function ModuloDialogoNuevo({
  isModuleModalOpen,
  setIsModuleModalOpen,
  editingModule,
  moduleForm,
  setModuleForm,
  isSaving,
  handleSaveModule,
  dismissable = true,
}: ModuloDialogoNuevoProps) {
  return (
    <Dialog
      open={isModuleModalOpen}
      onClose={() => setIsModuleModalOpen(false)}
      dismissable={dismissable}
      title={editingModule ? `Editar ${ENTITY_LABELS.module}` : `Nueva ${ENTITY_LABELS.module}`}
      size="md"
      data-testid="modulo-dialogo-nuevo"
      footer={
        <>
          <Button variant="quiet" onClick={() => setIsModuleModalOpen(false)}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={handleSaveModule} disabled={isSaving}>
            {isSaving ? 'Guardando...' : editingModule ? 'Actualizar' : 'Crear'}
          </Button>
        </>
      }
    >
      <Field label={<>Nombre <span className={ESTRELLA}>*</span></>}>
        <Input
          id="module-name"
          type="text"
          value={moduleForm.name}
          onChange={(e) => setModuleForm({ ...moduleForm, name: e.target.value })}
          placeholder={`Ej: Conocimiento del Estudiante`}
        />
      </Field>

      <div className="grid gap-1.5">
        <Field label="Descripción">
          <Textarea
            id="module-description"
            value={moduleForm.description}
            onChange={(e) => setModuleForm({ ...moduleForm, description: e.target.value })}
            rows={2}
            placeholder="Ej: Práctica centrada en conocer el contexto de cada estudiante"
          />
        </Field>
        <p className={TEXTO_SUAVE}>
          Breve resumen de esta práctica. Aparece como subtítulo bajo el nombre — siempre visible para el evaluador. (1-2 oraciones)
        </p>
      </div>

      <div className="grid gap-1.5">
        <Field label="Instrucciones">
          <Textarea
            id="module-instructions"
            value={moduleForm.instructions}
            onChange={(e) => setModuleForm({ ...moduleForm, instructions: e.target.value })}
            rows={2}
            placeholder="Ej: Para evaluar esta práctica, revise los registros de entrevistas individuales y compare con el plan de acompañamiento..."
          />
        </Field>
        <p className={TEXTO_SUAVE}>
          Guía detallada para el evaluador. Aparece en un recuadro azul al expandir la sección. Explica qué evidencia buscar y cómo evaluar los indicadores.
        </p>
      </div>
    </Dialog>
  );
}
