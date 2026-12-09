import React from 'react';
import { Loader2, UserCog, Users } from 'lucide-react';
import { Button, Dialog, Field, Notice, Select, Spinner, Textarea } from '@/components/ui/kit';
import { CARGANDO_DIALOGO, VACIO_DIALOGO, type DocenteOpcion } from './contextoNuevo';

/**
 * «Cambiar Docente» in the new look (redesign, Gestor de Cambio, release GC3): the kit's dialog around the
 * page's own state. It closes as today's X and «Cancelar» do (`onClose` is the page's `closeReplaceModal`),
 * also by Escape and the veil; its X keeps the test id `replace-docente-close`. It fetches nothing.
 */
export interface CambiarDocenteDialogoNuevoProps {
  open: boolean;
  courseName: string | undefined;
  currentDocenteName: string;
  loadingCandidates: boolean;
  candidates: DocenteOpcion[];
  selectedReplacement: string;
  setSelectedReplacement: (value: string) => void;
  setReplaceReason: (value: string) => void;
  replaceError: { code: string | null; message: string } | null;
  replaceReasonAsked: boolean;
  replaceReason: string;
  replacing: boolean;
  onClose: () => void;
  onSubmit: () => void;
  roleLabel: (role: any) => string;
}

export default function CambiarDocenteDialogoNuevo({
  open,
  courseName,
  currentDocenteName,
  loadingCandidates,
  candidates,
  selectedReplacement,
  setSelectedReplacement,
  setReplaceReason,
  replaceError,
  replaceReasonAsked,
  replaceReason,
  replacing,
  onClose,
  onSubmit,
  roleLabel,
}: CambiarDocenteDialogoNuevoProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cambiar Docente"
      data-testid="replace-docente"
      footer={
        <>
          <Button variant="quiet" data-testid="replace-docente-cancel" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            data-testid="replace-docente-submit"
            onClick={onSubmit}
            disabled={!selectedReplacement || replacing || (replaceReasonAsked && replaceReason.trim() === '')}
          >
            {replacing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Cambiando...
              </>
            ) : (
              <>
                <UserCog className="h-4 w-4" />
                {replaceReasonAsked ? 'Cerrar registro y cambiar docente' : 'Cambiar docente'}
              </>
            )}
          </Button>
        </>
      }
    >
      <div>
        <p className="text-sm text-gray-700">
          Curso <strong className="text-brand_primary">{courseName}</strong>
        </p>
        <p data-testid="replace-docente-current" className="mt-1 text-sm text-gray-700">
          Docente actual:{' '}
          <strong className="text-brand_primary">{currentDocenteName}</strong>
        </p>
      </div>
      <p className="rounded border-l-4 border-l-brand_primary bg-brand_primary/5 p-2 text-xs text-gray-700">
        Los registros pendientes pasan al nuevo docente en blanco. Un registro ya enviado se mantiene como
        resultado del curso. Un registro que ya comenzó se cierra y queda como historial, y el nuevo docente
        empieza uno en blanco; en ese caso se pide el motivo. Las respuestas nunca se transfieren.
      </p>

      {loadingCandidates ? (
        <div className={CARGANDO_DIALOGO}>
          <Spinner size="sm" />
        </div>
      ) : candidates.length === 0 ? (
        <div className={VACIO_DIALOGO}>
          <Users className="mx-auto mb-2 h-10 w-10 text-brand_primary/30" />
          <p className="text-sm text-gray-700">
            No hay otros docentes disponibles en esta escuela
          </p>
        </div>
      ) : (
        <Field label="Nuevo docente">
          <Select
            data-testid="replace-docente-select"
            value={selectedReplacement}
            onChange={(e) => {
              setSelectedReplacement(e.target.value);
              setReplaceReason('');
            }}
          >
            <option value="">-- Seleccionar --</option>
            {candidates.map(docente => {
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

      {replaceError && (
        <Notice tone="error" data-testid="replace-docente-error" role="alert">
          <p className="font-semibold">
            {replaceError.code === 'reason_required'
              ? 'El registro ya comenzó'
              : 'No se pudo cambiar el docente'}
          </p>
          <p className="mt-1">{replaceError.message}</p>
        </Notice>
      )}

      {replaceReasonAsked && (
        <Field label="Motivo del cambio">
          <Textarea
            aria-label="Motivo del cambio"
            data-testid="replace-docente-reason"
            value={replaceReason}
            onChange={(e) => setReplaceReason(e.target.value)}
            maxLength={500}
            rows={3}
          />
        </Field>
      )}
    </Dialog>
  );
}
