import React, { useEffect, useState } from 'react';
import { Button, Dialog, Field, Notice, Textarea } from '../../../ui/kit';
import type { PromesaView } from '../../../../lib/diseno/promesas/client';
import { REASON_REQUIRED, revocarAviso } from './textos';

/**
 * Diseño 2027, release 3: the pop-up «Revocar a tiempo» (PRD 8.4, A8; picture 09b; S15a). The reason is required:
 * without it nothing is sent and the field says why. «Revocar la promesa» hands the reason to the page, which sends
 * the act with the view it last read. On a phone the window fills the screen.
 */

export interface RevocarPromesaProps {
  open: boolean;
  view: Pick<PromesaView, 'contraparte_name' | 'subject_label' | 'subject_kind'>;
  busy: boolean;
  /** The route's refusal, shown inside the window. */
  error: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export default function RevocarPromesa({ open, view, busy, error, onClose, onConfirm }: RevocarPromesaProps) {
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (open) {
      setReason('');
      setMissing(false);
    }
  }, [open]);

  const confirm = () => {
    const text = reason.trim();
    if (text === '') {
      setMissing(true);
      return;
    }
    onConfirm(text);
  };

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      eyebrow="Avisar a tiempo"
      title="Revocar a tiempo"
      size="wide"
      className="max-[559px]:min-h-[90vh]"
      data-testid="revocar-dialogo"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy} data-testid="revocar-cancelar">
            Cancelar
          </Button>
          <Button variant="danger" onClick={confirm} loading={busy} data-testid="revocar-confirmar">
            Revocar la promesa
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-gray-700" data-testid="revocar-aviso">
          {revocarAviso(view)}
        </p>
        <Field
          label="¿Qué pasó?"
          required
          help="Queda en la historia de la promesa."
          error={missing ? REASON_REQUIRED : undefined}
        >
          <Textarea
            rows={4}
            value={reason}
            maxLength={2000}
            onChange={(event) => {
              setReason(event.target.value);
              if (event.target.value.trim() !== '') setMissing(false);
            }}
            data-testid="revocar-motivo"
          />
        </Field>
        <Notice tone="neutral">
          La promesa quedará como «Revocada», con tu motivo. Revocar a tiempo no borra lo que hiciste.
        </Notice>
        {error ? (
          <Notice tone="error" data-testid="revocar-error">
            {error}
          </Notice>
        ) : null}
      </div>
    </Dialog>
  );
}
