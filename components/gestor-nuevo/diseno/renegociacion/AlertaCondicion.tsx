import Guia from '../guias/Guia';
import React, { useEffect, useState } from 'react';
import { Badge, Button, Dialog, Field, Notice, Textarea } from '../../../ui/kit';
import { CONDICION_ALERT_INFO } from '../../../../lib/diseno/shared';
import { ofrece, COMENTARIO_MAX, type CondicionAlertaVista, type Oferta } from './forma';
import * as T from './textos';
import { VENTANA_TELEFONO, useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: the alert «Esta condición no se está cumpliendo» of one agreed condición (PRD 8.2; the link
 * of picture 06; R4 contract acts `alerta_condicion` and `responder_alerta`). It draws, under the condición, the
 * alert and the provider's answer in words with a badge; the provider's answer («Ya está resuelta» or «Aún no está
 * resuelta», comment optional) when the view offers it; and the realizador's link that opens the pop-up to raise it
 * (comment required). What is offered comes from the view's `puede` only; the page sends each act.
 */

export interface AvisarCondicionProps {
  open: boolean;
  condicionTexto: string;
  providerName: string | null;
  contraparteName: string | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (comment: string) => void;
}

/** The pop-up that raises the alert. */
export function AvisarCondicion({ open, condicionTexto, providerName, contraparteName, busy, error, onClose, onConfirm }: AvisarCondicionProps) {
  const [comment, setComment] = useState('');
  const [missing, setMissing] = useState(false);
  const rechazo = useRechazoEnVista(error);

  useEffect(() => {
    if (open) {
      setComment('');
      setMissing(false);
    }
  }, [open]);

  const confirm = () => {
    const text = comment.trim();
    if (text === '') {
      setMissing(true);
      rechazo.avisar();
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
      eyebrow={T.AVISAR_EYEBROW}
      title={T.AVISAR_TITULO}
      size="wide"
      className={VENTANA_TELEFONO}
      data-testid="avisar-dialogo"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy} data-testid="avisar-cancelar">
            {T.CANCELAR}
          </Button>
          <Button variant="primary" onClick={confirm} loading={busy} data-testid="avisar-confirmar">
            {T.ENVIAR_AVISO}
          </Button>
        </>
      }
    >
      <div className="space-y-4" ref={rechazo.ref}>
        <p className="break-words font-semibold text-gray-900" data-testid="avisar-condicion">
          {condicionTexto}
        </p>
        <p className="text-gray-700" data-testid="avisar-aviso">
          {T.avisarAviso(providerName, contraparteName)}
        </p>
        <Guia id="g12" />
        <Field label={T.LABEL_QUE_PASA} required help={T.QUE_PASA_AYUDA} error={missing ? T.QUE_PASA_REQUERIDO : undefined}>
          <Textarea
            rows={4}
            value={comment}
            maxLength={COMENTARIO_MAX}
            onChange={(e) => {
              setComment(e.target.value);
              if (e.target.value.trim() !== '') setMissing(false);
            }}
            data-testid="avisar-comentario"
          />
        </Field>
        <Notice tone="neutral">{T.AVISAR_NOTA}</Notice>
        {error ? (
          <Notice tone="error" data-testid="avisar-error">
            {error}
          </Notice>
        ) : null}
      </div>
    </Dialog>
  );
}

export interface AlertaCondicionProps {
  condicion: CondicionAlertaVista;
  realizadorName: string | null;
  contraparteName: string | null;
  /** The view's `puede`: `alerta_condicion` and `responder_alerta` entries name their `condicion_id`. */
  puede: Oferta[];
  /**
   * The act now running: 'alerta_condicion:<condicion_id>', or 'responder_alerta:<condicion_id>:true' /
   * ':false' (the answer given); null when none.
   */
  busy: string | null;
  /** The route's refusal for this condición's act. */
  error: string | null;
  /** «Ya está resuelta» is the page's one yellow button. Default false. */
  principal?: boolean;
  onAvisar: (condicionId: string, comment: string) => void;
  onResponder: (condicionId: string, resuelta: boolean, comment?: string) => void;
}

export default function AlertaCondicion(props: AlertaCondicionProps) {
  const { condicion: c, puede, busy } = props;
  const [abierto, setAbierto] = useState(false);
  const [respuesta, setRespuesta] = useState('');
  const rechazoRespuesta = useRechazoEnVista(props.error);
  const avisarKey = `alerta_condicion:${c.condicion_id}`;
  const responderKey = `responder_alerta:${c.condicion_id}`;
  const puedeAvisar = ofrece(puede, 'alerta_condicion', c.condicion_id);
  const puedeResponder = ofrece(puede, 'responder_alerta', c.condicion_id);
  const badge = CONDICION_ALERT_INFO[c.alert_state]?.badge ?? null;

  // A raised alert (a new state or a new moment) closes the pop-up; so does losing the offer.
  useEffect(() => {
    setAbierto(false);
  }, [c.alert_state, c.alert_at]);
  useEffect(() => {
    if (!puedeAvisar) setAbierto(false);
  }, [puedeAvisar]);
  useEffect(() => {
    setRespuesta('');
  }, [c.alert_state, c.alert_answer_comment]);

  const responder = (resuelta: boolean) => {
    const text = respuesta.trim();
    props.onResponder(c.condicion_id, resuelta, text === '' ? undefined : text);
  };

  const hayAlerta = c.alert_state !== 'none';
  if (!hayAlerta && !puedeAvisar) return null;

  return (
    <div className="space-y-2" data-testid="alerta-condicion" data-alerta={c.alert_state}>
      {hayAlerta ? (
        <div className="space-y-1 rounded-md border border-gray-200 p-3" data-testid="alerta-estado">
          {badge ? (
            <p>
              <Badge tone={badge.tone} data-testid="alerta-badge">
                {badge.text}
              </Badge>
            </p>
          ) : null}
          {c.alert_comment ? (
            <>
              <p className="text-sm text-gray-600">{T.avisoLinea(props.realizadorName, c.alert_at)}</p>
              <p className="break-words text-sm text-gray-900" data-testid="alerta-comentario">{`«${c.alert_comment}»`}</p>
            </>
          ) : null}
          {c.alert_answer_comment ? (
            <>
              <p className="text-sm text-gray-600">{T.respuestaLinea(c.provider_name)}</p>
              <p className="break-words text-sm text-gray-900" data-testid="alerta-respuesta">{`«${c.alert_answer_comment}»`}</p>
            </>
          ) : null}
          {c.alert_state === 'not_met' && !c.alert_answer_comment && !puedeResponder ? (
            <p className="text-sm text-gray-600" data-testid="alerta-espera">
              {T.ESPERA_PROVEEDOR(c.provider_name)}
            </p>
          ) : null}
        </div>
      ) : null}

      {puedeResponder ? (
        <div className="space-y-2 rounded-md border border-gray-200 p-3" ref={rechazoRespuesta.ref} data-testid="alerta-tu-respuesta">
          <p className="text-sm text-gray-700">{T.proveedorAlertaIntro(props.realizadorName)}</p>
          <Guia id="g12" />
          <Field label={T.comentarioPara(props.realizadorName)} help={T.COMENTARIO_AYUDA_ALERTA}>
            <Textarea
              rows={2}
              maxLength={COMENTARIO_MAX}
              value={respuesta}
              onChange={(e) => setRespuesta(e.target.value)}
              data-testid="alerta-respuesta-comentario"
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              variant={props.principal ? 'primary' : 'outline'}
              loading={busy === `${responderKey}:true`}
              disabled={busy !== null && busy !== `${responderKey}:true`}
              onClick={() => responder(true)}
              data-testid="alerta-resuelta"
            >
              {T.ESTA_RESUELTA}
            </Button>
            <Button
              variant="outline"
              loading={busy === `${responderKey}:false`}
              disabled={busy !== null && busy !== `${responderKey}:false`}
              onClick={() => responder(false)}
              data-testid="alerta-no-resuelta"
            >
              {T.AUN_NO_RESUELTA}
            </Button>
          </div>
          {props.error ? (
            <Notice tone="error" data-testid="alerta-error">
              {props.error}
            </Notice>
          ) : null}
        </div>
      ) : null}

      {puedeAvisar ? (
        <>
          <Button
            size="sm"
            variant="quiet"
            className="underline"
            aria-label={`${T.AVISAR}: ${c.texto}`}
            onClick={() => setAbierto(true)}
            data-testid="alerta-avisar"
          >
            {T.AVISAR}
          </Button>
          <AvisarCondicion
            open={abierto}
            condicionTexto={c.texto}
            providerName={c.provider_name}
            contraparteName={props.contraparteName}
            busy={busy === avisarKey}
            error={abierto ? props.error : null}
            onClose={() => setAbierto(false)}
            onConfirm={(comment) => props.onAvisar(c.condicion_id, comment)}
          />
        </>
      ) : null}
    </div>
  );
}
