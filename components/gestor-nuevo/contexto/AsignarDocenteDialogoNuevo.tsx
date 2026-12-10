import React from 'react';
import { Loader2, UserPlus, Users } from 'lucide-react';
import { Button, Dialog, Field, Notice, Select, Spinner } from '@/components/ui/kit';
import { CARGANDO_DIALOGO, VACIO_DIALOGO, type DocenteOpcion } from './contextoNuevo';

/**
 * «Asignar Docente» in the new look (redesign, Gestor de Cambio, release GC3): the kit's dialog around the
 * page's own state. It closes as today's X and «Cancelar» do (`onClose` is the page's `closeAssignModal`),
 * also by Escape and the veil; its X keeps the test id `assign-docente-close`. It fetches nothing.
 */
export interface AsignarDocenteDialogoNuevoProps {
  open: boolean;
  courseName: string | undefined;
  loadingDocentes: boolean;
  availableDocentes: DocenteOpcion[];
  selectedDocente: string;
  setSelectedDocente: (value: string) => void;
  assignError: string | null;
  assignErrorWarnings: string[];
  assigning: boolean;
  onClose: () => void;
  onSubmit: () => void;
  roleLabel: (role: any) => string;
}

export default function AsignarDocenteDialogoNuevo({
  open,
  courseName,
  loadingDocentes,
  availableDocentes,
  selectedDocente,
  setSelectedDocente,
  assignError,
  assignErrorWarnings,
  assigning,
  onClose,
  onSubmit,
  roleLabel,
}: AsignarDocenteDialogoNuevoProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Asignar Docente"
      data-testid="assign-docente"
      footer={
        <>
          <Button variant="quiet" data-testid="assign-docente-cancel" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" data-testid="assign-docente-submit" onClick={onSubmit} disabled={!selectedDocente || assigning}>
            {assigning ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Asignando...
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                Asignar
              </>
            )}
          </Button>
        </>
      }
    >
      <p className="text-sm text-gray-700">
        Asignar docente al curso <strong className="text-brand_primary">{courseName}</strong>
      </p>

      {loadingDocentes ? (
        <div className={CARGANDO_DIALOGO}>
          <Spinner size="sm" />
        </div>
      ) : availableDocentes.length === 0 ? (
        <div className={VACIO_DIALOGO}>
          <Users className="mx-auto mb-2 h-10 w-10 text-brand_primary/30" />
          <p className="text-sm text-gray-700">
            No hay docentes disponibles para asignar
          </p>
          <p className="mt-1 text-xs text-gray-600">
            Todos los docentes ya están asignados o no hay docentes en esta escuela
          </p>
        </div>
      ) : (
        <Field label="Seleccionar Docente">
          <Select data-testid="assign-docente-select" value={selectedDocente} onChange={(e) => setSelectedDocente(e.target.value)}>
            <option value="">-- Seleccionar --</option>
            {availableDocentes.map(docente => {
              const displayName = docente.name || docente.email;
              const roleLabels = (docente.roles ?? [])
                .map(roleLabel)
                .join(', ');
              return (
                <option key={docente.id} value={docente.id}>
                  {roleLabels ? `${displayName} — ${roleLabels}` : displayName}
                </option>
              );
            })}
          </Select>
        </Field>
      )}

      {assignError && (
        <Notice tone="error" data-testid="assign-docente-error" role="alert">
          <p className="font-semibold">No se pudo completar la asignación</p>
          <p className="mt-1">{assignError}</p>
          {assignErrorWarnings.length > 0 && (
            <ul className="ml-5 mt-2 list-disc">
              {assignErrorWarnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </Notice>
      )}
    </Dialog>
  );
}
