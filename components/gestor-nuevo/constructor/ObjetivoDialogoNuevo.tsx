import React from 'react';
import { Button, Dialog, Field, Input, Textarea } from '../../ui/kit';
import { ENTITY_LABELS } from '../../../types/assessment-builder';
import { ESTRELLA } from './constructorNuevo';
import type { ObjetivoEditor, Setter } from './editorNuevo';

/**
 * The editor's objective pop-up in the new look (redesign, Gestor de Cambio, release GC4, part C2a): the kit's
 * dialog around the editor page's own state (gc4.md D4). Today's title, field ids, placeholders and buttons.
 * Escape, the veil, the kit X «Cerrar» and «Cancelar» all close it as the page's own setter does today. It
 * holds no state and fetches nothing; the page opens it, fills the form and saves.
 */

/** The page's `objectiveForm`. */
export type ObjectiveForm = { name: string; description: string };

export interface ObjetivoDialogoNuevoProps {
  isObjectiveModalOpen: boolean;
  setIsObjectiveModalOpen: Setter<boolean>;
  editingObjective: ObjetivoEditor | null;
  objectiveForm: ObjectiveForm;
  setObjectiveForm: Setter<ObjectiveForm>;
  isSaving: boolean;
  handleSaveObjective: () => void;
  /**
   * `false` while the evaluator preview is drawn over this pop-up (send-back 1): Escape, the veil and the X are
   * then left to the preview, so one Escape closes one pop-up, the preview first, as today. Default `true`.
   */
  dismissable?: boolean;
}

export default function ObjetivoDialogoNuevo({
  isObjectiveModalOpen,
  setIsObjectiveModalOpen,
  editingObjective,
  objectiveForm,
  setObjectiveForm,
  isSaving,
  handleSaveObjective,
  dismissable = true,
}: ObjetivoDialogoNuevoProps) {
  return (
    <Dialog
      open={isObjectiveModalOpen}
      onClose={() => setIsObjectiveModalOpen(false)}
      dismissable={dismissable}
      title={editingObjective ? `Editar ${ENTITY_LABELS.objective}` : `Nuevo ${ENTITY_LABELS.objective}`}
      size="md"
      data-testid="objetivo-dialogo-nuevo"
      footer={
        <>
          <Button variant="quiet" onClick={() => setIsObjectiveModalOpen(false)}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={handleSaveObjective} disabled={isSaving}>
            {isSaving ? 'Guardando...' : editingObjective ? 'Actualizar' : 'Crear'}
          </Button>
        </>
      }
    >
      <Field label={<>Nombre <span className={ESTRELLA}>*</span></>}>
        <Input
          id="objective-name"
          type="text"
          value={objectiveForm.name}
          onChange={(e) => setObjectiveForm({ ...objectiveForm, name: e.target.value })}
          placeholder={`Ej: ${ENTITY_LABELS.objective} 1`}
        />
      </Field>

      <Field label="Descripción">
        <Textarea
          id="objective-description"
          value={objectiveForm.description}
          onChange={(e) => setObjectiveForm({ ...objectiveForm, description: e.target.value })}
          rows={2}
          placeholder="Descripción del objetivo..."
        />
      </Field>
    </Dialog>
  );
}
