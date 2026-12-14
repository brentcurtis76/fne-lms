import React, { useEffect, useState } from 'react';
import { Button, Dialog, Field, Notice, Textarea } from '../../../ui/kit';
import { MAX_TEXTO, RECLAMO, RECLAMO_NO_ES_CULPA, reclamoAviso } from './textos';
import { VENTANA_TELEFONO, useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: the pop-up «Abrir un reclamo» (PRD 8.5; contract rows 19 and 21). It says first, plainly,
 * that a reclamo is not blame. The difference between what was promised and what was received is required: without
 * it nothing is handed to the page. On a phone the window fills the screen.
 */

export interface AbrirReclamoProps {
  open: boolean;
  realizadorName: string | null;
  busy: boolean;
  /** The route's refusal (for example «plazo_vigente» in words), shown inside the window. */
  error: string | null;
  onClose: () => void;
  onConfirm: (texto: string) => void;
  /**
   * Set when the view the page read last no longer offers the act while this window is open: the window stays with
   * what was typed, the send button is disabled and this sentence shows inside it (an empty sentence disables only).
   */
  noDisponible?: string | null;
}

export function AbrirReclamo({ open, realizadorName, busy, error, onClose, onConfirm, noDisponible = null }: AbrirReclamoProps) {
  const cerrado = noDisponible !== null;
  const [texto, setTexto] = useState('');
  const [missing, setMissing] = useState(false);
  const rechazo = useRechazoEnVista(error);

  useEffect(() => {
    if (open) {
      setTexto('');
      setMissing(false);
    }
  }, [open]);

  const confirm = () => {
    if (cerrado) return;
    const t = texto.trim();
    if (t === '') {
      setMissing(true);
      rechazo.avisar();
      return;
    }
    onConfirm(t);
  };

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      eyebrow={RECLAMO.eyebrow}
      title={RECLAMO.titulo}
      size="wide"
      className={VENTANA_TELEFONO}
      data-testid="reclamo-dialogo"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy} data-testid="reclamo-cancelar">
            {RECLAMO.cancelar}
          </Button>
          <Button variant="primary" onClick={confirm} loading={busy} disabled={cerrado} data-testid="reclamo-confirmar">
            {RECLAMO.confirmar}
          </Button>
        </>
      }
    >
      <div className="space-y-4" ref={rechazo.ref}>
        <Notice tone="neutral" data-testid="reclamo-no-es-culpa">
          {RECLAMO_NO_ES_CULPA}
        </Notice>
        <Field label={RECLAMO.campo} required help={RECLAMO.ayuda} error={missing ? RECLAMO.requerido : undefined}>
          <Textarea
            rows={5}
            value={texto}
            maxLength={MAX_TEXTO}
            disabled={busy}
            onChange={(event) => {
              setTexto(event.target.value);
              if (event.target.value.trim() !== '') setMissing(false);
            }}
            data-testid="reclamo-campo"
          />
        </Field>
        <p className="text-sm text-gray-700">{reclamoAviso(realizadorName)}</p>
        {error ? (
          <Notice tone="error" data-testid="reclamo-error">
            {error}
          </Notice>
        ) : null}
        {noDisponible ? (
          <Notice tone="error" data-testid="reclamo-no-disponible">
            {noDisponible}
          </Notice>
        ) : null}
      </div>
    </Dialog>
  );
}

export default AbrirReclamo;
