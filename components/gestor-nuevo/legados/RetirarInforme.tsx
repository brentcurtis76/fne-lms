import React, { useEffect, useRef, useState } from 'react';
import { Button, Dialog, Field, Notice, Textarea } from '../../ui/kit';

/**
 * «Retirar» (Diseño 2027, release 2; PRD 5.2): an FNE admin withdraws the current version of an informe, with a
 * reason. The page draws this only for an admin; the route (POST /api/diseno/informes/<id>/retirar) refuses
 * everybody else anyway. The record stays; every reader loses the file at once.
 */

export interface RetirarInformeProps {
  informeId: string;
  subjectLabel: string;
  versionNo: number | null;
  onClose: () => void;
  onWithdrawn: (answer: { versionNo: number | null }) => void;
}

const MOTIVO_INVALIDO = 'El motivo debe tener entre 1 y 500 caracteres.';
const GENERAL = 'No se pudo completar la acción. Intente nuevamente.';

export default function RetirarInforme({ informeId, subjectLabel, versionNo, onClose, onWithdrawn }: RetirarInformeProps) {
  const [motivo, setMotivo] = useState('');
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const vivo = useRef(true);

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const retirar = async () => {
    if (enviando) return;
    const reason = motivo.trim();
    setErrorGeneral(null);
    if (reason.length < 1 || reason.length > 500) {
      setErrorMotivo(MOTIVO_INVALIDO);
      return;
    }
    setErrorMotivo(null);
    setEnviando(true);
    let status = 0;
    let body: Record<string, unknown> | null = null;
    try {
      const response = await fetch(`/api/diseno/informes/${encodeURIComponent(informeId)}/retirar`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ reason }),
      });
      status = response.status;
      try {
        const parsed = (await response.json()) as unknown;
        body = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        body = null;
      }
    } catch {
      status = 0;
    }
    if (!vivo.current) return;
    setEnviando(false);
    if (status === 200) {
      onWithdrawn({ versionNo: typeof body?.versionNo === 'number' ? body.versionNo : versionNo });
      return;
    }
    const sentence = status !== 0 && typeof body?.error === 'string' && body.error !== '' ? body.error : GENERAL;
    if (body?.code === 'bad_reason') setErrorMotivo(sentence);
    else setErrorGeneral(sentence);
  };

  return (
    <Dialog
      open
      onClose={() => !enviando && onClose()}
      dismissable={!enviando}
      title={`Retirar el informe de ${subjectLabel}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={enviando}>
            Cancelar
          </Button>
          <Button variant="danger" onClick={() => void retirar()} loading={enviando} data-testid="retirar-confirmar">
            Retirar informe
          </Button>
        </>
      }
      data-testid="retirar-informe"
    >
      <div className="grid gap-4">
        <p className="text-sm text-gray-700" data-testid="retirar-aviso">
          {`Se retira la versión ${versionNo ?? '—'}. Todas las personas que leen este informe dejan de verlo en el mismo momento. El registro se conserva, y queda «Sin legado» hasta que se cargue una nueva versión.`}
        </p>
        {errorGeneral && (
          <Notice tone="error" data-testid="retirar-error">
            {errorGeneral}
          </Notice>
        )}
        <Field label="Motivo" required error={errorMotivo ?? undefined}>
          <Textarea rows={3} maxLength={500} value={motivo} disabled={enviando} onChange={(e) => setMotivo(e.currentTarget.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
