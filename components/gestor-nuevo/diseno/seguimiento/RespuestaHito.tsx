import React, { useEffect, useState } from 'react';
import { Button, Card, CardBody, CardHeader, CardTitle, Field, Notice, Textarea } from '../../../ui/kit';
import { DevolverHitoDialogo } from './DialogosHito';
import { useEnvio } from './Enlaces';
import { T, devolverAviso, reconocimientoAyuda, respuestaHitoLinea } from './textos';
import type { DevolverHitoDatos, SatisfaccionHitoDatos, SeguimientoHito, SeguimientoRespuesta } from './tipos';
import { useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: the contraparte's answer to a declared hito (PRD 8.3; picture 08b, the card «Tu respuesta
 * al hito» beside the page). The reconocimiento (required) and «Declarar satisfacción», which closes the hito; or
 * «Devolver con un comentario», which opens the return pop-up. The page draws this card only for a hito whose view
 * offers `hito_satisfaccion` (and the return button only when it offers `hito_devolver`); `principal` makes
 * «Declarar satisfacción» the page's one yellow button.
 */

export interface RespuestaHitoProps {
  hito: SeguimientoHito;
  /** Its number in the promesa's list (1-based). */
  numero: number;
  realizadorName: string | null;
  /** Whether the view offers `hito_devolver` for this hito. */
  puedeDevolver: boolean;
  /** «Declarar satisfacción» is the page's yellow button. Default false. */
  principal?: boolean;
  onSatisfaccion: (datos: SatisfaccionHitoDatos) => SeguimientoRespuesta;
  onDevolver: (datos: DevolverHitoDatos) => SeguimientoRespuesta;
  /**
   * Set when the view the page read last no longer offers «Declarar satisfacción» for this hito (or no longer has
   * it) while the card holds what was typed: the card stays, its send button is disabled, this sentence shows in it
   * and «Cancelar» (`onCerrar`) lets it go. The return pop-up is disabled the same way when its act is not offered.
   */
  noDisponible?: string | null;
  onCerrar?: () => void;
}

export default function RespuestaHito({
  hito,
  numero,
  realizadorName,
  puedeDevolver,
  principal = false,
  onSatisfaccion,
  onDevolver,
  noDisponible = null,
  onCerrar,
}: RespuestaHitoProps) {
  const cerrado = noDisponible !== null;
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const [devolverOpen, setDevolverOpen] = useState(false);
  const envio = useEnvio();
  const rechazo = useRechazoEnVista<HTMLElement>();

  useEffect(() => {
    setText('');
    setMissing(false);
    envio.setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hito.hito_key]);

  const send = async () => {
    if (cerrado) return;
    const value = text.trim();
    if (value === '') {
      setMissing(true);
      rechazo.avisar();
      return;
    }
    if (await envio.enviar(() => onSatisfaccion({ hitoKey: hito.hito_key, reconocimiento: value }))) setText('');
    else rechazo.avisar();
  };

  return (
    <Card leading ref={rechazo.ref} data-testid="respuesta-hito">
      <CardHeader>
        <CardTitle as="h2">{T.tuRespuestaHito}</CardTitle>
      </CardHeader>
      <CardBody className="space-y-4">
        <p className="text-sm text-gray-700" data-testid="respuesta-hito-linea">
          {respuestaHitoLinea(hito, numero, realizadorName)}
        </p>
        <Field
          label={T.reconocimiento}
          required
          help={reconocimientoAyuda(realizadorName)}
          error={missing ? T.reconocimientoRequired : undefined}
        >
          <Textarea
            rows={4}
            value={text}
            maxLength={2000}
            disabled={envio.busy}
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value.trim() !== '') setMissing(false);
            }}
            data-testid="respuesta-hito-texto"
          />
        </Field>
        {envio.error ? (
          <Notice tone="error" data-testid="respuesta-hito-error">
            {envio.error}
          </Notice>
        ) : null}
        {noDisponible ? (
          <Notice tone="error" data-testid="respuesta-hito-no-disponible">
            {noDisponible}
          </Notice>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            variant={principal && !cerrado ? 'primary' : 'outline'}
            onClick={send}
            loading={envio.busy}
            disabled={cerrado}
            data-testid="respuesta-hito-satisfaccion"
          >
            {T.satisfaccion}
          </Button>
          {puedeDevolver ? (
            <Button variant="outline" onClick={() => setDevolverOpen(true)} disabled={envio.busy} data-testid="respuesta-hito-devolver">
              {T.devolver}
            </Button>
          ) : null}
          {cerrado && onCerrar ? (
            <Button variant="quiet" onClick={onCerrar} disabled={envio.busy} data-testid="respuesta-hito-cancelar">
              {T.cancelar}
            </Button>
          ) : null}
        </div>
        {puedeDevolver ? <p className="text-sm text-gray-600">{devolverAviso(realizadorName)}</p> : null}
      </CardBody>
      <DevolverHitoDialogo
        open={devolverOpen}
        hito={hito}
        numero={numero}
        realizadorName={realizadorName}
        onClose={() => setDevolverOpen(false)}
        onConfirm={onDevolver}
        noDisponible={puedeDevolver ? null : noDisponible ?? ''}
      />
    </Card>
  );
}
