import React, { useState } from 'react';
import { Button, Card, CardBody, CardHeader, CardTitle, Field, Notice, Textarea } from '../../../ui/kit';
import { EnlacesLista, useEnvio } from './Enlaces';
import { T, avancesCuenta, hitoNumero, momentoTexto, momentoCorto, ofreceAvance } from './textos';
import type { ResponderAvanceDatos, SeguimientoAvance, SeguimientoHito, SeguimientoOferta, SeguimientoRespuesta } from './tipos';
import { useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: the list of avances of a promesa (PRD 8.3; pictures 06 and 08b). Each avance: who wrote it,
 * its day, its text, its links, the hito it is about, and the contraparte's answer when there is one. «Responder»
 * appears only where the view's `puede` offers `responder_avance` for that avance; it opens a short form in place
 * (one answer per avance). With `onAgregar` the card also offers «Dar cuenta de un avance» (an outline button; the
 * page holds the one yellow button and may draw its own instead).
 */

export interface AvancesListaProps {
  avances: SeguimientoAvance[];
  /** The hitos of the agreed terms, to name the hito an avance is about. */
  hitos: SeguimientoHito[];
  puede: SeguimientoOferta[];
  /** True when the reader is the contraparte (the answer reads «Tu respuesta»). */
  soyContraparte?: boolean;
  onResponder: (datos: ResponderAvanceDatos) => SeguimientoRespuesta;
  /** When given, the card offers «Dar cuenta de un avance» and calls this (the page opens `AvanceFormulario`). */
  onAgregar?: () => void;
}

function Respuesta({
  avanceId,
  onResponder,
  onDone,
}: {
  avanceId: string;
  onResponder: AvancesListaProps['onResponder'];
  onDone: () => void;
}) {
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const envio = useEnvio();
  const rechazo = useRechazoEnVista();
  const send = async () => {
    const value = text.trim();
    if (value === '') {
      setMissing(true);
      rechazo.avisar();
      return;
    }
    if (await envio.enviar(() => onResponder({ avanceId, comment: value }))) onDone();
    else rechazo.avisar();
  };
  return (
    <div className="space-y-2" ref={rechazo.ref} data-testid="avance-responder-form">
      <Field label={T.respuestaCampo} required error={missing ? T.answerRequired : undefined}>
        <Textarea
          rows={3}
          value={text}
          maxLength={2000}
          disabled={envio.busy}
          autoFocus
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value.trim() !== '') setMissing(false);
          }}
          data-testid="avance-respuesta-texto"
        />
      </Field>
      {envio.error ? (
        <Notice tone="error" data-testid="avance-respuesta-error">
          {envio.error}
        </Notice>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={send} loading={envio.busy} data-testid="avance-respuesta-enviar">
          {T.enviarRespuesta}
        </Button>
        <Button variant="quiet" size="sm" onClick={onDone} disabled={envio.busy} data-testid="avance-respuesta-cancelar">
          {T.cancelar}
        </Button>
      </div>
    </div>
  );
}

export default function AvancesLista({ avances, hitos, puede, soyContraparte = false, onResponder, onAgregar }: AvancesListaProps) {
  const [respondiendo, setRespondiendo] = useState<string | null>(null);
  const numeroDe = (key: string | null) => (key ? hitos.findIndex((h) => h.hito_key === key) : -1);

  return (
    <Card data-testid="seguimiento-avances">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2">{T.avances}</CardTitle>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-gray-600" data-testid="seguimiento-avances-cuenta">
            {avancesCuenta(avances.length)}
          </span>
          {onAgregar ? (
            <Button variant="outline" size="sm" onClick={onAgregar} data-testid="seguimiento-avances-agregar">
              {T.darCuenta}
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardBody>
        {avances.length === 0 ? <p className="text-sm text-gray-600">{T.sinAvances}</p> : null}
        <ul className="divide-y divide-gray-200">
          {avances.map((a) => {
            const n = numeroDe(a.hito_key);
            const puedeResponder = !a.answer_text && ofreceAvance(puede, 'responder_avance', a.avance_id);
            return (
              <li key={a.avance_id} className="space-y-2 py-4" data-testid="seguimiento-avance">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <strong className="text-gray-900">{a.author_name ?? ''}</strong>
                  <span className="text-gray-600">{momentoTexto(a.created_at)}</span>
                  {n >= 0 ? <span className="text-gray-600">{`· ${T.sobreHito} ${hitoNumero(n + 1).toLowerCase()}`}</span> : null}
                </p>
                <p className="whitespace-pre-line break-words text-gray-900">{a.texto}</p>
                <EnlacesLista links={a.links} testId="seguimiento-avance-enlaces" />
                {a.answer_text ? (
                  <div className="ml-0 space-y-1 rounded-lg bg-gray-50 px-4 py-3 sm:ml-6" data-testid="seguimiento-avance-respuesta">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                      <strong className="text-gray-900">{soyContraparte ? T.tuRespuesta : a.answered_by_name ?? T.respuesta}</strong>
                      <span className="text-gray-600">{momentoCorto(a.answered_at)}</span>
                    </p>
                    <p className="whitespace-pre-line break-words text-sm text-gray-900">{a.answer_text}</p>
                  </div>
                ) : null}
                {puedeResponder ? (
                  respondiendo === a.avance_id ? (
                    <Respuesta avanceId={a.avance_id} onResponder={onResponder} onDone={() => setRespondiendo(null)} />
                  ) : (
                    <Button
                      variant="quiet"
                      size="sm"
                      onClick={() => setRespondiendo(a.avance_id)}
                      aria-label={`${T.responder} el avance de ${a.author_name ?? ''} del ${momentoTexto(a.created_at) ?? ''}`.trim()}
                      data-testid="seguimiento-avance-responder"
                    >
                      {T.responder}
                    </Button>
                  )
                ) : null}
              </li>
            );
          })}
        </ul>
      </CardBody>
    </Card>
  );
}
