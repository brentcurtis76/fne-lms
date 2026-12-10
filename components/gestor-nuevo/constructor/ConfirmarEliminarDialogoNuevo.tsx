import React from 'react';
import { Button, Dialog, Notice } from '../../ui/kit';

/**
 * «Confirmar Eliminación» in the new look (redesign, Gestor de Cambio, release GC4): the kit's dialog around
 * the page's own state, for deleting a template that may hold data (the list today, the editor later). As
 * today it cannot be dismissed: no Escape, no veil, no X (gc4.md D4); only «Cancelar» and «Eliminar
 * Permanentemente» close it, through the page's own handlers. The counts, when given, are listed in an error
 * notice with today's words. It fetches nothing.
 */
export interface ConfirmarEliminarDialogoNuevoProps {
  open: boolean;
  /** Today's question, as the page writes it (the template's name in bold). */
  question: React.ReactNode;
  /** What the template holds; the list is drawn only when given. */
  counts?: {
    instances: number;
    responses: number;
    snapshots: number;
    modules: number;
  } | null;
  /** The word after the modules count (today «módulos» in the list). */
  modulesLabel?: string;
  /** The deletion is running: «Eliminando...», the button disabled. */
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  'data-testid'?: string;
}

export default function ConfirmarEliminarDialogoNuevo({
  open,
  question,
  counts,
  modulesLabel = 'módulos',
  busy,
  onCancel,
  onConfirm,
  'data-testid': testId,
}: ConfirmarEliminarDialogoNuevoProps) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      dismissable={false}
      title="Confirmar Eliminación"
      data-testid={testId}
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={busy}>
            {busy ? 'Eliminando...' : 'Eliminar Permanentemente'}
          </Button>
        </>
      }
    >
      <p>{question}</p>
      {counts && (
        <Notice tone="error">
          <p className="mb-2 font-semibold">⚠️ Este template tiene datos asociados:</p>
          <ul className="space-y-1">
            <li>• {counts.instances} registros</li>
            <li>• {counts.responses} respuestas</li>
            <li>• {counts.snapshots} versiones guardadas</li>
            <li>• {counts.modules} {modulesLabel}</li>
          </ul>
          <p className="mt-3 font-semibold">Esta acción es permanente y no se puede deshacer.</p>
        </Notice>
      )}
    </Dialog>
  );
}
