import Guia from '../guias/Guia';
import React, { useState } from 'react';
import { Button, Card, CardBody, CardHeader, CardTitle, Field, Notice, Textarea } from '../../../ui/kit';
import {
  MAX_RECONOCIMIENTO_PROMESA,
  RECLAMO,
  SATISFACCION,
  SATISFACCION_NOTA,
  satisfaccionAyuda,
  satisfaccionIntro,
} from './textos';
import { useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: the contraparte's answer to a declared cumplimiento (PRD 8.5; built like 08b's «Tu
 * respuesta al hito», R4-DECISIONS doubt 12). The reconocimiento is required for «Declarar satisfacción»; «Abrir un
 * reclamo» hands over to the page, which opens the reclamo pop-up. Each button is drawn only when the page says the
 * view's `puede` offers it.
 */

export interface SatisfaccionCierreProps {
  realizadorName: string | null;
  /** `cierre.declared_at`. */
  declaredAt: string | null;
  puedeSatisfaccion: boolean;
  puedeReclamo: boolean;
  /** Which act is being sent, if any. */
  busy: 'satisfaccion' | 'reclamo' | null;
  /** The route's refusal. */
  error: string | null;
  /** The page's one yellow button. Default true. */
  principal?: boolean;
  onSatisfaccion: (reconocimiento: string) => void;
  onAbrirReclamo: () => void;
  /**
   * Set when the view the page read last no longer offers «Declarar satisfacción» while this piece holds what was typed: the piece
   * stays, its send button is disabled, this sentence shows in it and «Cancelar» (`onCerrar`) lets it go.
   */
  noDisponible?: string | null;
  onCerrar?: () => void;
}

export function SatisfaccionCierre({
  realizadorName,
  declaredAt,
  puedeSatisfaccion,
  puedeReclamo,
  busy,
  error,
  principal = true,
  onSatisfaccion,
  onAbrirReclamo,
  noDisponible = null,
  onCerrar,
}: SatisfaccionCierreProps) {
  const [texto, setTexto] = useState('');
  const [missing, setMissing] = useState(false);
  const rechazo = useRechazoEnVista<HTMLElement>(error);
  const cerrado = noDisponible !== null;
  /** The field and its button: offered, or kept with what was typed after the offer went away. */
  const conCampo = puedeSatisfaccion || cerrado;
  if (!conCampo && !puedeReclamo) return null;

  const declarar = () => {
    if (cerrado) return;
    const t = texto.trim();
    if (t === '') {
      setMissing(true);
      rechazo.avisar();
      return;
    }
    onSatisfaccion(t);
  };

  return (
    <Card leading ref={rechazo.ref} data-testid="satisfaccion-cierre">
      <CardHeader>
        <CardTitle as="h2">{SATISFACCION.titulo}</CardTitle>
      </CardHeader>
      <CardBody className="space-y-3">
        {!cerrado && <Guia id="g15" />}
        <p className="text-sm text-gray-700">{satisfaccionIntro(realizadorName, declaredAt)}</p>
        {conCampo ? (
          <Field
            label={SATISFACCION.reconocimiento}
            required
            help={satisfaccionAyuda(realizadorName)}
            error={missing ? SATISFACCION.requerido : undefined}
          >
            <Textarea
              rows={4}
              value={texto}
              maxLength={MAX_RECONOCIMIENTO_PROMESA}
              disabled={busy !== null}
              onChange={(event) => {
                setTexto(event.target.value);
                if (event.target.value.trim() !== '') setMissing(false);
              }}
              data-testid="satisfaccion-reconocimiento"
            />
          </Field>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {conCampo ? (
            <Button
              variant={principal && !cerrado ? 'primary' : 'outline'}
              loading={busy === 'satisfaccion'}
              disabled={cerrado || (busy !== null && busy !== 'satisfaccion')}
              onClick={declarar}
              data-testid="acto-declarar-satisfaccion"
            >
              {SATISFACCION.declarar}
            </Button>
          ) : null}
          {puedeReclamo ? (
            <Button
              variant="outline"
              loading={busy === 'reclamo'}
              disabled={busy !== null && busy !== 'reclamo'}
              onClick={onAbrirReclamo}
              data-testid="acto-abrir-reclamo"
            >
              {SATISFACCION.reclamo}
            </Button>
          ) : null}
          {cerrado && onCerrar ? (
            <Button variant="quiet" onClick={onCerrar} disabled={busy !== null} data-testid="satisfaccion-cancelar">
              {RECLAMO.cancelar}
            </Button>
          ) : null}
        </div>
        {puedeReclamo ? <p className="text-sm text-gray-600">{SATISFACCION_NOTA}</p> : null}
        {error ? (
          <Notice tone="error" data-testid="satisfaccion-error">
            {error}
          </Notice>
        ) : null}
        {noDisponible ? (
          <Notice tone="error" data-testid="satisfaccion-no-disponible">
            {noDisponible}
          </Notice>
        ) : null}
      </CardBody>
    </Card>
  );
}

export default SatisfaccionCierre;
