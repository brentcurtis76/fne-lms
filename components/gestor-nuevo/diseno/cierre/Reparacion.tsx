import Guia from '../guias/Guia';
import React, { useId, useState } from 'react';
import { Button, Card, CardBody, CardHeader, CardTitle, Checkbox, Field, Notice, Textarea } from '../../../ui/kit';
import {
  MAX_COMENTARIO,
  MAX_TEXTO,
  NUEVA_PROMESA,
  RECLAMO,
  RECLAMO_NO_ES_CULPA,
  REPARACION,
  RESPUESTA_REPARACION_NOTA,
  nuevaPromesaAyuda,
  nuevaPromesaTexto,
  reparacionDevueltaAntes,
  reparacionPie,
  respuestaReparacionIntro,
} from './textos';
import type { ReparacionPayload } from './tipos';
import { useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: the reparación (PRD 8.5; picture 10; contract rows 22 to 25). The realizador's form «Tu
 * reparación» (how they take charge, and whether a new promesa follows); the contraparte's answer (accept, or return
 * with a required comment); the box that starts the new promesa from «Cerrada con reparación»; and the plain notice
 * that a reclamo is not blame, drawn at the top of a promesa «En reclamo». Each is drawn only when the page says the
 * view's `puede` offers its act.
 */

/** The notice at the top of a promesa «En reclamo» (picture 10). */
export function AvisoReclamo() {
  return (
    <Notice tone="neutral" data-testid="aviso-reclamo">
      {RECLAMO_NO_ES_CULPA}
    </Notice>
  );
}

export interface ReparacionFormProps {
  contraparteName: string | null;
  /** The práctica's name, for the line «Nace de la promesa …». */
  practicaName: string | null;
  /** The comment of the last returned round, if any, shown above the field. */
  devueltaComentario?: string | null;
  busy: boolean;
  error: string | null;
  /** The page's one yellow button. Default true. */
  principal?: boolean;
  onConfirm: (payload: ReparacionPayload) => void;
  /**
   * Set when the view the page read last no longer offers the act while this piece holds what was typed: the piece
   * stays, its send button is disabled, this sentence shows in it and «Cancelar» (`onCerrar`) lets it go.
   */
  noDisponible?: string | null;
  onCerrar?: () => void;
}

export function ReparacionForm({
  contraparteName,
  practicaName,
  devueltaComentario,
  busy,
  error,
  principal = true,
  onConfirm,
  noDisponible = null,
  onCerrar,
}: ReparacionFormProps) {
  const cerrado = noDisponible !== null;
  const [texto, setTexto] = useState('');
  const [nueva, setNueva] = useState(false);
  const [missing, setMissing] = useState(false);
  const rechazo = useRechazoEnVista<HTMLElement>(error);
  const tituloId = useId();
  const devuelta = reparacionDevueltaAntes(devueltaComentario ?? null);

  const proponer = () => {
    if (cerrado) return;
    const t = texto.trim();
    if (t === '') {
      setMissing(true);
      rechazo.avisar();
      return;
    }
    onConfirm({ texto: t, nuevaPromesaFollows: nueva });
  };

  return (
    <section
      ref={rechazo.ref}
      aria-labelledby={tituloId}
      className="space-y-3 rounded-md border border-gray-200 p-3 sm:p-4"
      data-testid="reparacion-form"
    >
      <h3 id={tituloId} className="font-semibold text-gray-900">
        {REPARACION.tuya}
      </h3>
      {devuelta ? (
        <p className="whitespace-pre-line break-words text-sm text-gray-700" data-testid="reparacion-form-devuelta">
          {devuelta}
        </p>
      ) : null}
      {!cerrado && <Guia id="g16" />}
      <Field label={REPARACION.campo} required error={missing ? REPARACION.requerido : undefined}>
        <Textarea
          rows={4}
          value={texto}
          maxLength={MAX_TEXTO}
          disabled={busy}
          onChange={(event) => {
            setTexto(event.target.value);
            if (event.target.value.trim() !== '') setMissing(false);
          }}
          data-testid="reparacion-campo"
        />
      </Field>
      <Checkbox
        label={REPARACION.nueva}
        help={nuevaPromesaAyuda(contraparteName, practicaName)}
        checked={nueva}
        disabled={busy}
        onChange={(event) => setNueva(event.target.checked)}
        data-testid="reparacion-nueva"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600">{reparacionPie(contraparteName)}</p>
        <div className="flex flex-wrap gap-2">
          {cerrado && onCerrar ? (
            <Button variant="quiet" onClick={onCerrar} disabled={busy} data-testid="reparacion-cancelar">
              {RECLAMO.cancelar}
            </Button>
          ) : null}
          <Button
            variant={principal && !cerrado ? 'primary' : 'outline'}
            loading={busy}
            disabled={cerrado}
            onClick={proponer}
            data-testid="acto-proponer-reparacion"
          >
            {REPARACION.proponer}
          </Button>
        </div>
      </div>
      {error ? (
        <Notice tone="error" data-testid="reparacion-error">
          {error}
        </Notice>
      ) : null}
      {noDisponible ? (
        <Notice tone="error" data-testid="reparacion-no-disponible">
          {noDisponible}
        </Notice>
      ) : null}
    </section>
  );
}

export interface RespuestaReparacionProps {
  realizadorName: string | null;
  puedeAceptar: boolean;
  puedeDevolver: boolean;
  busy: 'aceptar' | 'devolver' | null;
  error: string | null;
  /** The page's one yellow button. Default true. */
  principal?: boolean;
  onAceptar: () => void;
  onDevolver: (comment: string) => void;
}

export function RespuestaReparacion({
  realizadorName,
  puedeAceptar,
  puedeDevolver,
  busy,
  error,
  principal = true,
  onAceptar,
  onDevolver,
}: RespuestaReparacionProps) {
  const [comment, setComment] = useState('');
  const [missing, setMissing] = useState(false);
  const rechazo = useRechazoEnVista<HTMLElement>(error);
  const tituloId = useId();
  if (!puedeAceptar && !puedeDevolver) return null;

  const devolver = () => {
    const c = comment.trim();
    if (c === '') {
      setMissing(true);
      rechazo.avisar();
      return;
    }
    onDevolver(c);
  };

  return (
    <section
      ref={rechazo.ref}
      aria-labelledby={tituloId}
      className="space-y-3 rounded-md border border-gray-200 p-3 sm:p-4"
      data-testid="respuesta-reparacion"
    >
      <h3 id={tituloId} className="font-semibold text-gray-900">
        {REPARACION.responder}
      </h3>
      <p className="text-sm text-gray-700">{respuestaReparacionIntro(realizadorName)}</p>
      <Guia id="g16" />
      {puedeDevolver ? (
        <Field label={REPARACION.comentario} help={REPARACION.comentarioAyuda} error={missing ? REPARACION.comentarioRequerido : undefined}>
          <Textarea
            rows={3}
            value={comment}
            maxLength={MAX_COMENTARIO}
            disabled={busy !== null}
            onChange={(event) => {
              setComment(event.target.value);
              if (event.target.value.trim() !== '') setMissing(false);
            }}
            data-testid="respuesta-reparacion-comentario"
          />
        </Field>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {puedeAceptar ? (
          <Button
            variant={principal ? 'primary' : 'outline'}
            loading={busy === 'aceptar'}
            disabled={busy !== null && busy !== 'aceptar'}
            onClick={onAceptar}
            data-testid="acto-aceptar-reparacion"
          >
            {REPARACION.aceptar}
          </Button>
        ) : null}
        {puedeDevolver ? (
          <Button
            variant="outline"
            loading={busy === 'devolver'}
            disabled={busy !== null && busy !== 'devolver'}
            onClick={devolver}
            data-testid="acto-devolver-reparacion"
          >
            {REPARACION.devolver}
          </Button>
        ) : null}
      </div>
      {puedeDevolver ? <p className="text-sm text-gray-600">{RESPUESTA_REPARACION_NOTA}</p> : null}
      {error ? (
        <Notice tone="error" data-testid="respuesta-reparacion-error">
          {error}
        </Notice>
      ) : null}
    </section>
  );
}

export interface NuevaPromesaCajaProps {
  /** True when the accepted reparación said a new promesa follows (only the words change). */
  comprometida: boolean;
  practicaName: string | null;
  busy: boolean;
  error: string | null;
  /** The page's one yellow button. Default true. */
  principal?: boolean;
  /** The page sends the act `nueva_promesa` and goes to the new promesa (`nueva_promesa_id`). */
  onStart: () => void;
}

export function NuevaPromesaCaja({ comprometida, practicaName, busy, error, principal = true, onStart }: NuevaPromesaCajaProps) {
  return (
    <Card leading data-testid="nueva-promesa-caja">
      <CardHeader>
        <CardTitle as="h2">{NUEVA_PROMESA.titulo}</CardTitle>
      </CardHeader>
      <CardBody className="space-y-3">
        <p className="text-sm text-gray-700">{nuevaPromesaTexto(comprometida, practicaName)}</p>
        <Button variant={principal ? 'primary' : 'outline'} loading={busy} onClick={onStart} data-testid="acto-nueva-promesa">
          {NUEVA_PROMESA.boton}
        </Button>
        {error ? (
          <Notice tone="error" data-testid="nueva-promesa-error">
            {error}
          </Notice>
        ) : null}
      </CardBody>
    </Card>
  );
}
